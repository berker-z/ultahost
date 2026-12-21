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

The AI proposed, I decided. The full list, 22 points with the time and my own words for each, is in [COURSE_CORRECTIONS.md](COURSE_CORRECTIONS.md). The short version: the AI kept reaching for the cheaper stand-in (a local VM, mock data, five-minute timers, cutting history), and I kept pulling it back to something real a customer would see.

## Other surprises

- Reboots that come back within one tick don't open an incident. That was a surprise in testing, and it's the rules working as intended: a blip isn't an outage.
