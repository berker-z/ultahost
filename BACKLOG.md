# Backlog

Copied from the `ultahost` board on Copland (keys ULTA-n). Ordered by priority; everything above the cut line was planned for the build window.

| # | Item | Acceptance | Card |
|---|---|---|---|
| 1 | Mock VPS on wired | `curl wired:8080` returns the site; `vps/ssh.sh df /` works | ULTA-3 |
| 2 | Chaos switches | each `vps/chaos.sh` command visibly breaks the VM and its pair restores it | ULTA-4 |
| 3 | Checker service | `ultahost-checker` runs under systemd on wired and survives `kill -9` | ULTA-8 |
| 4 | Outside probe and inside collector | `/api/status` shows reachable, website, response, disk, memory, CPU with real values | ULTA-9, ULTA-10 |
| 5 | Check states | `disk-fill` turns disk crit within one tick; `net-off` turns the inside metrics unknown, not zero | ULTA-11 |
| 6 | Incident rules | one incident per outage, opened after a sustained crit, closed after recovery | ULTA-15 |
| 7 | Email on open and close | exactly two emails per incident, none while it lasts | ULTA-16 |
| 8 | Dashboard | status, checks and incidents visible live, matching the mockup | ULTA-18 |

**── cut line ──**

| Item | Card |
|---|---|
| Alert settings panel: which checks email, thresholds, delays, flapping limits | ULTA-37 |
| Support chat pane in the dashboard (today: a mailto link) | ULTA-38 |
| AI support agent that answers from the docs and the server's own events | ULTA-39 |
| "Disk full in ~N days" projection | ULTA-31 |
| Reboot detection and SSL expiry | ULTA-33 |
| SMS, Slack, webhooks | ULTA-34 |
| Multiple servers, per-customer accounts | ULTA-35 |
| DDoS visibility | ULTA-36 |

## Added during the build

The cut line held for the list below it, but the build also grew sideways. These weren't in the first plan:

- A static site and Syncthing on the VM, so there is something real to break, plus `syncthing-stop` and `syncthing-start`.
- A log of every state change, incident and alert (`events.jsonl`, `incidents.jsonl`) and a Logs tab to read it.
- HTML email templates and an editable recipient list.
- A reboot button that really reboots the VM.
- A login in front of everything (a Cloudflare Worker) and a token between the Worker and the checker.
- Docs at `/docs`, written as the customer help center of a fictional host.
- Flapping: the third incident in 15 minutes becomes one "unstable" incident with one email.
- A lab tab (alert drills) so anyone with the login can break the server from the browser. Each drill undoes itself after a minute.
- A left pane for navigation, with a contact support link.
- An executive summary at `/summary`.
- Deploy to ultahost.berkerz.dev with the API through a tunnel (ULTA-24, from below the cut line).
- 7d and 30d uptime with persistent storage (ULTA-32, from below the cut line): a rollup per minute in `minutes.jsonl`, kept 30 days, and a `1h | 24h | 7d | 30d` switch on the uptime strip and the trends.
