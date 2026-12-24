---
published: false
layout: post
title: "Hash Tables in Practice: Collisions, Load Factor, and the LRU Cache"
date: 2026-11-17
categories: [cs-fundamentals]
tags: [python, data-structures, caching]
description: "Hash tables in practice: hashing, collisions, load factor, resizing, and how the same ideas power an LRU cache."
redirect_from:
  - "/programming/fundamentals/hash-tables-in-practice/"
---

A hash table uses a key, such as a ticket ID, to jump close to where the value is stored. Different keys can land in the same place; good hashing keeps those collisions uncommon enough that lookups are usually fast.

## Practice this

**Say it in 60 seconds.** A dictionary gives expected constant-time lookup with normal hashing, not guaranteed constant time under collisions. For an LRU I pair keyed access with access ordering; every successful get updates recency and capacity eviction removes the least recently used entry.

**Try it without the notes.** Use a capacity-two cache: set A, set B, get A, set C. B must be evicted. Check capacity zero and an existing-key update; explain where TTL or thread safety would add work.

I use dicts every single day, but when I tried to explain why they are fast, my answer was just "because lookup is O(1)." That felt weak, so I went back to the basics.

Day 1 of reviewing CS basics, one topic a day. The short version: hash tables are O(1) on average, not always — only if the hash is decent and the load factor stays under control.

## One formula puts each key in its bucket

A hash table stores key–value pairs in an array of buckets. To place a key, run it through a hash function, get a number, and take that number modulo the array size. The result is the index.

```python
index = hash(key) % len(buckets)
```

If the hash function spreads keys out evenly, each bucket has only one or two entries. Lookup is then simple: hash the key, jump to the bucket, check a couple of items.

You pay a small cost — computing the hash — to skip searching through everything.

```mermaid
flowchart LR
    A[Key] --> B[Hash function<br/>one number]
    B --> C[Modulo<br/>bucket index]
    C --> D[Bucket array]
    D --> E[Entry in bucket<br/>key and value]
```

**Key.** The thing you look up, like a string or a number. It must be hashable, which is why a list cannot be a dict key.

**Hash function.** Turns the key into one number. A good one spreads different keys to different numbers, so entries do not pile up in one place.

**Modulo.** The hash number is usually huge, so we take it modulo the array size. That gives an index that always fits inside the bucket array.

**Bucket array.** The actual storage. Lookup jumps straight to one bucket instead of scanning every entry, which is where the speed comes from.

**Entry in bucket.** The key and value stored at that index. If two keys land in the same bucket, that is a collision, which is the next section.

## Collisions always happen, so the fix has to be built in

Two different keys sometimes land in the same bucket. This is not a rare edge case. With enough keys, it always happens.

There are two classic ways to handle it:

- **Chaining** — each bucket holds a small list of entries, and lookup scans that short list.
- **Open addressing** — if the bucket is taken, check the next slots until you find the key or an empty slot. Linear probing is the simplest version.

A tiny chaining implementation:

```python
class HashMap:
    def __init__(self, size=8):
        self.buckets = [[] for _ in range(size)]

    def _index(self, key):
        return hash(key) % len(self.buckets)

    def put(self, key, value):
        bucket = self.buckets[self._index(key)]
        for i, (k, _) in enumerate(bucket):
            if k == key:
                bucket[i] = (key, value)
                return
        bucket.append((key, value))

    def get(self, key, default=None):
        for k, v in self.buckets[self._index(key)]:
            if k == key:
                return v
        return default
```

The bad case is worth remembering. If the hash function is poor — or an attacker makes many keys collide on purpose — everything ends up in one bucket. The table becomes a slow linked list with O(n) lookups.

This attack is real. It is called hash flooding, and it is why Python randomizes the hash of strings for each process.

## At 0.75 load factor, resize — and the average still holds

The load factor is `entries / buckets`. As the table fills up, buckets get crowded and collisions grow.

So implementations set a limit — 0.75 is common — and when the table passes it, they make a bigger array and rehash every key into the new one.

Rehashing costs O(n), which sounds like it breaks the O(1) story. It does not, because of how rarely it happens. If the array doubles each time, the expensive resize is spread over all the inserts that came before it.

So each insert is O(1) on average. That is the honest version of the claim: average O(1), if the hash is decent and the load factor stays under control.

## Python dicts guarantee order, and lists cannot be keys

Three things I checked about the dict I use every day:

- `dict` uses open addressing, and since Python 3.7 it also remembers insertion order — that is a language guarantee, not luck.
- Keys must be hashable. That is why lists can't be dict keys but tuples can.
- String hashes are randomized per process, so never depend on a specific hash value.

## I already use hash tables in three places at work

Deduplication: when I index documents for a RAG pipeline, I keep a set of content hashes and drop duplicates before embedding them. Caching: an LLM response cache keys answers by a hash of the normalized prompt — the table gives fast lookup, the eviction policy is separate (see the LRU exercise below). Counting and grouping: `Counter` and `defaultdict` are just dicts with a small policy on top.

## An LRU cache is O(1) access plus O(1) eviction

This is the classic exercise, and it is also a pattern I really use: a cache with fixed size that removes the least recently used entry first.

`OrderedDict` can move an entry to the end and pop from the front, both in O(1). So `get` and `put` stay O(1):

```python
from collections import OrderedDict

class LRUCache:
    def __init__(self, capacity: int):
        self.capacity = capacity
        self.cache = OrderedDict()

    def get(self, key):
        if key not in self.cache:
            return -1
        self.cache.move_to_end(key)  # mark as recently used
        return self.cache[key]

    def put(self, key, value):
        if key in self.cache:
            self.cache.move_to_end(key)
        self.cache[key] = value
        if len(self.cache) > self.capacity:
            self.cache.popitem(last=False)  # evict least recently used
```

The hash table gives O(1) access, and the ordering gives O(1) eviction. Most real caches are this pair, plus extras — a TTL, a lock for threads, and so on.

## Four questions are the test for Day 1

What happens when collisions pile up, and how does the complexity change? Why "average O(1)" instead of just O(1)? What triggers a resize, and why doesn't rehashing ruin the average? How can an attacker hurt a hash table, and what do languages do about it?

If I can answer these without waving my hands, Day 1 did its job.

## Worked case: deduplicate incoming events without losing work

A webhook provider may deliver an event more than once, and delivery order is not promised. Process each event by a source-scoped key such as `(provider, tenant, event_id)`. A Python set is a useful implementation sketch, not durable deduplication: it disappears on restart and isn't shared by other workers.

**First design.** Insert that key under a unique constraint with the related state change in one database transaction. If a side effect lives in another service, persist an outbox record with the same stable operation key and use that service's idempotency or reconciliation mechanism. Don't mark the event done before the state is durable; a crash between steps would otherwise lose work.

**Check with a fixture.** Run A, B, A. You should record two state changes. Simulate a crash just before commit and deliver A again: the retry should still process A. Now send a valid older revision under a *different* event ID. It is not a duplicate, but it shouldn't roll back newer state. Event identity and entity ordering need different rules.

**Senior follow-up.** Explain what happens if deduplication records expire in seven days but the upstream can replay thirty days of history. State which work is safe to replay, what the retention decision costs, and when you need an idempotent write rather than a longer cache.

## What I took away

Say "average O(1)," not just "O(1)."
Keep the hash decent and the load factor under control.
If I cannot explain it without waving my hands, I do not know it yet.
