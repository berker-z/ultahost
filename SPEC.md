# Spec: server health monitor

## Problem

Customers find out their server is in trouble when their own users tell them. By then the site has been down for a while, and the first message they get is a complaint.

## User

A hosting customer with one VPS running a website and maybe a service or two. They are not watching it. They might be a small business owner or a developer with other things to do; either way they want to be told, not to check.

## Success metric

The share of critical incidents the customer hears about from us before anyone else tells them. Second to that, the time from a problem starting to the email landing.

## In scope

- A mock customer VPS (qemu on `wired`) with a website and Syncthing, plus switches that break it on purpose.
- A checker next to the VM that looks from outside (is it reachable, does the site answer, how fast) and from inside over ssh (disk, memory, CPU, Syncthing).
- Each check has a state: ok, warn, crit or unknown. Thresholds are fixed for now.
- Incidents: one opens when something stays critical, and closes when it clears. One email when it opens, one when it closes, to every alert recipient.
- A dashboard showing status, checks, the last hour, incidents and a log of every state change. It also has a reboot button and an editable recipient list.
- One shared login in front of everything except the docs.

## Out of scope

DDoS (that is the provider's problem at the network edge, the customer can't act on it), more than one server, SMS or Slack, history beyond about an hour, SSL expiry, planned maintenance windows, per-customer accounts.

## Assumptions and open questions

- We are the hosting provider, so we can reach the customer's server from outside and have ssh access for the inside metrics. A real product would use an agent or the hypervisor instead of ssh.
- Email is the channel customers actually read. Unconfirmed; worth asking real customers.
- Thresholds (disk 90%, two failed checks for "down") are guesses. Customers will want to tune them.
- Warnings never email. If customers want early warning for disk, that is the projection item below the cut line.
