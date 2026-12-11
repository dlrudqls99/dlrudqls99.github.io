---
layout: post
title: "When the Agent Server Just Freezes"
date: 2026-12-12
categories: [cs-fundamentals]
tags: [operating-systems, virtual-memory, swap, file-descriptors, debugging, fde]
description: "Diagnosing an agent server that freezes every few days: file descriptor leaks, swap thrashing, and context switching, with a Python diagnostic snapshot and a leak-proof client pattern."
---

After the concurrency post, I wanted to stay one layer lower. Threads and locks explain a lot, but they do not explain the kind of freeze I worry about most in the field: the process is still alive, the health check sometimes passes, and yet real requests just stop coming back. Restarting fixes it. For two or three days.

That pattern — works after a restart, gets worse over time, dies quietly — is what this exercise is about. It is a made-up customer scenario, the way I have been practicing: a small agent server, a vague complaint, and me having to diagnose it without guessing.

## The brief

A customer runs an internal agent server on a small on-prem VM. It answers questions over internal documents and calls a few downstream APIs (search, a database, an LLM endpoint). About 50 employees use it during the day.

The complaint is simple: "sometimes it freezes." Requests time out after 30 to 60 seconds. Sometimes it recovers on its own after a few minutes. Sometimes only a restart helps. After a restart, everything is fine for two or three days, then it comes back.

The constraints matter as much as the symptoms:

- The VM is small: 2 vCPUs, 4 GB of RAM. A bigger machine is possible next quarter, not this week.
- No restart during business hours unless it is truly stuck. A restart is visible to users.
- I get SSH access and logs, but I cannot reproduce the freeze on demand. It happens under real usage.
- The fix has to be defensible. "We restarted it and it seems fine" is not a root cause.

Success, for me, would be three things: name the actual bottleneck with evidence, make the freeze stop happening (not just later), and add a signal that warns us before users notice next time.

## Questions I would ask first

Before touching anything, I would want answers to a few discovery questions. In this exercise I have to answer them myself, so here are the assumptions I am working with:

- **Is the process dead, or alive but not answering?** Alive. `systemctl status` shows it running, and it still accepts TCP connections sometimes. This rules out a simple crash loop.
- **Is CPU at 100% during the freeze?** Not clearly. The customer says the machine "feels slow" overall, even SSH lags. That detail is interesting — if only my process were busy, SSH would still feel fine.
- **Does memory grow over days?** Yes, slowly. Nobody has a graph, but the restart-every-few-days pattern points that way.
- **Any errors in the logs?** Occasionally "Too many open files" appears, then disappears after a restart. Easy to ignore, hard to forget once you notice it.
- **What changed recently?** A new tool was added that fetches documents from an internal file server. Usage went up a little. Nothing dramatic.

Those answers already narrow it down. A process that is alive, a machine that feels slow as a whole, memory that creeps up, and a file-descriptor error in the logs. I have three suspects: memory pressure and swap, too much context switching, and file descriptor exhaustion. They are related, which is why this is a good exercise.

## The OS ideas underneath

I need three concepts straight before I can diagnose anything.

**Virtual memory and swap.** Each process thinks it has its own large memory space. The OS maps that space onto real RAM in chunks called pages, and only pages actually in use need to be in RAM. When RAM runs out, the OS can move less-used pages to disk — swap — to make room. That sounds helpful, and sometimes it is. But disk is orders of magnitude slower than RAM. If the working set (the pages the process keeps touching) does not fit in RAM, the OS spends its time moving pages in and out instead of doing work. That is thrashing: the machine is busy, CPU looks occupied, but almost no real progress happens. SSH lagging fits this picture. The whole machine is waiting on disk.

**Context switching.** When the OS switches from one thread to another, it saves the old thread's state and loads the new one's. One switch is cheap. Thousands per second are not, and the real cost is bigger than the switch itself: the new thread's data is not in CPU cache, so it runs slower until it warms up. If a server runs far more runnable threads than it has cores, threads spend their time being scheduled rather than working. Load average captures this: it counts threads that want CPU, not just threads using it. A load average of 8 on a 2-core machine means a queue, and queues mean latency.

**File descriptors.** Every open file, socket, and pipe in a process is tracked by a small integer, a file descriptor (FD). Each process has a limit — often 1024 by default. When a process hits it, opening anything new fails with "Too many open files" (EMFILE). Sockets count too. So a server that opens a new downstream connection per request and forgets to close some of them will slowly eat its own FD table until it cannot accept new requests at all. It does not crash. It just cannot open anything. From the outside, that looks exactly like a freeze.

The nasty part is how these three feed each other. A slow downstream makes requests pile up. Piled-up requests hold sockets open longer, so FDs climb. Each request also holds memory (documents, embeddings, response buffers), so RAM fills, swap starts, everything slows down, and requests pile up even more. A freeze is rarely one cause. It is a loop.

## How I would diagnose it, in order

I would go in this order, cheapest evidence first:

1. **Is it alive, and is it accepting work?** Process status, listening port, a local `curl` to the health endpoint. This separates "dead" from "stuck."
2. **Memory and swap.** `free -m` for the headline, then `vmstat 1` for the story: the `si`/`so` columns show swap-in and swap-out per second. Sustained non-zero values during a freeze mean thrashing. I would also check the process's RSS (resident set size — pages actually in RAM) over time, and look for OOM-killer entries in the kernel log. An OOM kill would be a different story: a clean death, not a freeze.
3. **File descriptors.** Count what the process holds versus its limit: `ls /proc/<pid>/fd | wc -l` against `cat /proc/<pid>/limits`. If the count is near the limit, list them (`ls -l /proc/<pid>/fd`) and see what they are — sockets to which downstream? Many in `CLOSE_WAIT` state (visible via `ss -tanp`) means the other side closed and we never did. That is a leak with an address on it.
4. **Threads and context switches.** `top -H -p <pid>` shows per-thread CPU. `vmstat`'s `cs` column shows context switches per second. If the thread count is in the hundreds on 2 cores and `cs` is huge, the server is spending its budget on scheduling. Load average versus core count tells me if there is a queue.
5. **Downstream waits.** Only after the local picture is clear: are requests blocked on a slow API? Thread stack dumps (`py-spy dump` for Python) show where threads are actually parked. If most threads sit in a socket read with no timeout, I have found the other half of the loop.

The order is deliberate. Steps 2 and 3 can be checked in a minute and, in this scenario, I expect them to light up: swap activity during freezes, and an FD count that climbs between restarts. That combination is my working hypothesis: a connection leak (the new document-fetching tool is my prime suspect) slowly exhausts FDs, requests queue up holding memory, and swap thrashing turns a local problem into a machine-wide freeze.

## The fix, and what I rejected

The fix has three parts, and none of them is "restart more often."

**Stop the leak.** Every downstream call goes through a connection pool with a hard size limit, and every response is closed with a context manager, no exceptions. Timeouts on every socket operation — connect timeout and read timeout, both. A request that waits forever holds an FD and memory forever. Bounded concurrency with a semaphore: if 20 requests are already in flight to a downstream, the 21st waits briefly or fails fast with a clear error, instead of opening connection number 21.

**Make memory pressure survivable.** Cap how much a single request can hold: stream large documents instead of loading them whole, and put a size limit on request payloads. Then, a judgment call: for a latency-sensitive server, I would rather have the process killed by the OOM killer and restarted cleanly by the service manager than thrash in swap for ten minutes. So: keep swap small or set `vm.swappiness` low, set a memory limit on the service, and let the supervisor restart it. A 5-second restart users barely notice beats a 10-minute freeze they all notice. This is a real trade-off — on a batch machine I would choose the opposite.

**See it coming.** Export three numbers and alert on them: FD count as a percentage of the limit (warn at 70%), swap-in/out rate (warn on sustained activity), and in-flight request count. The freeze took days to develop. With these signals, it would have been a Tuesday-afternoon ticket instead of a user complaint.

Things I considered and rejected:

- **Just raise the FD limit to 65536.** This only moves the wall. A leak that eats 1024 FDs in three days eats 65536 eventually, and meanwhile each leaked connection holds memory too. Raising the limit a bit (to, say, 8192) is fine after the leak is fixed, as headroom. As the fix itself, it is a delay, not a solution.
- **Add more swap.** More swap makes thrashing last longer, not better. The problem is the working set not fitting, and swap does not fix that; it just makes the failure slower and harder to read.
- **Nightly restart cron.** It hides the leak, resets the evidence, and still leaves the freeze window open on a busy day. I understand why teams do it. I would not sign my name to it as a fix.
- **Rewrite the server in a faster language.** The bottleneck here is resource management, not language speed. A leak in any language exhausts FDs. This would be months of work aimed at the wrong layer.

## The coding part

Two small pieces. First, a diagnostic snapshot I can run on the box during an incident — it reads `/proc` directly, so it works even when the machine is struggling and I do not want to install anything. Second, the leak-proof downstream client pattern: pooled, timed out, and bounded.

```python
# diagnose.py — one-shot snapshot of the three suspects.
# Reads /proc directly; no dependencies, safe to run on a sick box.

import os


def fd_snapshot(pid: int) -> dict:
    fd_dir = f"/proc/{pid}/fd"
    try:
        fds = os.listdir(fd_dir)
    except FileNotFoundError:
        return {"error": "process not found"}

    # What are the FDs pointing at? Sockets show as socket:[inode].
    kinds = {"socket": 0, "file": 0, "pipe": 0, "other": 0}
    for fd in fds:
        try:
            target = os.readlink(os.path.join(fd_dir, fd))
        except OSError:
            kinds["other"] += 1
            continue
        if target.startswith("socket:"):
            kinds["socket"] += 1
        elif target.startswith("pipe:"):
            kinds["pipe"] += 1
        elif target.startswith("/"):
            kinds["file"] += 1
        else:
            kinds["other"] += 1

    limit = None
    with open(f"/proc/{pid}/limits") as f:
        for line in f:
            if line.startswith("Max open files"):
                limit = int(line.split()[3])
    return {"open_fds": len(fds), "fd_limit": limit, "by_kind": kinds}


def memory_snapshot(pid: int) -> dict:
    rss_kb = None
    with open(f"/proc/{pid}/status") as f:
        for line in f:
            if line.startswith("VmRSS:"):
                rss_kb = int(line.split()[1])
    swap = {}
    with open("/proc/meminfo") as f:
        for line in f:
            if line.startswith(("SwapTotal:", "SwapFree:")):
                key, value = line.split(":")
                swap[key] = int(value.split()[0])  # kB
    return {"rss_mb": (rss_kb or 0) // 1024, **swap}


if __name__ == "__main__":
    import sys

    pid = int(sys.argv[1])
    print("fds:   ", fd_snapshot(pid))
    print("memory:", memory_snapshot(pid))
    # During a freeze, run this twice a minute apart.
    # FD count climbing + swap free shrinking = the loop is live.
```

```python
# downstream.py — pooled, timed-out, bounded. The leak-proof shape.

import threading

import requests
from requests.adapters import HTTPAdapter


class DownstreamClient:
    """One client per downstream service. Reuse it; never create per request."""

    def __init__(self, base_url: str, max_concurrent: int = 20):
        self.base_url = base_url
        self.session = requests.Session()
        # The pool size IS the FD budget for this downstream.
        adapter = HTTPAdapter(
            pool_connections=max_concurrent,
            pool_maxsize=max_concurrent,
        )
        self.session.mount("http://", adapter)
        self.session.mount("https://", adapter)
        # Backpressure: at most max_concurrent calls in flight.
        self.gate = threading.BoundedSemaphore(max_concurrent)

    def get_json(self, path: str, timeout=(3, 10)):
        # Fail fast instead of queueing unboundedly behind a sick downstream.
        if not self.gate.acquire(timeout=5):
            raise RuntimeError("downstream saturated: too many in-flight calls")
        try:
            # The context manager closes the response even on error.
            # timeout=(connect, read): no socket waits forever.
            with self.session.get(
                self.base_url + path, timeout=timeout
            ) as resp:
                resp.raise_for_status()
                return resp.json()
        finally:
            self.gate.release()
```

The part I want to remember is that none of this code is clever. The pool bounds the FDs, the timeout bounds the waiting, the semaphore bounds the concurrency, and the context manager guarantees the close. Four boring bounds, and the whole freeze loop loses its fuel.

## How I would verify it

- **Reproduce the leak first.** In a test environment, run the old code path against a downstream that closes connections abruptly, and watch the FD count climb with the snapshot script. If I cannot reproduce it, my hypothesis is just a story.
- **Soak test the fix.** Run the fixed server under load for 24 hours. The FD count should be flat, not a slow staircase. Swap-in/out should stay at zero. RSS should plateau.
- **Break the downstream on purpose.** Make the document service hang. The agent server should fail requests fast with clear errors, keep its FD count bounded, and recover on its own when the downstream returns — no restart.
- **Watch the same three numbers in production** for the first week: FD percentage, swap activity, in-flight count. The alert thresholds get tuned from real data, not from my guesses.

## Follow-up questions I would expect

- "How do you tell swap thrashing apart from plain CPU saturation?" In thrashing, CPU is busy but throughput collapses and `vmstat` shows heavy swap traffic plus high I/O wait. In CPU saturation, the work is real and swap is quiet. The `si`/`so` columns are the fastest discriminator I know.
- "If we raise the FD limit tenfold, what breaks next?" Memory. Each open connection carries buffers and request state. With a leak, a bigger FD table just means more memory held by dead connections, so the freeze returns as an OOM instead. Limits should be sized from the pool design, not from hope.
- "The customer will not give you SSH. Now what?" Then the diagnostic snapshot has to ship inside the product: a `/debug/resources` endpoint (authenticated, internal only) exposing FD count, RSS, thread count, and in-flight requests. Same data, no shell. Honestly, that is worth building even with SSH.
- "Why not just run more replicas?" Replicas help with load, not with a leak — each replica leaks on its own schedule, and now I have three freezes to explain instead of one. Fix the leak, then scale.

## What I took away

What I took from this exercise is that "the server froze" is not a diagnosis, it is a symptom with a small set of usual causes, and the OS gives me the instruments to tell them apart: swap counters, FD counts, thread states. The freeze pattern — fine after restart, worse over days — almost always means something is being consumed and not returned: descriptors, memory, connections.

The habit I want to keep is bounding things. Every resource a request touches should have a limit and a guaranteed release: a pool size, a timeout, a semaphore, a context manager. Unbounded is how a small leak becomes a machine-wide freeze. And when something does go wrong, I want the graph to have told me before the users did.
