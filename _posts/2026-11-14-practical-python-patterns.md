---
published: false
layout: post
title: "Practical Python Patterns I Keep Reusing"
date: 2026-11-14
categories: [programming]
tags: [python, algorithms]
description: "Practical Python patterns I keep reusing: small, readable techniques for data handling, control flow, and everyday scripting."
redirect_from:
  - "/programming/python/practical-python-patterns/"
---

If you need the five highest-scoring items from a stream, a min-heap can keep just those five. The smallest score in the heap is the threshold the next item has to beat. You do not need to keep or sort the entire stream.

## Practice this

**Say it in 60 seconds.** If I only need the best k candidates from a stream, I keep a min-heap of size k instead of sorting everything. That buys O(k) extra memory and O(n log k) work, but a full sort is simpler when I need the whole ranking or k is close to n.

**Try it without the notes.** Implement a top-k stream with n unknown. Test duplicate scores, k = 0, and fewer than k candidates; tie-breaking should be deterministic and the heap never hold more than k.

When I practice problem solving, I keep coming back to the same handful of patterns. They show up in my real work too — rate limiters, stream parsers, schedulers.

The short version: each pattern is a trade. Once I see which trade the problem is asking for, the code is usually short. I wrote them down in one place, each with the smallest example that shows the idea.

## 1. A heap beats a full sort when only the top k matter

**When:** "the k most frequent / largest / most recent" anything.

Counting is a `Counter`. Picking the top k is `heapq.nlargest`, which is O(n log k) instead of sorting the whole thing.

```python
from collections import Counter
import heapq

def top_k_frequent(items, k):
    counts = Counter(items)
    return heapq.nlargest(k, counts.items(), key=lambda x: x[1])
```

## 2. A sliding window scans once, because it only moves forward

**When:** a condition over a continuous range — longest substring without repeats, max sum of a fixed-size window, "at most N events in any 60 seconds."

```python
def longest_unique(s: str) -> int:
    seen = {}
    left = best = 0
    for right, ch in enumerate(s):
        if ch in seen and seen[ch] >= left:
            left = seen[ch] + 1
        seen[ch] = right
        best = max(best, right - left + 1)
    return best
```

The window only moves forward, so the whole scan is O(n). Change the characters to timestamps and this same shape becomes a sliding-window rate limiter.

## 3. Mark nodes as seen when they enter the queue, not when they leave

**When:** shortest path in an unweighted graph or grid, or anything level by level.

```python
from collections import deque

def bfs(start, graph):
    q = deque([start])
    seen = {start}
    order = []
    while q:
        node = q.popleft()
        order.append(node)
        for nxt in graph[node]:
            if nxt not in seen:
                seen.add(nxt)
                q.append(nxt)
    return order
```

I got this wrong before: mark on the way out, and the same node gets added again and again. The work blows up.

## 4. A token bucket allows bursts without falling over

**When:** any "allow N operations per second" rule — API quotas, job dispatch, retry pacing. This one is worth knowing as real code, not just as an interview answer.

```python
import time

class TokenBucket:
    def __init__(self, rate_per_sec: float, capacity: float):
        self.rate = rate_per_sec
        self.capacity = capacity
        self.tokens = capacity
        self.updated = time.monotonic()

    def allow(self) -> bool:
        now = time.monotonic()
        self.tokens = min(
            self.capacity,
            self.tokens + (now - self.updated) * self.rate,
        )
        self.updated = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        return False
```

Tokens refill over time, and each request spends one. It handles short bursts up to the bucket size.

## Worked exercise: replay a messy import

You have a 15-minute slice to implement, not a whole framework. Input is a sequence of records with stable IDs, integer revisions, and an optional deletion flag. Treat an equal revision as a repeat; if equal revisions can contain different content in your source, flag that conflict rather than silently picking a winner. Keep a tombstone so a late update cannot resurrect a removed record.

| Input sequence | Result |
| --- | --- |
| A revision 2, A revision 1, A revision 2 again | One live A at revision 2. |
| A revision 3 deleted, A revision 2 | No live A; revision 3 still exists as a tombstone. |
| B revision 1 with one required field missing | Report the invalid record by ID without logging its payload. Specify whether the page retries or a durable quarantine lets it advance. |

In Python, start with a pure reducer over a dictionary and unit-test these examples. Don't make the reducer call an API. Then say exactly where durable storage and checkpoint advancement go. **Senior follow-up:** If two workers can advance the same cursor, a pure reducer is insufficient. Compare one serialized writer per source with a compare-and-swap checkpoint and describe what the losing worker must do.

## 5. Temperature, top-k, and top-p are just ways of cutting a tail

**When:** understanding how an LLM picks its next token. Given logits, the whole thing is a small piece of NumPy:

```python
import numpy as np

def sample(logits, temperature=1.0, top_k=0, top_p=1.0, rng=None):
    if temperature < 0 or not 0 < top_p <= 1 or not 0 <= top_k <= len(logits):
        raise ValueError("invalid sampling parameters")
    if temperature == 0:
        return int(np.argmax(logits))
    rng = rng if rng is not None else np.random.default_rng()
    probs = np.exp((logits - logits.max()) / temperature)
    probs /= probs.sum()

    if 0 < top_k < len(probs):                  # keep only the k best
        idx = np.argpartition(-probs, top_k - 1)[:top_k]
        mask = np.zeros_like(probs); mask[idx] = 1
        probs = probs * mask; probs /= probs.sum()

    if top_p < 1.0:                             # keep the smallest set
        order = np.argsort(-probs)             # whose mass reaches top_p
        cum = np.cumsum(probs[order])
        keep = order[cum - probs[order] < top_p]
        mask = np.zeros_like(probs); mask[keep] = 1
        probs = probs * mask; probs /= probs.sum()

    return int(rng.choice(len(probs), p=probs))
```

Greedy decoding is just the special case where you always take the argmax.

Writing this once taught me more than any diagram did. The knobs made sense when I saw they cut the tail of a probability distribution.

## 6. Backoff with randomness spreads retries out

**When:** calling anything over a network. If every client retries at the same fixed interval, they all hit the server at the same time and make the problem worse.

```python
import random, time

def call_with_retry(fn, attempts=4, base=0.5):
    for i in range(attempts):
        try:
            return fn()
        except TransientError:
            if i == attempts - 1:
                raise
            time.sleep(base * (2 ** i) + random.uniform(0, 0.1))
```

## What I took away

Every pattern here is a trade: a heap for a full sort, remembering positions for a single pass, perfect fairness for simplicity. I name the trade first; the code is usually short.
