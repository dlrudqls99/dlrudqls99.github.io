---
published: false
layout: post
title: "When the Agent Server Just Freezes"
date: 2026-12-12
categories: [cs-fundamentals]
tags: [operating-systems, virtual-memory, swap, file-descriptors, debugging, fde]
description: "A practice problem: an agent server freezes every few days and a restart only helps for a while. My guess is a file descriptor leak feeding swap thrashing, and the fix is bounding everything."
---

A file descriptor is a handle the operating system gives a process for an open file or network connection. When the process runs out of handles, it can still be alive while new connections fail.

## Practice this

**Say it in 60 seconds.** I use the time pattern as a clue, not a diagnosis: measure file descriptors by type, in-flight requests, memory pressure, and dependency latency during the freeze. If slow calls drive resource retention, cap concurrency and queue size, enforce deadlines, and check those signals flatten under the same load.

**Try it without the notes.** Run a stub dependency that stalls when 30 jobs arrive at once. Assert the in-flight cap and queue bound, and verify open descriptors return near baseline after the deadline; increasing the OS limit alone is not a pass.

The server is alive. It just stops answering. A restart buys two or three days, which is long enough to make the restart look like a fix.

Here is the practice case. An internal agent answers questions over documents and calls a few downstream APIs. About 50 people use it on a VM with two CPUs and 4 GB of RAM. During a freeze, requests wait 30 to 60 seconds. The logs sometimes say “Too many open files.” Even SSH feels slow. A larger machine is possible next quarter. What would I do this afternoon?

## Capture the recovery, too

My first guess was a file descriptor leak feeding swap pressure. I'd try to disprove it before changing a limit. On a Linux test host, I want several samples from **the same worker**, including one after pending work drains without a restart.

```bash
pid=1234  # use the worker PID, not the supervisor
ls -1 "/proc/$pid/fd" | wc -l
grep 'Max open files' "/proc/$pid/limits"
grep -E 'VmRSS|VmSwap|Threads' "/proc/$pid/status"
cat /proc/pressure/memory  # if pressure accounting is available
vmstat 1 5
```

I'd count sockets, regular files and pipes separately, without logging filenames or request contents. Each open socket takes a file descriptor. A healthy connection pool can retain some idle sockets, so I compare against a warmed baseline. I also want the exact failing operation: an accept failure and an outbound connection failure can look identical to the user.

Suppose these are the observations. **All numbers are illustrative.** The worker's soft descriptor limit is 1,024. The memory pressure column is host-wide, not a per-process measurement.

| Sample | Active jobs | Open FDs | Of those, sockets | Worker RSS | Memory PSI full, avg10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Warm | 3 | 84 | 44 | 510 MiB | 0% |
| Dependency stalls | 120 | 432 | 392 | 1,450 MiB | 1% |
| Requests fail | 315 | 1,021 | 981 | 3,010 MiB | 18% |
| After drain, no restart | 3 | 89 | 49 | 590 MiB | 0% |

There are 40 non-socket descriptors in every row. The growth is in sockets, and almost all of it disappears when the work finishes. I'd investigate **too many simultaneous waits** before hunting for a permanent file leak. I'd still repeat the test: if the quiet baseline goes 89, 130, 171 after successive bursts, the conclusion changes.

The 18% reading means that during the ten-second averaging window all non-idle tasks were stalled on memory pressure for a substantial share of time. It doesn't identify the cause. I'd check [Linux pressure metrics](https://docs.kernel.org/accounting/psi.html) alongside swap-in and swap-out rates, disk latency and the VM or container's memory limit. Ignore the first historical row of `vmstat` when interpreting the incident. Slow SSH alone doesn't prove swapping, and a host with no swap can still stall on reclaim.

## How can 50 people create 315 jobs?

They can't if each has one outstanding request and the service does no background work. That inconsistency is the next thing I'd investigate. Suppose each question fans out to three tools and the UI resubmits on timeout while the first batch keeps running. Fifty users can now account for 300 tool calls across two waves. The rest might be background work. I'd count distinct parent IDs and attempts before accepting that story.

```mermaid
flowchart TD
    A[Dependency slows] --> B[More unfinished calls]
    B --> C[Sockets and buffers stay live]
    C --> D[Less capacity to finish work]
    D --> B
    B --> E[Caller gives up and retries]
    E --> B
```

One way to check the scale: at a steady ten tool calls per second, a mean lifetime of 300 ms implies roughly three in flight. At 30 seconds it implies 300 if the system can sustain that rate. This is an average in stable conditions, not a prediction for every second of a growing queue.

If the dependency is healthy, descriptors are flat, and two worker stacks repeatedly show each waiting for a lock held by the other, I'd investigate a deadlock instead. Adding connections won't break a lock cycle.

## Decide who waits

I'd pause background work and cap calls to the slow dependency before restarting a worker. If I need a restart to restore service, capture a sample first if that doesn't delay recovery. Drain one worker at a time when redundant capacity exists. Preserve user drafts and tell callers when a result is incomplete.

For a concrete exercise, let **four** jobs run, **eight** wait, and reject the rest promptly. With two workers, a per-worker limit of four means up to eight active calls, not four. Decide where the shared budget lives. A pool with four sockets and an unbounded line of callers is still an unbounded system.

Here's a small test I can run without opening any sockets. It deliberately stalls four workers before submitting the rest of a 30-job burst. The event stands in for a dependency. The queue contains small IDs, not entire uploaded documents.

```python
import asyncio

async def burst():
    queue = asyncio.Queue(maxsize=8)
    release = asyncio.Event()
    active = done = rejected = 0

    async def worker():
        nonlocal active, done
        while True:
            job = await queue.get()
            active += 1
            try:
                await release.wait()
                done += 1
            finally:
                active -= 1
                queue.task_done()

    workers = [asyncio.create_task(worker()) for _ in range(4)]
    try:
        for job in range(4):
            queue.put_nowait(job)
        await asyncio.sleep(0)  # let each worker take one
        for job in range(4, 30):
            try:
                queue.put_nowait(job)
            except asyncio.QueueFull:
                rejected += 1
        assert (active, queue.qsize(), rejected) == (4, 8, 18)
        release.set()
        await asyncio.wait_for(queue.join(), timeout=2)
        assert (active, done) == (0, 12)
    finally:
        for task in workers:
            task.cancel()
        await asyncio.gather(*workers, return_exceptions=True)

asyncio.run(burst())
```

That proves admission and cleanup **in the model**. It proves nothing about real sockets. For the next test I'd replace the event with a local stub that accepts a request, returns the headers, then stalls the body. Give each job a deadline at arrival, discard expired queued jobs, and check that cancellation closes the response and releases its slot. Repeat with a disconnected caller and an exception while parsing.

A cap can make the graphs beautiful by rejecting everyone. I'd report completed questions, explicit refusals and timed-out questions together, then check the warmed descriptor baseline after each burst. If it climbs while active work returns to zero, I still have a leak to find.
