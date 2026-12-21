# ultahost

A small health monitor for a hosting customer's server. It watches one VPS from outside and from inside, opens an incident when something stays broken, emails the customer once when it starts and once when it ends, and shows all of it on a dashboard.

Built in one live session as a proof of concept. The VPS is a qemu VM on a home server called `wired`, standing in for a customer's machine.

## Login

The dashboard sits behind one shared login:

```
username: ultahost
password: password
```

It is a demo credential. The customer docs at `/docs` and the summary at `/summary` are public.

- Dashboard: https://ultahost.berkerz.dev
- Executive summary: https://ultahost.berkerz.dev/summary/
- Customer docs: https://ultahost.berkerz.dev/docs/
- The customer's own site, running on the VM: https://customer.berkerz.dev

To try it: log in, add your address under ALERTS, open the lab tab and start `disk-fill`. The DOWN email lands in about 20 seconds, the drill undoes itself after a minute, and the recovered email follows.

## How it fits together

```
customer VM (qemu on wired)        nginx site, syncthing, sshd
   ▲ ssh greeting, http          ▲ df, /proc, systemctl over ssh
   │                             │
checker (node, systemd on wired, :8787)
   │ events.jsonl, incidents.jsonl, Gmail SMTP
   │ Cloudflare tunnel (ultahost-api.berkerz.dev)
   ▼
Cloudflare Worker  ──  login, adds X-Checker-Token, proxies /api and /ws
   ▼
dashboard (Vite + React)
```

The checker runs every 10 seconds. It reads "reachable" from the guest's own ssh greeting, because qemu's user networking accepts TCP connections on the host side even when the guest is dead, so a plain connect to `:8080` always looks fine. Everything inside the VM comes from one ssh call per tick.

## Layout

- `vps/` starts and stops the VM on wired, deploys the site and Syncthing, and has the chaos switches (`./chaos.sh disk-fill`, `net-off`, `nginx-stop`, `syncthing-stop`, `cpu-burn`, each with its undo).
- `checker/` is the Node service. `src/rules.js` and `src/incidents.js` are pure functions; everything with I/O lives in the other files. `./deploy.sh` ships it to wired.
- `dashboard/` is the Vite app. `npm run dev` proxies `/api` and `/ws` to the checker and adds the token from `.env.local`.
- `worker/` is the Cloudflare Worker with the login.
- `mockup/` has the HTML mockups the design was agreed on: dashboard, scope and email templates.
- `summary/` is the executive summary, served at `/summary`.
- `SPEC.md` and `BACKLOG.md` are the spec and the backlog with its cut line.
- `AI_LOG.md`, `COURSE_CORRECTIONS.md` and `ai-session.md` are how the AI was used: what it got wrong, where I steered it, and the session itself.
- `TESTS.md` reports the automated and live tests.
- `DEMO.md` is the demo script, and `BOARD.md` is the Copland board exported as a tree.

## Running it

```
cd vps && ./up.sh                  # VM on wired, waits for ssh and http
cd checker && ./deploy.sh          # checker as a systemd user unit on wired
cd dashboard && npm run dev        # http://localhost:5173
```

Secrets (the Gmail app password and the checker token) live on wired under `~/ultahost/secrets/` and in gitignored local files. None are in the repo.

## Known gaps

Uptime history is a rollup per minute, kept 30 days, and it only started on 2026-12-21: the 7d and 30d figures say "since" until they fill up, and minutes the checker was down are missing rather than counted. There is one server and one login, and the alert thresholds are fixed (a settings panel is backlogged). A reboot from the dashboard opens a real incident and sends real emails, since there's no maintenance mode.
