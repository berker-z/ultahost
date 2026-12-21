# Demo script

About eight minutes. Open https://ultahost.berkerz.dev (login `ultahost` / `password`) and keep the alert inbox open on a phone. Every scenario runs from the lab tab and undoes itself after a minute, so the interviewer can drive it. `vps/chaos.sh` does the same from a terminal.

1. **The healthy page.** Every check green, the bakery site up at https://customer.berkerz.dev. Disk, memory and CPU come from inside the VM; reachable and website are measured from outside, the way a visitor sees it.
2. **The disk fills.** Lab, `disk-fill`. Within about 20s disk goes red at 95%, the banner appears, an incident opens and the DOWN email lands. The Logs tab tells the story in order: drill started, disk ok to crit, incident opened, email sent.
3. **Recovery.** A minute in, the drill undoes itself. About 20s later the incident closes and the recovered email arrives with the duration.
4. **The server vanishes.** Lab, `net-off`. Reachable goes red, and disk, memory and CPU turn grey with "last seen" values rather than dropping to zero. One email, however long it lasts.
5. **A service dies, the server doesn't.** Lab, `syncthing-stop`. The website stays green and only syncthing goes red, so the email names the service and gives the fix command.
6. **Reboot from the dashboard.** `[ reboot ]`, then confirm. The VM really reboots, and if it's back within a tick no incident opens, because a blip isn't an outage.
7. **Recipients.** Add an address in the ALERTS pane. The next incident emails it too, one message per recipient.
8. **The rest.** The customer docs at `/docs` (what a hostco customer reads), the executive summary at `/summary`, the Copland board, and `checker/src/incidents.js` with its tests (`cd checker && npm test`).

## Gaps to name

- Uptime history is minute rollups kept 30 days, but it only started today, so 7d and 30d are mostly grey and labelled "since". Minutes the checker itself was down don't count either way.
- Thresholds are fixed, flapping included (3 incidents in 15 minutes, closed after 10 clean minutes). The first two incidents still send their own pairs. A settings panel is backlogged.
- One shared login, one server.
- No maintenance mode, so a slow reboot pages the customer.
- Inside metrics come over ssh; a real product would use an agent or the hypervisor.
- `cpu-burn` shows on the graph but doesn't warn: the cpu check needs 5 minutes at 90%, and drills last one.
