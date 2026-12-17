---
layout: post
title: "Big-O Is a Tradeoff, Not a Grade"
date: 2026-12-01
categories: [cs-fundamentals]
tags: [big-o, complexity, sorting, binary-search, fde]
description: "Big-O as a tradeoff, not a grade: input size, lookup count, and what is scarce — time or memory."
---

I used to treat Big-O like a quiz question. Someone asks "what is the complexity of this?", you say O(n log n), and you move on. That worked in school. It does not work on a real system, because nobody cares about the letter. They care about what breaks first when the input grows, and what you are willing to pay to stop it breaking.

I caught myself doing the textbook thing in a design discussion: suggesting a hash map for a lookup that ran a few hundred times a day, on a list that was already sorted. It was not wrong, exactly. It was just not a decision.

## The problem

I had not asked how big the data was, how often we searched, or whether the memory mattered. I had picked the fastest-looking option without thinking about what it cost.

Big-O is not a grade. It is a way of talking about tradeoffs. So how do I use it that way?

## How I would solve it

First, remember what Big-O actually says. Nothing about how fast something is right now — only how the cost grows as the input grows. An O(n) scan with a tiny constant can beat an O(log n) lookup for a long time if n stays small. A linear search over twenty items, written plainly, can run faster than a clever indexed structure that has to be built and kept in memory.

So the question is never "which one is faster" in the abstract. It is "how big does n get here, and how often do we do this?" If n is in the hundreds and the code runs once a day, the simplest thing that works is usually right. If n is in the millions and the code runs on every request, the growth rate is the whole conversation.

Sorting and binary search are the classic pair. Sorting costs O(n log n), binary search costs O(log n) per lookup. The trick is you pay the sorting cost once, then every search is cheap. Whether that trade is worth it depends on one number: how many searches you do. Sort a million items and search once, and you wasted your time. Sort once and search a thousand times, and the sorting cost disappears into the noise.

I think of it as rent versus buying. A linear scan is rent: cheap to start, expensive every time. Sorting is buying: a big cost up front, then almost free. The right choice depends on how long you are staying.

The other tradeoff is time against memory. A hash table gives O(1) lookups but holds the whole structure in memory. A sorted array needs no extra memory, but every lookup costs O(log n) and inserting means shifting things around. Neither is better. It depends on what you are short of. The question I ask now: what is scarce here, time or memory? If I cannot answer that, I do not understand the problem yet.

Here is the decision as I now draw it:

```mermaid
flowchart TD
    A[How big does n get] --> B[How often do we search]
    B --> C{Few searches}
    C -->|yes| D[Linear scan<br/>pay per search]
    C -->|no| E[Sort once<br/>cheap binary search]
    B --> F{What is scarce}
    F -->|memory| G[Sorted array<br/>no extra structure]
    F -->|time| H[Hash table<br/>extra memory for speed]
```

**How big does n get.** The first question, before any complexity letter. If n stays in the hundreds, most choices are fine and readable code wins.

**How often do we search.** The second question. A cost paid once only makes sense if it is shared by many searches later.

**Linear scan.** Rent. No setup cost, but every search pays full price. Right when searches are rare.

**Sort once.** Buying. Sorting costs O(n log n) up front, then each binary search is O(log n). Right when searches are frequent enough to pay the sort back.

**What is scarce.** The other axis of the tradeoff. Something is always limited, and naming it decides the structure.

**Sorted array.** The memory-saving side. No extra structure to hold, but lookups cost O(log n) and inserts shift elements around.

**Hash table.** The time-saving side. O(1) lookups, paid for by holding the whole structure in memory.

Instead of guessing, I measured it. A hundred thousand items, a thousand lookups, both approaches timed with `timeit`.

```python
import bisect
import random
import timeit

N = 100_000        # size of the data
LOOKUPS = 1_000    # how many searches we do

data = random.sample(range(N * 10), N)
targets = random.sample(range(N * 10), LOOKUPS)

def linear_search():
    for t in targets:
        t in data  # O(n) per lookup

def sorted_search():
    ordered = sorted(data)  # O(n log n), paid once
    for t in targets:
        i = bisect.bisect_left(ordered, t)
        if i < len(ordered) and ordered[i] == t:
            pass  # O(log n) per lookup

print(f"linear scan:   {timeit.timeit(linear_search, number=3):.3f}s")
print(f"sort + bisect: {timeit.timeit(sorted_search, number=3):.3f}s")
```

At a thousand lookups, sort plus bisect wins by a lot. Drop to ten lookups and the linear scan wins, because the sort was never paid back. That crossover point is the real lesson. It moves with n, with the number of lookups, and with the machine. You cannot get it from a table — you measure it, once, on numbers that look like yours. With a few hundred items, the difference was noise: pick whichever code is easier to read.

## What I took away

Before answering a complexity question, I want three answers: how big does n actually get, how often do we do this, and what is scarce — time or memory? And when I catch myself saying "this is O(n log n)" as if that settled anything, I finish the sentence: "which is fine until..." or "which costs us...". The second half is where the actual thinking lives.
