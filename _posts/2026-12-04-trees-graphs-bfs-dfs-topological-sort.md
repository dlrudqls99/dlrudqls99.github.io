---
published: false
layout: post
title: "Trees and Graphs: The Order Things Run In"
date: 2026-12-04
categories: [cs-fundamentals]
tags: [trees, graphs, bfs, dfs, topological-sort, fde]
description: "Deciding the order workflow steps run in: BFS, DFS, and topological sort as dependency problems."
---

A question kept coming up at work: when a workflow has ten steps and some depend on each other, how do you decide the order they run in? It sounds simple until you draw it out. Step C needs A, step D needs B and C, and B was supposed to run after D all along.

Picture each task as a box and each dependency as an arrow. A topological order is any list of those boxes with every prerequisite appearing before the task that needs it.

That is a graph problem, and I had not thought about graphs properly since university.

## Two branches, one write

Here is a smaller example I can run on paper. An importer extracts a product ID and price from a supplier file. One check validates the price and currency. Another looks up the ID in a local catalog. Both must succeed before the importer registers the price. The last step notifies the buyer.

```mermaid
flowchart LR
    A[extract] --> B[validate]
    A --> C[enrich]
    B --> D[register]
    C --> D
    D --> E[notify]
```

An arrow means **the work on the left must finish successfully before the work on the right can start**. That word "successfully" is a choice. A cleanup task might have to run even when its predecessor fails.

Suppose the five steps take 100, 300, 600, 80 and 20 ms respectively. With one worker that is 1,100 ms. With two workers and no overhead, it is 100 + max(300, 600) + 80 + 20 = **800 ms**. Cutting validation to 50 ms would save nothing on that second plan. The catalog lookup is on the critical path.

I would draw a different graph if enrichment sent unvalidated input to an external service. If policy says the value cannot leave the system before validation, add an edge from validate to enrich. The extra 300 ms is part of meeting the requirement.

## Why a walk gives the wrong answer

An undirected tree is connected and has no cycles. Root it, and each node except the root has one parent. In this workflow, register has two parents. Drawing the workflow as a folder tree would either lose a prerequisite or make one write look like two.

I use **BFS** when I want the fewest hops between two nodes. A queue visits the closest nodes first in an unweighted graph. Add a direct edge from extract to register, and BFS finds register one hop away. That shortcut does nothing to remove the two checks. Reachability and readiness answer different questions.

I use **DFS** to follow a dependency chain. A stack, explicit or recursive, keeps track of the current path. In a directed graph, an edge back to a node on that path proves a cycle. An edge to a node visited on an earlier, finished path does not. Otherwise the two paths to register would look like a bug.

For execution I like **Kahn's algorithm**. Count the incoming edges at each node. Start with the zeroes. As a prerequisite completes, decrement each dependent's count once and release it when the count reaches zero. With an adjacency list, making a complete topological plan takes O(V + E) time: one pass over the vertices and a constant number of visits per edge. If the queue empties with unprocessed nodes, the graph contains a cycle. In a live scheduler an empty ready queue can also mean work is still running.

## Run the slower branch first

Python's [TopologicalSorter](https://docs.python.org/3/library/graphlib.html) takes the reverse representation of the arrows above: a task points to its **prerequisites**. I use `prepare()` before dispatch so a cycle in a later step cannot leave the first half of an import written. The explicit name check matters too. The library treats an undeclared predecessor as a new node with no dependencies.

```python
from graphlib import TopologicalSorter, CycleError

deps = {
    "extract": set(),
    "validate": {"extract"},
    "enrich": {"extract"},
    "register": {"validate", "enrich"},
    "notify": {"register"},
}

def plan(graph):
    missing = set().union(*graph.values()) - graph.keys()
    if missing:
        raise ValueError(f"unknown tasks: {sorted(missing)}")
    steps = TopologicalSorter(graph)
    steps.prepare()
    return steps

steps = plan(deps)
assert steps.get_ready() == ("extract",)
steps.done("extract")
assert set(steps.get_ready()) == {"validate", "enrich"}

# Simulate a slow validator. The catalog responds first this time.
steps.done("enrich")
assert steps.get_ready() == ()
assert steps.is_active()
steps.done("validate")
assert steps.get_ready() == ("register",)
steps.done("register")
assert steps.get_ready() == ("notify",)
steps.done("notify")
assert not steps.is_active()
```

These calls simulate successful completions. The sorter doesn't run a worker or know if a price is valid. If validation rejects the row, I would stop that import and report the bad field, not call `done("validate")` in a `finally` block. That would release the write.

## Which tasks are actually in the cycle?

Suppose someone asks for the new registration number in the catalog lookup. Make that change and run this after the first block:

```python
try:
    plan(dict(deps, enrich={"extract", "register"}))
except CycleError as error:
    path = error.args[1]
    assert path[0] == path[-1]
    assert set(path) == {"register", "enrich"}
    print(" -> ".join(path))
else:
    raise AssertionError("cyclic plan accepted")

try:
    plan(dict(deps, notify={"regitser"}))
except ValueError as error:
    assert "regitser" in str(error)
else:
    raise AssertionError("typo accepted")
```

Notify is blocked, but it isn't part of the loop. Removing it won't help. I would ask whether enrichment needs the **existing product ID** or the **new registration number**. If it's the latter, split the lookup from the later update that needs the number. The code cannot decide which dependency was intended.

**Try one more failure.** Send the same enrichment completion twice before validation finishes. The second `steps.done("enrich")` should raise `ValueError`, and register must still be unavailable. A naive counter that decrements twice would release the write. For a worker receiving duplicate callbacks, persist a unique completion per (run, task) and release dependents only on the first successful transition. That protects scheduling. A retry after the price was written but before the worker acknowledged it still needs a stable idempotency key at the write itself.
