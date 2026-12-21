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

## Smaller corrections along the way

- It drafted a full Syncthing admin UI exposed through the tunnel. I kept the UI inside the VM instead, reached over an ssh tunnel only.
- UI copy that narrated the system ("one alert per incident, never a repeat while it lasts") was removed everywhere. Labels and data stay, explanations go to the docs.
- It created the GitHub repo as private. It's public now, and the rule is in my agent config.
- The docs diagram came out as box-drawing ASCII that misaligned in the browser. It's a Mermaid diagram now.
- Reboots that come back within one tick don't open an incident. That was a surprise in testing, and it's the rules working as intended: a blip isn't an outage.
