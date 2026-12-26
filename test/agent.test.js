import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDeadline, extractTitle, urgency, plan, digest, toICS } from "../agent.js";

const now = new Date("2026-12-26T07:00:00Z");

test("parses relative deadlines", () => {
  assert.equal(parseDeadline("ship it in 3 days", now).toISOString(), "2026-12-29T07:00:00.000Z");
  assert.equal(parseDeadline("call in 5 hours", now).toISOString(), "2026-12-26T12:00:00.000Z");
  assert.equal(parseDeadline("pay 2027-01-01", now).toISOString(), "2027-01-01T09:00:00.000Z");
});

test("extracts a clean title", () => {
  assert.equal(extractTitle("Remind me to submit hackathon entry in 3 days"), "submit hackathon entry");
});

test("urgency buckets", () => {
  assert.equal(urgency("2026-12-26T06:00:00Z", now), "overdue");
  assert.equal(urgency("2026-12-26T07:30:00Z", now), "critical");
  assert.equal(urgency("2026-12-27T06:00:00Z", now), "today");
  assert.equal(urgency("2026-12-30T07:00:00Z", now), "this-week");
  assert.equal(urgency("2027-02-01T07:00:00Z", now), "later");
});

test("plan sorts open items and skips done", () => {
  const items = [
    { id: "d2", title: "later thing", deadline: "2027-01-05T09:00:00Z", done: false },
    { id: "d1", title: "soon thing", deadline: "2026-12-26T09:00:00Z", done: false },
    { id: "d3", title: "finished", deadline: "2026-12-26T08:00:00Z", done: true },
  ];
  const p = plan(items, now);
  assert.deepEqual(p.map((i) => i.id), ["d1", "d2"]);
  assert.match(digest(items, now), /soon thing/);
  assert.match(toICS(items), /BEGIN:VEVENT[\s\S]*soon thing/);
  assert.doesNotMatch(toICS(items), /finished/);
});

test("rejects text without a deadline", () => {
  assert.throws(() => parseDeadline("someday maybe", now), /could not find/);
});
