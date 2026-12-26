// Deadline Sprite server — plain Node, zero dependencies.
// Runs inside a Fly.io Sprite on port 8080.
import { createServer } from "node:http";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { parseDeadline, extractTitle, plan, digest, toICS } from "./agent.js";
import { fetchGitlabDeadlines, upsertDeadlines } from "./gitlab.js";

const PORT = Number(process.env.PORT || 8080);
const DB = process.env.DB_PATH || new URL("./data.json", import.meta.url).pathname;

function load() {
  if (!existsSync(DB)) return [];
  try { return JSON.parse(readFileSync(DB, "utf8")); } catch { return []; }
}
function save(items) { writeFileSync(DB, JSON.stringify(items, null, 2)); }

let items = load();
let seq = items.reduce((m, i) => Math.max(m, Number(String(i.id).slice(1)) || 0), 0);

const page = `<!doctype html><meta charset="utf-8">
<title>Deadline Sprite</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui;background:#0b1020;color:#e8ecff;max-width:720px;margin:40px auto;padding:0 16px}
input,button{font-size:16px;padding:10px;border-radius:10px;border:1px solid #334}
input{width:72%;background:#141a33;color:#fff}button{background:#7c5cff;color:#fff;cursor:pointer}
.card{background:#141a33;border-radius:14px;padding:14px;margin:10px 0}
.badge{font-size:12px;padding:2px 8px;border-radius:99px;background:#263}
.overdue{background:#a11}.critical{background:#c60}.today{background:#a80}
.this-week{background:#246}.later{background:#263}small{opacity:.75}
.chip{background:#1b2347;border:1px solid #3a467a;color:#cdd8ff;font-size:13px;padding:6px 10px;margin:4px 4px 0 0}
#summary{opacity:.85}</style>
<h1>🧦 Deadline Sprite</h1>
<p>Your tiny agent living in a Fly Sprite. Tell it a deadline in plain words;
it sorts by urgency, tells you the next action, and exports a calendar.</p>
<form id="f"><input id="t" placeholder="Submit hackathon entry in 3 days" autofocus>
<button>Add</button></form>
<p><small>Try:</small>
<button class="chip" data-ex="Submit Hack-mas entry in 5 days">Submit Hack-mas entry in 5 days</button>
<button class="chip" data-ex="Pay rent tomorrow">Pay rent tomorrow</button>
<button class="chip" data-ex="Renew domain in 30 days">Renew domain in 30 days</button></p>
<p id="summary"></p>
<p><button id="sync">Sync GitLab issue due dates</button> <small id="syncmsg"></small></p>
<p><a href="/digest" style="color:#9cf">text digest</a> ·
<a href="/calendar.ics" style="color:#9cf">calendar (.ics)</a> ·
<a href="/api/plan" style="color:#9cf">JSON plan</a></p>
<div id="list"></div>
<script>
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
async function refresh(){
  const p=await (await fetch('/api/plan')).json();
  const hot=p.filter(i=>['overdue','critical','today'].includes(i.urgency)).length;
  document.getElementById('summary').textContent=p.length?
   p.length+' open deadline(s) · '+hot+' need attention now · next up: '+p[0].title+' ('+p[0].when+')':'';
  document.getElementById('list').innerHTML=p.length?p.map(i=>
   '<div class="card"><span class="badge '+i.urgency+'">'+i.urgency+'</span> <b>'+
   esc(i.title)+'</b> — '+esc(i.when)+
   '<br><small>Next: '+esc(i.action)+' · '+new Date(i.deadline).toLocaleString()+'</small> '+
   '<button onclick="done(\\''+i.id+'\\')">done</button></div>').join('')
   :'<p>No open deadlines. The sprite is quiet.</p>';
}
async function done(id){await fetch('/api/done',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id})});refresh();}
document.getElementById('sync').onclick=async()=>{
  const m=document.getElementById('syncmsg');m.textContent='syncing…';
  const r=await fetch('/api/sync/gitlab',{method:'POST'});const d=await r.json();
  m.textContent=r.ok?('GitLab: '+d.found+' due-dated issues, '+d.added+' added, '+d.updated+' updated'):('sync failed: '+d.error);
  refresh();};
document.getElementById('f').onsubmit=async e=>{e.preventDefault();
  const text=document.getElementById('t').value;
  const r=await fetch('/api/add',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text})});
  if(!r.ok)alert((await r.json()).error);document.getElementById('t').value='';refresh();};
document.querySelectorAll('.chip').forEach(c=>c.onclick=()=>{
  document.getElementById('t').value=c.dataset.ex;
  document.getElementById('f').requestSubmit();});
refresh();
</script>`;

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "content-type": type });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}
async function bodyJSON(req) {
  let s = ""; for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/") return send(res, 200, page, "text/html; charset=utf-8");
    if (url.pathname === "/health") return send(res, 200, { ok: true, open: items.filter(i => !i.done).length });
    if (url.pathname === "/api/plan") return send(res, 200, plan(items));
    if (url.pathname === "/digest") return send(res, 200, digest(items), "text/plain; charset=utf-8");
    if (url.pathname === "/calendar.ics") return send(res, 200, toICS(items), "text/calendar");
    if (url.pathname === "/api/add" && req.method === "POST") {
      const { text } = await bodyJSON(req);
      const item = { id: "d" + (++seq), title: extractTitle(text),
        deadline: parseDeadline(text).toISOString(), done: false,
        createdAt: new Date().toISOString() };
      items.push(item); save(items);
      return send(res, 201, item);
    }
    if (url.pathname === "/api/sync/gitlab" && req.method === "POST") {
      const incoming = await fetchGitlabDeadlines();
      const { added, updated } = upsertDeadlines(items, incoming,
        () => "d" + (++seq));
      save(items);
      return send(res, 200, { found: incoming.length, added, updated });
    }
    if (url.pathname === "/api/done" && req.method === "POST") {
      const { id } = await bodyJSON(req);
      const item = items.find((i) => i.id === id);
      if (!item) return send(res, 404, { error: "not found" });
      item.done = true; save(items);
      return send(res, 200, item);
    }
    return send(res, 404, { error: "not found" });
  } catch (e) { return send(res, 400, { error: String(e.message || e) }); }
}).listen(PORT, () => console.log("deadline-sprite listening on", PORT));
