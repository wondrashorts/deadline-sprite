import { test } from "node:test";
import assert from "node:assert";
import { fetchGitlabDeadlines, upsertDeadlines } from "../gitlab.js";

const issue = (id, due) => ({ id, title: "Issue " + id, due_date: due,
  web_url: "https://gitlab.com/x/-/issues/" + id });

test("fetchGitlabDeadlines discovers gateway and dedupes due-dated issues", async () => {
  const fake = async (url) => {
    if (url.includes("/gateway/list"))
      return { ok: true, json: async () => ({ connections: [
        { provider: "gitlab", gateway_base_url: "http://gw/gitlab/abc" }] }) };
    if (url.includes("assigned_to_me"))
      return { ok: true, json: async () => [issue(1, "2027-01-02"), issue(2, null)] };
    return { ok: true, json: async () => [issue(1, "2027-01-02"), issue(3, "2027-01-05")] };
  };
  const out = await fetchGitlabDeadlines(fake);
  assert.equal(out.length, 2);
  assert.equal(out[0].source, "gitlab:1");
  assert.equal(out[0].deadline, "2027-01-02T23:59:59.000Z");
});

test("upsertDeadlines adds then updates by source", () => {
  const items = [];
  let n = 0;
  const next = () => "d" + (++n);
  const inc = [{ source: "gitlab:1", title: "A", deadline: "2027-01-02T23:59:59.000Z", url: "u" }];
  assert.deepEqual(upsertDeadlines(items, inc, next), { added: 1, updated: 0 });
  inc[0].title = "A2";
  assert.deepEqual(upsertDeadlines(items, inc, next), { added: 0, updated: 1 });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "A2");
});
