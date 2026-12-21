# Course corrections

The points where I steered the AI: overruled it, questioned it, or asked for something it hadn't proposed. Times are from the session (`ai-session.md`, local time, the build ran 18:10 to about 19:45). Quotes are my own messages, typos and all.

| # | Time | What I said | What the AI had done or proposed | What changed |
|---|---|---|---|---|
| 1 | 18:23 | "actually yeah set this up as an actual vm on wired" | Run the mock VPS on my laptop. | A real qemu VM on my home server, reachable over Tailscale, running all the time. |
| 2 | 18:27 | "we can actually host a small hello world website on the vm itself and tunnel it" | Monitor an empty VM. | A real site on the VM, public at customer.berkerz.dev, so "website down" means something. |
| 3 | 18:32 | "OH maybe a syncthing service would be nice?" | Nothing running besides the site. | Syncthing on the VM and a check for it, which gave the "service down, website fine" case. |
| 4 | 18:39 | "do we keep logs at all rn?" | Events lived only in memory. | Every state change, incident and alert is an event on disk, and there's a Logs tab. |
| 5 | 18:42 | "have a subagent create a reboot button which does in fact reboot the vm" | No actions, only monitoring. | A reboot button: graceful over ssh, hard reset as the fallback, 2 minute cooldown. |
| 6 | 18:44 | "get rid of these claudese copy one alert per incident, never a repeat while it lasts." | UI text that explained the system to the user. | No explanatory copy in the UI anywhere. Labels and data only; explanations go in the docs. |
| 7 | 18:45 | "have an email field in the dashbord, accepts multiple addresses" | One hardcoded recipient. | An editable recipient list, one email per address. |
| 8 | 18:47 | "let's gate all these behind a login, enforce this via workers" | A public dashboard with an open API. | A Cloudflare Worker login in front of everything, and a token between the Worker and the checker. |
| 9 | 18:48 | "wired should have wrangler login im 99+ sure are u sure?" | Said deploying might be blocked on a missing wrangler login. | It wasn't. The real gap was the cloudflared login, which I then did. |
| 10 | 18:51 | "we have our cards already on copland we'll copy from that" | Write the spec and backlog from scratch. | SPEC and BACKLOG come from the board's cards, so the board and the repo agree. |
| 11 | 18:52 | "are we committing work at all at all or will this be one monolith of a first commit? i'm not comfortable with that" | 40 minutes of work, uncommitted. | Committed slice by slice from then on, as soon as each piece was checked. |
| 12 | 19:06 | "why is this mermaid not rendering" | A box-drawing ASCII diagram that misaligned in the browser. | A real Mermaid diagram. |
| 13 | 19:08 | "not private!!!!!!!!!!!!" | Created the GitHub repo private. | Public, under my account, and the rule went into my agent config. |
| 14 | 19:11 | "if it's flapping the customer should now" | Treated a flapping server as a known gap to mention. | The third incident in 15 minutes becomes one "unstable" incident: one email, and it closes after 10 stable minutes. |
| 15 | 19:12 | "how does the interviewer test these chaos scenarios himself?" | Chaos switches that only ran from my machine with my ssh keys. | A lab tab behind the login: anyone can break the server from the browser. |
| 16 | 19:13 | "when re we getting rid of the mock states and mock data" | A mock mode left over from the design phase. | Removed. Everything on the dashboard is real. |
| 17 | 19:16 | "can we get to a left pane kind of design on the dashboard. docs have no link rn" | Tabs in a top bar, no link to the docs. | A sticky left pane with overview, logs, lab, docs and contact support. |
| 18 | 19:18 | "it needs to fix itself after a minute so the interviewer doesnt wiat 5 minutes" | Lab scenarios undid themselves after 2 to 5 minutes. | Every scenario undoes itself after 60 seconds. |
| 19 | 19:19 | "the dashboard SHOULD have a settings panel where the customer can decide on these. not implement but backlog it" | "Warnings never email" as a fixed product choice. | Backlogged as ULTA-37: the customer picks thresholds and which checks email. |
| 20 | 19:20 | "why did we cut history beyond an hour? are we insane?" | Put uptime history beyond an hour below the cut line. | 30 days of per-minute history. The UI says "since 19:23" until it fills. |
| 21 | 19:27 | "we need a contact support thingy here ... backlog a chat pane ... an ai agent that rags the docs" | No way to reach support from the dashboard. | A contact support link, plus ULTA-38 (chat) and ULTA-39 (an AI agent over the docs) in the backlog. |
| 22 | 19:30 | "docs need to be 'real docs for mock website' ... it should act as docs in this fictional universe" | Docs that mixed customer help with notes for the interviewer: architecture, qemu, gaps. | The docs are hostco's customer help center. The interviewer material lives in the summary, the README and the AI log. |

## The pattern

Most of these push the same way: make it real and see it from the customer's side. That meant a real server, real data, real emails, a reviewer who can break it himself, and docs a customer would actually read. The AI kept reaching for the cheaper stand-in (local VM, mock data, five-minute timers, cutting history), and that was usually where I stepped in.
