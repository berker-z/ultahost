# Tests

## Automated

`cd checker && npm test` runs 7 tests with Node's built-in runner, no dependencies. All pass (7/7, about 60 ms). They test the pure rule code, not the I/O around it, so they need no server.

| Test | What it proves | File |
|---|---|---|
| one outage gives one incident and one alert each way | A server that goes down and comes back gives exactly one DOWN email and one RECOVERED email, nothing in between. | `test/incidents.test.js` |
| a single crit tick never pages | One bad reading (a blip, a fast reboot) opens no incident. It takes 2 checks in a row. | `test/incidents.test.js` |
| unreachable means unknown with last seen values, never zero | When the server can't be reached, disk, memory and CPU show "unknown" with the last real value instead of dropping to 0%. | `test/incidents.test.js` |
| a flapping server sends one unstable alert, not one per flap | The third incident in 15 minutes becomes one "unstable" incident with one email, not a stream of them. | `test/incidents.test.js` |
| uptime per window over 2h of rollups with 10 down minutes | 1h and 24h uptime come out right, and the 24h figure says how far back it really reaches. | `test/history.test.js` |
| no rollups means no uptime | With no data, uptime is empty rather than 100% or 0%. | `test/history.test.js` |
| downsample keeps at most ~300 buckets and leaves empty ones at total 0 | The 30-day chart stays small, and minutes with no data stay grey instead of looking healthy. | `test/history.test.js` |

## Live, end to end

These ran against the real VM, the real checker and real email during the build. Each one was checked by its effect (the dashboard, the API, the inbox), not by an exit code.

| Scenario | Result |
|---|---|
| Fill the disk (lab `disk-fill`) | Disk went crit at 95%, an incident opened in about 20s, the DOWN email arrived. The drill undid itself after exactly 60s, and the incident closed "after 1m 00s" with the RECOVERED email. |
| Cut the network (`net-off`) | Reachable went crit on the second failed check, the inside metrics turned unknown with last seen values, one incident, one email each way. |
| Stop Syncthing (`syncthing-stop`) | Only syncthing went red, the website stayed green, and the "service down" email named the service. Two real emails. |
| Reboot from the dashboard | The VM really rebooted (its own boot time changed). It was back within one check, so no incident opened, as designed. A second reboot within 2 minutes was refused. |
| Restart the checker | Events, incidents, recipients and the uptime history were all still there afterwards. |
| Login and access | Without a session, the dashboard redirects to login and the API answers 401. A wrong password is refused, the right one gets in. The checker refuses any request without its token. Docs and summary are public. |
| Recipients | Bad addresses and more than 10 are refused. Duplicates are merged. Each recipient gets their own email. |
| Unknown drill name | `POST /api/chaos/rm-rf` answers 404; only the five listed drills run. |

## Not covered

No automated tests for the I/O parts (ssh collection, email sending, the Worker) or the dashboard UI. Those were checked by hand as above. The next tests to add would be the threshold table in `rules.js` and the Worker's login and proxy.
