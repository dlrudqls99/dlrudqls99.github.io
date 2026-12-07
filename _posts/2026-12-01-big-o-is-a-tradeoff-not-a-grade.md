---
layout: post
title: "Big-O Is a Tradeoff, Not a Grade"
date: 2026-12-01
categories: [cs-fundamentals]
tags: [big-o, complexity, sorting, binary-search, fde]
description: "Big-O as a tradeoff, not a grade: time, space, constants, and input size in practical algorithm choices."
---

I used to treat Big-O like a quiz question. Someone asks "what is the complexity of this?", you say O(n log n), and you move on. That worked in school. It does not work in an interview, and it definitely does not work on a real system, because nobody actually cares about the letter. They care about what breaks first when the input grows, and what you are willing to pay to stop it breaking.

I started this topic again because I caught myself doing the textbook thing in a design discussion: I suggested a hash map for a lookup that ran maybe a few hundred times a day, on a list that was already sorted. It was not wrong, exactly. It was just not a decision. I had not asked how big the data was, how often we searched, or whether the extra memory mattered. I had picked the fastest-looking option without thinking about what it cost.

That is what this post is about. Big-O is not a grade you get for your algorithm. It is a way of talking about tradeoffs.

## Growth, not speed

The first thing I had to relearn is that Big-O says nothing about how fast something is right now. It says how the cost grows as the input grows. An O(n) scan with a tiny constant can beat an O(log n) lookup for a long time if n stays small. I have seen this in real code more than once: a linear search over a list of twenty items, written plainly, running faster than a clever indexed structure that has to be built, maintained, and kept in memory.

The question is never "which one is faster" in the abstract. It is "how big does n get here, and how often do we do this?" If n is in the hundreds and the code runs once a day, the simplest thing that works is usually the right answer. If n is in the millions and the code runs on every request, then the growth rate is the whole conversation.

I find it helps to say the tradeoff out loud, in a sentence: "This is O(n) per request, which is fine at our current volume, but it becomes the bottleneck if the request count grows tenfold." That one sentence is worth more than naming the complexity class, because it shows you are thinking about the system, not reciting a table.

## Sort once, search many times

Sorting and binary search are the classic pair for this. Sorting costs O(n log n), which sounds expensive. Binary search costs O(log n) per lookup, which sounds cheap. The trick is that you pay the sorting cost once, and then every search is cheap.

Whether that trade is worth it depends on one number: how many searches you do. Sort a list of a million items and search it once, and you wasted your time — a linear scan would have been cheaper. Sort it once and search it a thousand times, and the sorting cost disappears into the noise.

I like to think of it as rent versus buying. A linear scan is rent: cheap to start, expensive every time you use it. Sorting is buying: a big cost up front, then almost free afterwards. The right choice depends on how long you are staying, which in code means how many lookups you will do.

Python makes this concrete, because the tools are already there. `sorted()` and the `bisect` module do the heavy lifting, and the decision is about when to call them, not how to implement them. That is the part I want to get better at — not writing a binary search from memory, but knowing when the sorted list is even worth building.

## Time versus space, the tradeoff that never goes away

The other tradeoff that keeps showing up is time against memory. A hash table gives you O(1) lookups, but it holds the whole structure in memory and pays for hashing. A sorted array with binary search needs no extra memory at all, but every lookup costs O(log n), and inserting a new item means shifting things around.

Neither is better. It depends on what you are short of. In a service with plenty of memory and a tight latency budget, the hash table is the obvious pick. In a pipeline that processes a large file once and throws it away, the sorted array — or even a plain scan — can be the saner choice, because memory is the thing you are actually paying for.

I have started asking myself one question before picking a structure: what is scarce here, time or memory? If I cannot answer that, I do not really understand the problem yet, and no complexity class will save me.

## A small experiment: measure it instead of guessing

The thing I actually tried, in about fifteen minutes. I stopped guessing which approach was faster and measured it with `timeit`, on sizes that look like real data rather than textbook examples. That is the whole exercise: pick a size, run both approaches, and see where the crossover point is.

```python
# complexity_tradeoff.py — when does sort + binary search beat a linear scan?
# Run it, change N and LOOKUPS, and watch the crossover move.

import bisect
import random
import timeit

N = 100_000        # size of the data
LOOKUPS = 1_000    # how many searches we do


def build_data(n):
    data = random.sample(range(n * 10), n)
    return data


def linear_search(data, targets):
    for t in targets:
        t in data  # O(n) per lookup


def sorted_search(data, targets):
    ordered = sorted(data)  # O(n log n), paid once
    for t in targets:
        i = bisect.bisect_left(ordered, t)
        if i < len(ordered) and ordered[i] == t:
            pass  # O(log n) per lookup


if __name__ == "__main__":
    data = build_data(N)
    targets = random.sample(range(N * 10), LOOKUPS)

    t_linear = timeit.timeit(lambda: linear_search(data, targets), number=3)
    t_sorted = timeit.timeit(lambda: sorted_search(data, targets), number=3)

    print(f"n={N:,}, lookups={LOOKUPS:,}")
    print(f"linear scan:      {t_linear:.3f}s")
    print(f"sort + bisect:    {t_sorted:.3f}s")
    print(f"sort cost alone:  "
          f"{timeit.timeit(lambda: sorted(data), number=3):.3f}s")
```

On my machine, with a hundred thousand items and a thousand lookups, sort plus bisect wins by a lot. Drop the lookups to ten and the linear scan wins, because the sort was never paid back. That crossover — the point where the upfront cost starts paying for itself — is the real lesson. It moves with n, with the number of lookups, and with the machine. You cannot get it from a table. You get it from measuring, once, on numbers that look like yours.

I also tried the same thing with a small n, a few hundred items. The difference was noise. That is a useful result too: at that size, pick whichever code is easier to read, because the complexity class does not matter yet.

## What I took away

Big-O is a language for tradeoffs, not a score. The three questions I want to ask before I answer a complexity question now: how big does n actually get, how often do we do this, and what is scarce here — time or memory? If I can answer those, the complexity class follows naturally, and the answer sounds like engineering instead of a recitation.

The habit I want to keep is small: when I catch myself saying "this is O(n log n)" as if that settled anything, I stop and finish the sentence with "which is fine until..." or "which costs us...". The second half of that sentence is where the actual thinking lives.
