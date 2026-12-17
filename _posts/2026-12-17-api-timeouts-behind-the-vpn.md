---
layout: post
title: "When the API Times Out Only Behind the VPN"
date: 2026-12-17
categories: [cs-fundamentals]
tags: [networking, tcp, tls, dns, http2, debugging, fde]
description: "A practice problem: an API times out only from behind a customer's VPN. My guess is new connections paying full handshake costs, plus idle connections dying quietly, and the fix starts with splitting the timing."
---

"Works on my machine" is annoying. "Works everywhere except the customer's network" is worse, because now I cannot even reproduce it.

Today's practice problem is that one. Let me try to solve it the way I would in front of a customer.

## The problem

A customer's internal agent runs on-prem and calls a cloud API through their VPN. From my laptop and from the cloud, the same call takes about 300 ms. From the customer's server, most calls are fine, but a few times an hour one hangs and times out after 30 seconds. Retrying usually works. Small requests seem safer than large ones, and the first call after a quiet period fails more often than the rest.

I cannot change their VPN or firewall this week. I can change my client code and ask their network team for specific settings.

## How I would solve it

My first move is to stop saying "the network is slow." A request is not one step. It is DNS lookup, then a TCP connection, then a TLS handshake, then the actual request. Each step can hang for a different reason, and I want to know which one.

One curl command splits the timing for me:

```bash
curl -o /dev/null -s -w "dns %{time_namelookup} connect %{time_connect} tls %{time_appconnect} first-byte %{time_starttransfer} total %{time_total}\n" https://api.example.com/health
```

Run it in a loop from the customer's server and compare the slow runs with the fast ones. Where the extra seconds sit is where I look.

Here is the request as a sequence, because each step can hang for its own reason:

```mermaid
sequenceDiagram
    participant C as Client on customer server
    participant D as DNS
    participant V as VPN and firewall
    participant A as Cloud API
    C->>D: look up host name
    C->>V: open TCP connection
    V->>A: forward connection
    C->>A: TLS handshake
    C->>A: send request
    A-->>C: response
```

**DNS lookup.** Turning the host name into an address. Usually fast, but it is a separate step with its own timing, so it gets measured separately.

**TCP connection through the VPN.** Opening the connection means packets travel through the tunnel and the firewall. This is where idle connections quietly die: the firewall forgets them, and the client only finds out when it tries to use one.

**TLS handshake.** Setting up encryption costs extra round trips. On a VPN with real latency, paying this on every request adds up fast.

**Send request.** The actual data. This is where packet size matters: large payloads can hang if packets too big for the tunnel get dropped silently.

**Response.** The first byte back tells me the server is alive and working. If everything before this was fast and this step is slow, the problem is probably not the network at all.

Now the clues. "First call after a quiet period fails" makes me suspect dead idle connections. Firewalls and NAT devices quietly forget connections that sit idle too long. My client still thinks the connection is open, sends a request into the void, and waits. TCP does retransmit lost packets, but with growing waits between tries, so a dead connection can eat the whole 30 seconds before anyone gives up. The retry works because it opens a fresh connection.

"Small requests are safer" points somewhere else: packet size. A VPN wraps each packet in extra headers, so the biggest packet that fits through is smaller than on a normal network. If something along the path silently drops packets that are too big instead of reporting the problem, small requests pass and large ones hang and retransmit. This is the classic VPN trap, and honestly it is the one I would forget to check.

There is also a boring possibility: my code opens a new connection for every request. Then every call pays DNS plus TCP plus TLS, several round trips before any real data moves. On a VPN with, say, 80 ms of latency, that setup alone can cost half a second, and any hiccup during it looks like a timeout.

So my fix, in order:

- Reuse connections. One client with a connection pool and keep-alive, so most calls skip DNS, TCP, and TLS entirely. HTTP/2 helps more here: many requests share one connection instead of opening one each.
- Set a short connect timeout and a sane read timeout, so a dead connection fails in seconds, not 30. Retry once on a fresh connection, but only for requests that are safe to repeat.
- If large payloads are the failing ones, ask the network team about MSS clamping, which makes both sides agree on a smaller packet size that fits through the VPN.

```python
import httpx

# One client for the whole process: connections get reused,
# so most requests skip DNS + TCP + TLS setup.
client = httpx.Client(
    http2=True,
    timeout=httpx.Timeout(connect=3.0, read=10.0, write=10.0, pool=5.0),
    limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
)

def get_json(url):
    return client.get(url).raise_for_status().json()
```

What I would not do: raise the timeout to 120 seconds and call it fixed. That turns a 30-second hang into a 120-second hang. The user still waits; I just stopped hearing about it.

## What I took away

A timeout is not a diagnosis. Split the request into DNS, connect, TLS, and first byte, and the slow step usually names the problem. Behind a VPN, my first suspects are dead idle connections and packet size, and my first fix is reusing connections instead of paying setup costs on every call.
