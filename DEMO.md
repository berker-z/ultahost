# Demo script

About eight minutes. Open https://ultahost.berkerz.dev (login `ultahost` / `password`) on one side, a terminal in `vps/` on the other, and the alert inbox on a phone.

1. **The healthy page.** Every check green, the bakery site up at https://customer.berkerz.dev. Point out that disk, memory and CPU come from inside the VM, while reachable and website are measured from outside, the way a visitor sees it. The interviewer can run every scenario below from the lab tab instead of the terminal.
2. **The disk fills.** `./chaos.sh disk-fill`. Within about 20s disk goes red at 95%, the banner appears, an incident opens, and the DOWN email lands. Open the Logs tab: state change, incident opened, email sent.
3. **Recovery.** `./chaos.sh disk-clear`. About 20s later the incident closes and the recovered email arrives with the duration.
4. **The server vanishes.** `./chaos.sh net-off` cuts the VM's virtual network cable. Reachable goes red, and disk, memory and CPU turn grey with "last seen" values rather than dropping to zero. One email, however long it lasts. Then `./chaos.sh net-on`.
5. **A service dies, the server doesn't.** `./chaos.sh syncthing-stop`. The website stays green and only syncthing goes red, so the email names the service and gives the fix command. Then `./chaos.sh syncthing-start`.
6. **Reboot from the dashboard.** `[ reboot ]`, then confirm. The VM really reboots, and if it's back within a tick no incident opens, because a blip isn't an outage.
7. **Recipients.** Add an address in the ALERTS pane and save. The next incident emails it too, one message per recipient.
8. **Docs and code.** The customer docs at https://ultahost.berkerz.dev/docs/ (what a hostco customer reads), then `checker/src/incidents.js` and the tests (`cd checker && npm test`).

## Gaps to name

- Uptime history is minute rollups kept 30 days, but it only started today, so 7d and 30d are mostly grey and labelled "since". Minutes the checker itself was down don't count either way.
- Flapping is folded into one unstable alert, but the thresholds are fixed: 3 incidents in 15 minutes, closed after 10 clean minutes. The first two incidents still send their own pairs.
- One shared login, one server. The checker API is public behind a token.
- No maintenance mode, so a slow reboot pages the customer.
- Inside metrics come over ssh; a real product would use an agent or the hypervisor.
