---
layout: post
title: "When the Agent Server Just Freezes"
date: 2026-12-12
categories: [cs-fundamentals]
tags: [operating-systems, virtual-memory, swap, file-descriptors, debugging, fde]
description: "A practice problem: an agent server freezes every few days and a restart only helps for a while. My guess is a file descriptor leak feeding swap thrashing, and the fix is bounding everything."
---

I keep coming back to one kind of bug. The server is alive, but it stops answering. Restarting fixes it, for two or three days. Then it freezes again.

Today's practice problem is exactly that. Let me try to solve it the way I would in front of a customer.

## The problem

A customer runs an internal agent server on a small on-prem VM: 2 vCPUs, 4 GB of RAM. It answers questions over internal documents and calls a few downstream APIs. About 50 employees use it during the day.

Sometimes requests time out after 30 to 60 seconds. Sometimes it recovers on its own, sometimes only a restart helps. After a restart everything is fine for two or three days. The logs occasionally show "Too many open files". During a freeze, even SSH feels slow. I cannot reproduce it on demand, and a bigger machine is possible next quarter, not this week.

## How I would solve it

"Fine after restart, worse over days" is the biggest clue. That pattern almost always means something is being used up and not returned. My two suspects: file descriptors and memory.

First, file descriptors. Every open file and socket in a process is tracked by a small number called a file descriptor, and each process has a limit, often 1024. The log message is already pointing here. One command tells me the truth:

```bash
ls /proc/<pid>/fd | wc -l      # how many are open
cat /proc/<pid>/limits          # what the limit is
```

If the count is close to the limit, I have my answer. The server probably opens a new connection per request and sometimes forgets to close it. The count only grows. Once it hits the limit, the server cannot accept new requests at all. The process is alive, it just cannot open anything. From the outside, that looks exactly like a freeze.

Second, memory. SSH lagging means the whole machine is slow, not just my process. That makes me suspect swap. When RAM runs out, the OS moves less-used memory pages to disk to make room. Disk is far slower than RAM, so if the pages the process keeps touching do not fit in 4 GB, the OS spends its time moving pages in and out instead of doing work. This is called thrashing. `vmstat 1` shows it clearly: if the `si` and `so` columns (swap in, swap out) stay busy during a freeze, the machine is thrashing.

I think the two suspects are actually one loop. A slow downstream API makes requests pile up. Each piled-up request holds a socket and some memory. File descriptors climb, RAM fills, swap starts, everything gets slower, and requests pile up even more.

Drawn out, the loop looks like this:

```mermaid
flowchart LR
    A[Slow downstream API] --> B[Requests pile up]
    B --> C[Sockets and memory held<br/>file descriptors climb]
    C --> D[RAM fills<br/>swap thrashing]
    D --> E[Everything gets slower]
    E --> B
```

**Slow downstream API.** The trigger. One dependency gets slow, and requests that should finish in milliseconds start waiting.

**Requests pile up.** Waiting requests do not disappear. New ones keep arriving, so the queue of unfinished work grows.

**Sockets and memory held.** Each waiting request holds an open socket, which is a file descriptor, plus its own memory. This is where the descriptor count climbs toward the limit.

**RAM fills, swap thrashing.** With 4 GB of RAM, held memory pushes the machine into swap. The OS spends its time moving pages to and from disk instead of doing work, which is why even SSH feels slow.

**Everything gets slower.** Slower responses mean requests wait longer, which piles up more requests. The arrow back to the start is the whole problem: the loop feeds itself until a restart breaks it.

So the fix is to bound everything a request touches:

- One connection pool per downstream, with a fixed size. The pool size is the file descriptor budget.
- A timeout on every call. A request that waits forever holds a socket and memory forever.
- Close every response with a context manager, no exceptions.
- Alert on two numbers: file descriptors as a percentage of the limit, and swap activity. This freeze took days to develop. With those signals, it would have been a quiet ticket instead of a user complaint.

```python
import requests
from requests.adapters import HTTPAdapter

session = requests.Session()
adapter = HTTPAdapter(pool_connections=20, pool_maxsize=20)
session.mount("http://", adapter)
session.mount("https://", adapter)

def get_json(url):
    # timeout=(connect, read): no socket waits forever.
    # The with-block closes the response even on error.
    with session.get(url, timeout=(3, 10)) as resp:
        resp.raise_for_status()
        return resp.json()
```

What I would not do: raise the file descriptor limit to 65536, or add more swap. Both only move the wall. A leak that eats 1024 descriptors in three days eats 65536 eventually, and more swap just makes thrashing last longer.

## What I took away

"Fine after restart, worse over days" means something countable is leaking: descriptors, memory, connections. The fix is boring on purpose. A pool size, a timeout, a guaranteed close. Unbounded is how a small leak becomes a machine-wide freeze.
