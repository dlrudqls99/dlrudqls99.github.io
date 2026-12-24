---
published: false
layout: post
title: "Big-O Is a Tradeoff, Not a Grade"
date: 2026-12-01
categories: [cs-fundamentals]
tags: [big-o, complexity, sorting, binary-search, fde]
description: "Big-O as a tradeoff, not a grade: input size, lookup count, and what is scarce — time or memory."
---

I caught myself suggesting a hash map for a lookup that ran a few hundred times a day, on a list that was already sorted. It wasn't wrong, exactly. It just wasn't a decision.

Big-O describes how the work grows as the input gets bigger. It does not tell you the exact time in milliseconds. If you only need one lookup, scanning can beat building an index you will immediately throw away.

The missing question was **how many lookups happen before I throw the index away?**

## What counts as one lookup?

Suppose a retrieval service gets 50 document IDs back from search. It needs to check which IDs are in a sorted snapshot of 100,000 eligible documents before fetching the text. A new snapshot can replace the previous one every minute. Each worker has 6 MiB to spare beyond the input arrays, including during a refresh. These are example constraints, not measurements from a deployment.

One request is 50 membership tests. At 20 requests per minute, that's 1,000 tests per snapshot if one process handles all the requests. Split those requests across four workers with separate indexes and each gets about 250 tests to pay back its own build. Spread them across 100 isolated workspaces and the average tells me almost nothing about the quiet ones.

The result must preserve **candidate order**. Converting the candidates to a set and taking an intersection would lose the ranking. The thing I might index is the eligibility list, not the results.

## Three costs, not one

Let `n` be the number of eligible IDs and `q` the lookups that reuse a snapshot. For fixed-size IDs:

| Strategy | Build | q lookups | Extra storage |
| --- | --- | --- | --- |
| Scan the input | None | O(qn) worst case | O(1) |
| Bisect sorted input | None | O(q log n) | O(1) |
| Build a set | O(n) expected | O(q) expected | O(n) |

If the input arrives unsorted, a sorted copy adds O(n log n) comparison time in the worst case and O(n) extra space. That's different from binary search on an array I already have. A [binary search](https://docs.python.org/3/library/bisect.html) finds an insertion position, not proof the value exists. Inserting into a Python list still has to shift elements.

I would start with binary search here. At 100,000 entries it needs at most 17 bisection steps per lookup, plus the equality check. A set can still win for a busy workspace, but only if there's room for it.

```mermaid
flowchart TD
    A[Snapshot arrives] --> B{Already sorted?}
    B -->|yes| C[Measure binary search]
    B -->|no| D[Measure scan and sort cost]
    C --> E{Set fits during refresh?}
    D --> E
    E -->|no| F[Keep the cheaper feasible baseline]
    E -->|yes| G[Compare total time per snapshot]
```

## Put a price on rebuilding

Imagine a set takes 4 ms to build, a binary search takes 0.50 µs and a set lookup takes 0.10 µs. These are round numbers to check the math. The set saves 0.40 µs each time. It needs **10,000 lookups** just to break even: 4,000 µs divided by 0.40 µs. At 250 lookups it saves 100 µs and costs 4,000 µs to build.

That's CPU time over a whole snapshot. If the first request has to build the set synchronously, it can also pay nearly all the delay. A background rebuild avoids that stall but can temporarily keep two sets alive.

## A benchmark I can rerun

I want the same answers and the same targets for every method. In the 1,000-query batches, half the targets are odd IDs and therefore misses. The timing includes a fresh index build for every batch. Memory is measured separately so tracing doesn't distort the timings.

```python
from bisect import bisect_left
from statistics import median
from timeit import repeat
import tracemalloc

def contains(ids, x):
    i = bisect_left(ids, x)
    return i < len(ids) and ids[i] == x

def compare(n, q):
    ids = list(range(0, 2*n, 2))
    targets = [2*((i*7919) % n) + i % 2 for i in range(q)]

    def scan():
        return [x for x in targets if x in ids]

    def binary():
        return [x for x in targets if contains(ids, x)]

    def indexed():
        allowed = set(ids)
        return [x for x in targets if x in allowed]

    assert scan() == binary() == indexed()
    for fn in (scan, binary, indexed):
        samples = repeat(fn, number=1, repeat=3)
        print(n, q, fn.__name__, round(median(samples)*1000, 3), "ms")

    tracemalloc.start()
    old = set(ids)
    new = set(ids)  # keep both alive during the handoff
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    print("two-set peak:", round(peak / 2**20, 2), "MiB")

assert not contains([], 7)
assert not contains([2, 4], 5)
assert contains([2, 4], 4)
for n in (100, 100_000):
    for q in (1, 1_000):
        compare(n, q)
```

The one-query case is deliberately a hit at the first position. Change it to a miss above the maximum and time it again. A scan has the same worst-case complexity in both runs, but the work it actually does is completely different. The two-set peak counts traced Python allocations beyond the input, not total process memory. Check worker RSS under a real refresh before setting a limit.

## Change one constraint

Now make 10,000 checks per snapshot, then 50,000. Skip the slow scan for those runs. Compare binary search with a set built once per batch, and then with one reused across batches. Write down the first point where the set wins **and** stays under the memory cap. If it never fits, say so.

Finally, remove ID 4 when switching from snapshot 7 to 8. Ask for `[4, 2, 4]` against snapshot 8. Expect `[2]`. An index keyed only by workspace can give the old answer very quickly. In a permissions system, I would bind the lookup to the required policy version and refuse to return document text if that version isn't available. The benchmark doesn't buy permission to use stale data.
