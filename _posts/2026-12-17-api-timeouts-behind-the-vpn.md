---
published: false
layout: post
title: "When the API Times Out Only Behind the VPN"
date: 2026-12-17
categories: [cs-fundamentals]
tags: [networking, tcp, tls, dns, http2, debugging, fde]
description: "A practice problem: an API times out only from behind a customer's VPN. My guess is new connections paying full handshake costs, plus idle connections dying quietly, and the fix starts with splitting the timing."
---

An HTTPS request has several waits: find the address, open the connection, negotiate encryption, and wait for the first byte. Timing them separately tells you where the extra seconds went.

## Practice this

**Say it in 60 seconds.** I separate DNS, TCP connect, TLS, time to first byte, and body read before changing the VPN. Compare a fresh connection with a reused idle one, and a small request with a larger one; those tests distinguish idle expiry and payload-path issues from server delay.

**Try it without the notes.** Make a two-by-two table for fresh/reused connections and small/large payloads. Record which phase fails; retry once only for a safe request and explain why one successful retry is a clue, not proof of the cause.

“It works from my laptop” is a particularly unhelpful answer when the software has to run inside somebody else's network.

For this exercise, an on-prem agent calls a cloud API through a VPN. Most calls finish in about 300 ms. A few times an hour one waits 30 seconds and fails. The next attempt usually works. People remember two things about the failures: they happen after a quiet spell, and the requests tend to be large.

I can change the client this week. I can't change the network. I'd like to know whether I even need to.

## A single request has several clocks

```mermaid
sequenceDiagram
    participant W as Worker
    participant P as Connection pool
    participant N as DNS and network
    participant A as API
    W->>P: Ask for a connection
    alt Open a new connection
        P->>N: Resolve host, connect, negotiate TLS
    else Reuse an idle connection
        P-->>W: Existing connection, last used 90 s ago
    end
    W->>A: Send request
    A-->>W: First response byte
    A-->>W: Remaining response body
```

**Before the request leaves**, the worker may be waiting for a slot in its own connection pool. A pool timeout means it didn't get one in time. Looking for that request in the API's application logs is unlikely to help.

**On a fresh connection**, I'd measure DNS, TCP, and TLS separately. On a reused connection, those stages may not run at all. I want to know which path the client *actually* took: “we configured keep-alive” doesn't mean this request reused a socket.

**After sending**, a wait for the first byte can include uploading the body, proxy buffering, upstream queueing, application work and the return trip. I need a correlated timestamp or duration on the other side to separate them. A first byte from an intermediary is not proof that the application finished.

For a quick baseline on an approved, read-only test endpoint, this is what I'd run from the affected host. `TEST_URL` is a placeholder for that endpoint. I wouldn't put credentials or customer payloads in the example.

```bash
curl -sS -o /dev/null --connect-timeout 3 --max-time 10 \
  -w 'status=%{http_code} dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} first=%{time_starttransfer} total=%{time_total}\n' \
  "$TEST_URL"
```

The [curl timers](https://curl.se/docs/manpage.html#-w) are cumulative. For a completed fresh HTTPS transfer without redirects or a proxy handshake, suppose they read `0.020, 0.100, 0.270, 0.460, 0.510` seconds. That's 20 ms for DNS, about 80 ms to connect, 170 ms for TLS, 190 ms until the first byte after setup, and 50 ms to finish reading. I don't subtract timestamps for phases that never completed.

That command starts a new process each time. It can tell me that setup costs 270 ms. **It cannot reproduce a stale connection in the agent's long-lived pool.** A health check also won't tell me what happens during a large upload.

## Separate size from idle time

Here's a synthetic experiment using a local test double and an instrumented client. Assume the original client retains idle connections for 120 seconds, the test double quietly stops forwarding after 60 seconds of idle time on selected connections, and automatic retries are off. These are example failure counts, not measurements from a customer's VPN.

Use the same route, response, host and concurrency. Change just the padding on a synthetic read-only request and the connection state. Record connection ID, idle age, pool wait, bytes written, failure phase and a request ID. No payload logging.

| Connection actually used | 2 KiB request | 256 KiB request |
| --- | ---: | ---: |
| Fresh after the same quiet period | 0 / 40 timed out | 0 / 40 timed out |
| Reused after 90 s idle | 7 / 40 timed out | 8 / 40 timed out |

The difference between seven and eight is a weak reason to blame size. The stronger split is **zero of 80 fresh versus 15 of 80 reused**. I'd try a continuously reused connection as a control, then idle gaps of 30, 55, 65 and 90 seconds. If failure follows idle age rather than wall-clock time or request size, I'll ask the network team for the shortest idle timeout across the proxy, load balancer and tunnel.

Now turn that table sideways. Suppose only the large requests fail, even on new connections. I'd check whether the complete body arrived, whether a proxy rejected it with a status such as 413, and whether the write or the response stalled. Application payload size is not TCP packet size. Only with supporting transport evidence would I ask the network team to investigate path MTU or TCP segment sizing.

## Make one reversible change

For the idle case, I'd test retiring pooled connections before the observed cutoff. If the shortest verified timeout is 60 seconds, 45 seconds is a candidate, not a universal setting. The cost is more handshakes. If the client **already** expires idle connections after five seconds, I would drop this explanation for a 90-second reuse until a trace proved otherwise. Five seconds is in fact [HTTPX's documented default](https://www.python-httpx.org/advanced/resource-limits/).

This example uses Python 3.11+ and HTTPX. Create the client once at service startup and close it at shutdown. The caller supplies an absolute deadline from the running event loop's clock.

```python
import asyncio
import httpx

def make_client():
    return httpx.AsyncClient(
        limits=httpx.Limits(max_connections=12, max_keepalive_connections=8,
                            keepalive_expiry=45.0),
        timeout=httpx.Timeout(pool=0.3, connect=2.0, write=2.0, read=3.0),
    )

async def fetch_json(client, url, deadline):
    if deadline <= asyncio.get_running_loop().time():
        raise TimeoutError("request budget exhausted")
    async with asyncio.timeout_at(deadline):
        response = await client.get(url)
        response.raise_for_status()
        return response.json()
```

[HTTPX's phase timeouts](https://www.python-httpx.org/advanced/timeouts/) bound particular waits, including the wait for a chunk of data. A slow trickle of chunks can keep a read alive. The [outer deadline](https://docs.python.org/3/library/asyncio-task.html#asyncio.timeout_at) bounds cooperative asynchronous work across those waits. It can't interrupt synchronous JSON parsing or undo a request the server already accepted.

I left retries out on purpose. In the experiment I want the first failure. In the application I'd allow one retry for a safe read when the remaining budget permits it and the failed connection has been discarded. A call to the same pool does not guarantee a fresh connection. For a write with an unknown outcome I'd reconcile by operation ID instead.

## What would convince me?

Replay the same mix and compare first-attempt failures by idle-age bucket, fresh handshakes per minute, and end-to-end p95 including any retries. If fewer requests time out but every request now opens a connection, I traded an intermittent failure for a new steady cost. I'd keep the change only if the user-facing target still holds and the added setup load is acceptable.

My question for the network team would be specific: “For these request IDs, we saw reuse after 65 seconds idle, no pool wait, and no corresponding application entry. What idle policy applies on this route, and do the proxy records show those requests?” That gives them something to answer without asking them to change a firewall on a guess.
