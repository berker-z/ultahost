# AI log

Built with Claude Code as the main session, which planned the work, wrote the briefs and checked what came back. The building itself was done by subagents, one per backlog slice, often several in parallel: the VM, the checker, the dashboard, the site and tunnel, Syncthing, incidents and email, the login Worker, the docs, the fixes and the tests. The full session is exported next to this file as `ai-session.md`.

## What the AI got wrong, how I caught it, what I changed

1. **Wrong:** the first "reachable" check was a TCP connect to `wired:8080`. qemu's user networking accepts that connection on the host side even when the guest's network is cut, so the server could never look down.
   **Caught:** running `chaos.sh net-off` and seeing reachable stay green while the website timed out.
   **Changed:** reachable now waits for the guest's own ssh greeting on `:2222`, which only a live guest can send.
2. **Wrong:** the dashboard and alert copy described rules the code doesn't run. It said "5xx for 3 checks" where the checker uses any status of 400 or more for 2 checks, it said "no reply to ping" though nothing pings, and it said "1 vCPU" for a 2 vCPU VM.
   **Caught:** a docs agent was told to write every claim from the code, and it listed each mismatch it hit.
   **Changed:** the rule text is now generated from the same thresholds the checker uses, and the rest was corrected.
3. **Wrong:** the AI looked up `ultahost.berkerz.dev` with `dig` before creating it. Tailscale's MagicDNS cached the "no such name" answer for 30 minutes, so the deployed site looked dead from this machine.
   **Caught:** the site answered through Cloudflare's IP and from wired, but not locally. Asking each resolver directly showed only `100.100.100.100` returning NXDOMAIN.
   **Changed:** verification pins Cloudflare's IP with `curl --resolve`, and the cache was left to expire.

## Where I course-corrected

The AI proposed, I decided. These are the points where I overruled it, pushed back, or asked for something it hadn't thought of. Taken from the session as it happened; the export is the full record.

**Product**

- **The interviewer has to be able to break it himself.** The chaos switches only ran from my machine over my ssh keys. I asked how the interviewer would test it, and that became the lab tab: every scenario behind the login, each undoing itself.
- **One minute, not five.** The lab first undid scenarios after 2 to 5 minutes. Nobody should wait that long in a demo, so everything undoes after 60 seconds now.
- **A flapping server should still tell the customer.** The AI framed flapping as a known gap to mention. I wanted the customer told once that the server is unstable, not 30 times or not at all, so it became the "unstable" incident with one email.
- **History is not something to cut.** The AI put uptime beyond an hour below the cut line. Keeping it costs little, and "no data yet" is honest, so there are 30 days of minute rollups now and the UI says how much it covers.
- **No fake data on the dashboard.** The mock states made sense while designing. Once the lab could produce real ones, I had them removed.
- **The customer should decide what pages them.** Warnings never emailing was a fixed choice. I backlogged a settings panel (ULTA-37) for thresholds and which checks email.
- **Logs.** I asked whether we kept logs at all. We barely did, so every state change, incident and alert is now an event, persisted and shown in a Logs tab.
- **Recipients and the reboot button** were my additions, as was making the recipient list editable with several addresses.
- **Real infrastructure over local stand-ins.** The first VM was going to run on this machine. I moved it to `wired`, put a real site and Syncthing on it, put a real login in front of everything with a Cloudflare Worker, and used a real mailbox instead of a local mail catcher.

**Copy and design**

- **No copy that explains the system.** Lines like "one alert per incident, never a repeat while it lasts" were removed everywhere. Labels and data stay; explanations go to the docs.
- **Navigation in a left pane**, with the docs linked from it, matching how I lay out every multi-section page.
- **The docs diagram** was box-drawing ASCII that misaligned in the browser. I flagged it; it's Mermaid now.
- **Email templates first, then wiring.** I had the templates mocked up and approved before they went into the checker.

**Process**

- **No monolith commit.** The AI had been building for 45 minutes without committing. I asked, it committed slice by slice, and from then on each piece was committed and pushed as soon as it was checked.
- **"Are you sure?"** It said deploying might need a wrangler login. I was sure wired had one; it did. What was actually missing was the cloudflared login, which I then did.
- **Public, under my account.** It created the repo private. It's public now, and the rule is in my agent config.
- **Spec and backlog come from the board.** I had it copy them from the Copland cards rather than write them fresh.
- **Fewer tests, the right ones.** Of five drafted tests I dropped the one that overlapped and questioned the flapping one, which led to the flapping change above.

## Other surprises

- Reboots that come back within one tick don't open an incident. That was a surprise in testing, and it's the rules working as intended: a blip isn't an outage.
