// Deadline Sprite — deterministic personal agent core (no LLM calls).
// Built for Fly.io Hack-mas 2026, running inside a Fly Sprite.

export function parseDeadline(input, now = new Date()) {
  const text = String(input || "").trim();
  if (!text) throw new Error("empty input");
  // "in 3 days", "in 5 hours", "in 30 minutes"
  let m = text.match(/\bin\s+(\d+)\s*(minute|min|hour|hr|day|week)s?\b/i);
  if (m) {
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    const ms = unit.startsWith("min") ? n * 60e3
      : unit.startsWith("hour") || unit === "hr" ? n * 3600e3
      : unit.startsWith("day") ? n * 86400e3
      : n * 7 * 86400e3;
    return new Date(now.getTime() + ms);
  }
  // "tomorrow", "tonight"
  if (/\btomorrow\b/i.test(text)) {
    const d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d;
  }
  if (/\btonight\b/i.test(text)) {
    const d = new Date(now); d.setHours(21, 0, 0, 0);
    if (d <= now) d.setDate(d.getDate() + 1);
    return d;
  }
  // ISO date / datetime anywhere in the text
  m = text.match(/\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?/);
  if (m) {
    const d = new Date(m[0].length === 10 ? m[0] + "T09:00:00Z" : m[0].replace(" ", "T"));
    if (!Number.isNaN(d.getTime())) return d;
  }
  throw new Error("could not find a deadline in: " + text);
}

export function extractTitle(input) {
  return String(input || "")
    .replace(/\bin\s+\d+\s*(minute|min|hour|hr|day|week)s?\b/i, "")
    .replace(/\b(tomorrow|tonight)\b/i, "")
    .replace(/\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?/, "")
    .replace(/\b(due|by|deadline:?|remind me to|remind me|please)\b/gi, "")
    .replace(/\s{2,}/g, " ").trim().replace(/^[-:,]+|[-:,]+$/g, "").trim() || "Untitled deadline";
}

export function urgency(deadline, now = new Date()) {
  const ms = new Date(deadline).getTime() - now.getTime();
  if (ms < 0) return "overdue";
  if (ms <= 3600e3) return "critical";
  if (ms <= 24 * 3600e3) return "today";
  if (ms <= 7 * 86400e3) return "this-week";
  return "later";
}

export function humanize(deadline, now = new Date()) {
  const ms = new Date(deadline).getTime() - now.getTime();
  const abs = Math.abs(ms);
  const mins = Math.round(abs / 60e3);
  const label = mins < 60 ? `${mins} min`
    : mins < 48 * 60 ? `${Math.round(mins / 60)} h`
    : `${Math.round(mins / 1440)} days`;
  return ms < 0 ? `${label} overdue` : `in ${label}`;
}

export function nextAction(item, now = new Date()) {
  const u = urgency(item.deadline, now);
  if (item.done) return "done — nothing to do";
  if (u === "overdue") return "act now or reschedule: this is already late";
  if (u === "critical") return "drop everything else and finish this first";
  if (u === "today") return "block time today before anything optional";
  if (u === "this-week") return "do the first small step today, finish before the deadline";
  return "park it; the agent will surface it when it gets close";
}

export function plan(items, now = new Date()) {
  const open = items.filter((i) => !i.done)
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
  return open.map((i) => ({
    id: i.id, title: i.title, deadline: i.deadline,
    urgency: urgency(i.deadline, now),
    when: humanize(i.deadline, now),
    action: nextAction(i, now),
  }));
}

export function digest(items, now = new Date()) {
  const p = plan(items, now);
  if (!p.length) return "No open deadlines. The sprite is quiet. 🧦";
  const lines = p.map((i) => `• [${i.urgency}] ${i.title} — ${i.when}. Next: ${i.action}.`);
  return `Deadline Sprite digest (${p.length} open):\n` + lines.join("\n");
}

export function toICS(items) {
  const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const events = items.filter((i) => !i.done).map((i) => [
    "BEGIN:VEVENT",
    `UID:${i.id}@deadline-sprite`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(i.deadline)}`,
    `SUMMARY:${String(i.title).replace(/[,;\\]/g, " ")}`,
    "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY",
    `DESCRIPTION:${String(i.title).replace(/[,;\\]/g, " ")} is due in 1 hour`,
    "END:VALARM", "END:VEVENT",
  ].join("\r\n"));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Deadline Sprite//EN",
    ...events, "END:VCALENDAR"].join("\r\n");
}
