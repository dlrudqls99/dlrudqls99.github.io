---
layout: post
title: "Concurrency: The Bug That Only Happens Sometimes"
date: 2026-12-07
categories: [cs-fundamentals]
tags: [concurrency, threads, processes, locks, deadlock, fde]
description: "A counter that loses increments only sometimes: race conditions, locks, and deadlock, with a small Python experiment."
---

The bugs I trust least are the ones that disappear when I try to reproduce them. A concurrency bug fails once in a while, usually when the system is busy, and then behaves perfectly while I am watching it. I have lost more time to "it worked when I ran it again" than to any other sentence in debugging.

More and more of my work runs at the same time: parallel API calls, background jobs, several requests hitting the same record at once. So I went back to the basics.

## The problem

Two threads each add 1 to a shared counter, 2,000 times. The result should be 4,000. Sometimes it is not. The code looks correct line by line, and on a quiet machine it passes a hundred times. Under load it fails once.

That is the whole problem with concurrency: the bug is not in any single line. It is in the timing between lines.

## How I would solve it

First, what is shared? A process has its own memory, so two processes cannot overwrite each other's variables. Safe, but heavy. Threads live inside one process and share its memory. Cheap and easy to communicate with, and dangerous for exactly the same reason. Shared memory is the whole story.

One Python fact I keep reminding myself of: the GIL means only one thread runs Python bytecode at a time. Threads do not speed up CPU-heavy work in Python. They help when the work is waiting — on a network call, a file, a database. For real CPU parallelism, reach for processes.

Now the counter. `counter += 1` looks like one step, but it is three: read, add one, write back. Two threads can read the same old value, both add one, and both write back the same new value. Two increments happened. The counter went up by one. That is a race condition: the result depends on the order things happen to run in.

Here is that race, step by step:

```mermaid
sequenceDiagram
    participant A as Thread A
    participant C as Shared counter
    participant B as Thread B
    A->>C: read value 5
    B->>C: read value 5
    A->>C: write back 6
    B->>C: write back 6
    Note over C: two increments, counter up by one
```

**Thread A reads.** It loads the current value, 5, into its own working copy. Nothing has changed in the shared counter yet.

**Thread B reads.** Before A writes anything, B also reads 5. Both threads now believe the next value should be 6.

**Thread A writes back 6.** Correct on its own. One increment happened, and the counter moved from 5 to 6.

**Thread B writes back 6.** Also correct on its own, and that is the trap. B overwrites A's result with the same 6, so one increment silently disappears.

**The shared counter.** Two increments ran, the counter went up by one. No line of code is wrong; the timing between lines is the bug.

The fix is to make those three steps happen as one unit. That is what a lock is for: only one thread enters the critical section at a time, everyone else waits. The habit I am building is keeping critical sections small. Lock, do the tiny thing that must be atomic, unlock. The slow calls and logging happen outside, or I have quietly made my program single-threaded again.

Locks have their own failure mode. Thread A holds lock 1 and wants lock 2. Thread B holds lock 2 and wants lock 1. Neither can proceed, neither lets go, and the program just stops. No error, no crash — silence. That is deadlock. The practical way out is to break the circle: if every thread always takes locks in the same global order, lock 1 before lock 2, everywhere, the circle can never form. And never wait forever on a lock. A timeout turns a silent freeze into a message I can read.

Here is the experiment I ran. Two threads, 2,000 increments each, once without a lock and once with. The tiny pause between reading and writing makes the race show up reliably instead of once in a blue moon.

```python
import threading
import time

counter = 0

def increment(n, lock=None):
    global counter
    for _ in range(n):
        if lock is not None:
            with lock:
                counter += 1
        else:
            current = counter
            time.sleep(0)  # pause so the race actually shows up
            counter = current + 1

def run_counter(use_lock):
    global counter
    counter = 0
    lock = threading.Lock() if use_lock else None
    threads = [threading.Thread(target=increment, args=(2000, lock))
               for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return counter

print("expected:       4000")
print("without a lock:", run_counter(use_lock=False))
print("with a lock:   ", run_counter(use_lock=True))
```

The unlocked run landed near 2,000 instead of 4,000, as if one thread's work simply did not count. The locked run hit 4,000 exactly. Seeing the number come out wrong on purpose changed how I think about it. The race is not a rare edge case. It is the default outcome of unsynchronized shared state. It only hides because in real code the pause is a context switch that may or may not happen.

## What I took away

Concurrency is one question: what is shared, and who can touch it at the same time? Before I write concurrent code, I want to name the shared state and the smallest atomic step around it. And in Python, I ask whether the work is waiting or computing, because that decides threads versus processes more honestly than habit does.
