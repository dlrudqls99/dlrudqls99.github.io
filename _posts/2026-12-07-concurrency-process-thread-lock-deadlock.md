---
layout: post
title: "Concurrency: The Bug That Only Happens Sometimes"
date: 2026-12-07
categories: [cs-fundamentals]
tags: [concurrency, threads, processes, locks, deadlock, fde]
description: "Concurrency basics with processes, threads, locks, race conditions, and deadlock, plus a small Python experiment that breaks and fixes a counter."
---

The bugs I trust least are the ones that disappear when I try to reproduce them. A normal bug fails every time, which is annoying but honest. A concurrency bug fails once in a while, usually when the system is busy, and then behaves perfectly while I am watching it. I have lost more time to "it worked when I ran it again" than to any other sentence in debugging.

That is why I came back to this topic. In my day-to-day work, more and more things run at the same time: parallel API calls, background jobs, several requests hitting the same record at once. The code can be correct line by line and still be wrong, because the problem is not in any single line. It is in the timing between lines.

## Process or thread: who shares what

The first distinction I wanted to get straight is what a process and a thread actually share. A process has its own memory space. Two processes cannot accidentally overwrite each other's variables, because they cannot even see them. That isolation is safe, but it is also heavy: starting a process costs more, and passing data between processes means copying it or going through some explicit channel.

Threads live inside one process and share its memory. That makes them cheap to start and easy to communicate with — they just read and write the same variables. It also makes them dangerous in exactly the same way. Shared memory is the whole story: everything good about threads and everything bad about threads comes from it.

There is one Python-specific fact I have to keep reminding myself of. In CPython, the GIL (global interpreter lock) means only one thread runs Python bytecode at a time. So threads do not speed up CPU-heavy work in Python. They do help a lot when the work is waiting — on a network call, a file, a database — because while one thread waits, another can run. For real CPU parallelism in Python, you reach for processes. Knowing which kind of waiting your program does is most of the decision.

## Race conditions: correct code, wrong timing

A race condition happens when the result depends on the order things happen to run in. The classic example is a counter. `counter += 1` looks like one step, but it is really three: read the value, add one, write it back. If two threads do this at the same time, both can read the same old value, both add one, and both write back the same new value. Two increments happened. The counter went up by one.

The other pattern I see a lot is check-then-act: check that a record does not exist, then create it. Between the check and the create, another thread can create it too. The check was true when I made it. It just stopped being true before I acted on it.

What makes these bugs nasty is that they need a specific interleaving to show up. Run the same code on a quiet machine and it passes a hundred times. Run it under load and it fails once. The fix is never "run it again and hope." The fix is to make the read-modify-write step atomic, which is what locks are for.

## Locks: taking turns on purpose

A lock (mutex) is a simple agreement: only one thread may enter a critical section at a time, and everyone else waits. Wrap the counter increment in a lock and the three steps happen as one unit. The result is boring and correct, which is exactly what I want from shared state.

The honest part is that locks are easy to misuse. Hold a lock too long and you have quietly made your program single-threaded again, just with extra waiting. Hold it while calling code you do not control and you may wait on something that is waiting on you. The habit I am trying to build is keeping critical sections small: lock, do the tiny thing that must be atomic, unlock. Everything else — the slow calls, the logging, the formatting — happens outside.

## Deadlock: everyone waiting, nobody moving

Deadlock is what happens when two threads each hold a lock the other one needs. Thread A holds lock 1 and wants lock 2. Thread B holds lock 2 and wants lock 1. Neither can proceed, neither will let go, and the program just stops. No error, no crash — silence.

The textbook lists four conditions that must all hold for a deadlock: mutual exclusion, hold-and-wait, no preemption, and circular wait. I do not need to recite them. What I need is the practical way out: break the circle. If every thread always takes locks in the same global order — lock 1 before lock 2, everywhere, no exceptions — the circle can never form. It is a boring rule and it works. Timeouts on lock acquisition are the other tool: if you cannot get a lock within a second, back off and report it instead of hanging forever. A loud failure I can see beats a silent freeze I cannot.

## A small experiment: break a counter, then fix it

The thing I actually tried, in about fifteen minutes. First, a counter incremented by two threads with no lock, with a tiny pause between reading and writing so the race shows up reliably instead of once in a blue moon. Then the same thing with a lock. Then a small deadlock, built on purpose, but with a timeout so it reports itself instead of hanging my terminal.

```python
# concurrency_basics.py — race, lock, and a deadlock that reports itself.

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
            # read-modify-write as separate steps, with a pause
            # so the race condition actually shows up
            current = counter
            time.sleep(0)
            counter = current + 1


def run_counter(use_lock):
    global counter
    counter = 0
    lock = threading.Lock() if use_lock else None
    threads = [
        threading.Thread(target=increment, args=(2000, lock))
        for _ in range(2)
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return counter


def deadlock_demo():
    lock_a = threading.Lock()
    lock_b = threading.Lock()
    result = []

    def worker(first, second, name):
        with first:
            time.sleep(0.1)  # make sure both threads hold one lock
            got_it = second.acquire(timeout=1)
            if got_it:
                second.release()
                result.append(f"{name}: got both locks")
            else:
                result.append(f"{name}: timed out — deadlock detected")

    t1 = threading.Thread(target=worker, args=(lock_a, lock_b, "T1"))
    t2 = threading.Thread(target=worker, args=(lock_b, lock_a, "T2"))
    t1.start()
    t2.start()
    t1.join()
    t2.join()
    return result


if __name__ == "__main__":
    expected = 2 * 2000
    print(f"expected:        {expected}")
    print(f"without a lock:  {run_counter(use_lock=False)}")
    print(f"with a lock:     {run_counter(use_lock=True)}")
    for line in deadlock_demo():
        print(line)
```

The unlocked run loses increments every time — in my runs it landed near 2000 instead of 4000, as if one thread's work simply did not count — and the locked run hits 4000 exactly. Seeing the number come out wrong on purpose changed how I think about it. The race is not a rare edge case that happens to other people. It is the default outcome of unsynchronized shared state; the only reason it hides is that the pause in my version is artificial, and in real code the pause is a context switch that may or may not happen.

The deadlock part taught me something too. With the timeout, the "deadlock" becomes a message I can read and a program that exits. Without it, the same code hangs forever and tells me nothing. Same bug, completely different debugging experience. If I take one operational habit from this, it is that: never wait forever on a lock without a way to notice.

## What I took away

Concurrency stopped feeling like a list of definitions once I framed it as one question: what is shared, and who can touch it at the same time? Processes share nothing by default, which is safe and heavy. Threads share everything, which is cheap and risky. A race condition is what happens when two threads touch shared state without taking turns, a lock is how they take turns, and a deadlock is what happens when the taking-turns rules form a circle.

The habit I want to keep is small. When I write code that will run concurrently, I ask where the shared state is and what the smallest atomic step around it should be — before I write the code, not after the first mysterious failure. And in Python specifically, I ask whether the work is waiting or computing, because that decides threads versus processes more honestly than habit does.
