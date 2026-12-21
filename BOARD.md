# Board export

The `ultahost` board on Copland, exported at the end of the build (2026-12-21, about 19:50). 50 cards: one epic, seven stories, 42 tasks. 34 of the 42 tasks are done, and the other 8 are the backlog.

`[x]` done, `[ ]` open.

## ULTA-1 Server health monitor PoC (epic, done)

### ULTA-2 E1 Mock VPS (done)
- [x] ULTA-3 Debian VM on wired with nginx and ssh
- [x] ULTA-4 Chaos switches: disk, nginx, net, cpu
- [x] ULTA-5 Hello-world customer site on the VM
- [x] ULTA-6 Cloudflare tunnel to the customer site (after ULTA-5)

### ULTA-7 E2 Checker (done, after E1)
- [x] ULTA-8 Node service skeleton, systemd user unit, deploy script
- [x] ULTA-9 Outside probe: reachable, http status, response time
- [x] ULTA-10 Inside collector over ssh: disk, memory, cpu
- [x] ULTA-11 Check states from thresholds
- [x] ULTA-12 Short history and 24h uptime
- [x] ULTA-13 Status API and websocket

### ULTA-14 E3 Alerting (done, after E2)
- [x] ULTA-15 Incident rules: open on sustained crit, close on recovery
- [x] ULTA-16 Email on open and on recovery (after ULTA-15)
- [x] ULTA-17 Incident log (after ULTA-15)

### ULTA-18 E4 Dashboard (done)
- [x] ULTA-19 Design direction (html mockup)
- [x] ULTA-20 Vite scaffold with copland tokens
- [x] ULTA-21 Status pane and incident banner
- [x] ULTA-22 Checks pane
- [x] ULTA-23 Alerts and incidents panes
- [x] ULTA-24 Deploy to berkerz.dev, API through tunnel (planned below the cut line, pulled in)

### ULTA-25 E5 Tests and handoff (done)
- [x] ULTA-26 Tests: incident rules
- [x] ULTA-27 Tests: thresholds to states
- [x] ULTA-28 Demo script with chaos switches
- [x] ULTA-29 Spec, backlog and AI log in the repo

### ULTA-40 E6 Added during the build (done)
Work that wasn't in the first plan. Most of it came from course corrections ([COURSE_CORRECTIONS.md](COURSE_CORRECTIONS.md)).
- [x] ULTA-41 Syncthing on the VM and a check for it
- [x] ULTA-42 Event log on disk and a Logs tab
- [x] ULTA-43 HTML email templates and editable recipients
- [x] ULTA-44 Reboot button
- [x] ULTA-45 Login in front of everything (Cloudflare Worker)
- [x] ULTA-46 Flapping becomes one "unstable" incident
- [x] ULTA-47 Lab tab: alert drills that undo after a minute
- [x] ULTA-48 Left pane navigation with contact support
- [x] ULTA-49 Customer docs at /docs
- [x] ULTA-50 Executive summary at /summary

## Backlog

### ULTA-30 Later, below the cut line (story, backlog)
- [ ] ULTA-37 Alert settings panel for the customer: which checks email, thresholds, delays
- [ ] ULTA-38 Support chat pane in the dashboard (today: a mailto link)
- [ ] ULTA-39 AI support agent that answers from the docs and the server's own events
- [ ] ULTA-31 Disk full in ~N days projection
- [ ] ULTA-33 Reboot detection and SSL expiry
- [ ] ULTA-34 More alert channels: sms, slack, webhook
- [ ] ULTA-35 Multiple servers and customer login
- [ ] ULTA-36 DDoS visibility
- [x] ULTA-32 7d and 30d uptime with persistent storage (pulled above the cut line during the build)
