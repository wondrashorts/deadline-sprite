# 🧦 Deadline Sprite

A tiny personal agent that lives inside a [Fly.io Sprite](https://fly.io/hackmas)
for Hack-mas 2026. Tell it deadlines in plain words — *"submit hackathon entry
in 3 days"*, *"pay invoice tomorrow"*, *"renew domain 2027-01-15"* — and it:

- parses the deadline and title deterministically (no LLM, no API keys, no cost),
- sorts everything by urgency (overdue → critical → today → this week → later),
- tells you the single next action for each item,
- serves a text digest you can pipe anywhere (`/digest`),
- exports a calendar with 1-hour alarms (`/calendar.ics`),
- exposes a JSON plan (`/api/plan`) other tools can consume,
- syncs due-dated GitLab issues through the Sprite's GitLab connector
  (`POST /api/sync/gitlab`) — the connector token never touches this code;
  it talks to the Sprite gateway at `sprite.internal`.

**Live demo:** https://deadline-sprite-calwy.sprites.app

## Run

```sh
node server.js          # listens on $PORT (default 8080)
node --test             # unit tests
```

Zero dependencies; Node ≥ 20. State persists to `data.json` next to the server
(override with `DB_PATH`).

## API

| Route | What |
|---|---|
| `GET /` | web UI |
| `POST /api/add` `{"text":"..."}` | add a deadline in plain words |
| `POST /api/done` `{"id":"d1"}` | mark done |
| `GET /api/plan` | urgency-sorted plan with next actions |
| `GET /digest` | plain-text digest |
| `GET /calendar.ics` | iCalendar export with alarms |
| `GET /health` | liveness + open count |
| `POST /api/sync/gitlab` | pull due-dated GitLab issues via the Sprite connector |

Built during Fly.io Hack-mas (26 Dec 2026 – 1 Jan 2027) by Jenny ARV.
