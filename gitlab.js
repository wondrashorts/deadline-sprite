// GitLab connector sync — read-only, via the Sprites connector gateway.
// The gateway (sprite.internal) attaches the OAuth credential; this code
// never sees a token. Discovery: GET /v1/gateway/list, find the gitlab
// connection granted to this sprite, then call its gateway_base_url.
const GATEWAY_LIST = "http://sprite.internal/v1/gateway/list";

export async function findGitlabGateway(fetchFn = fetch) {
  if (process.env.GITLAB_GATEWAY) return process.env.GITLAB_GATEWAY;
  const r = await fetchFn(GATEWAY_LIST);
  if (!r.ok) throw new Error("gateway list " + r.status);
  const d = await r.json();
  const conn = (d.connections || []).find((c) => c.provider === "gitlab");
  if (!conn) throw new Error("no gitlab connector granted to this sprite");
  return conn.gateway_base_url;
}

// Open issues assigned to or created by the connected user that carry a
// due_date become deadlines. Returns plain items; caller upserts by source.
export async function fetchGitlabDeadlines(fetchFn = fetch) {
  const base = await findGitlabGateway(fetchFn);
  const seen = new Map();
  for (const scope of ["assigned_to_me", "created_by_me"]) {
    const r = await fetchFn(
      `${base}/api/v4/issues?scope=${scope}&state=opened&per_page=100`);
    if (!r.ok) throw new Error("gitlab issues " + r.status);
    for (const issue of await r.json()) {
      if (!issue.due_date || seen.has(issue.id)) continue;
      seen.set(issue.id, {
        source: "gitlab:" + issue.id,
        title: issue.title,
        deadline: new Date(issue.due_date + "T23:59:59Z").toISOString(),
        url: issue.web_url,
      });
    }
  }
  return [...seen.values()];
}

export function upsertDeadlines(items, incoming, nextId) {
  let added = 0, updated = 0;
  for (const inc of incoming) {
    const existing = items.find((i) => i.source === inc.source);
    if (existing) {
      existing.title = inc.title;
      existing.deadline = inc.deadline;
      existing.url = inc.url;
      existing.done = false;
      updated++;
    } else {
      items.push({ id: nextId(), ...inc, done: false,
        createdAt: new Date().toISOString() });
      added++;
    }
  }
  return { added, updated };
}
