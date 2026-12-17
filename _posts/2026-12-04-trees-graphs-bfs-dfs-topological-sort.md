---
layout: post
title: "Trees and Graphs: The Order Things Run In"
date: 2026-12-04
categories: [cs-fundamentals]
tags: [trees, graphs, bfs, dfs, topological-sort, fde]
description: "Deciding the order workflow steps run in: BFS, DFS, and topological sort as dependency problems."
---

A question kept coming up at work: when a workflow has ten steps and some depend on each other, how do you decide the order they run in? It sounds simple until you draw it out. Step C needs A, step D needs B and C, and B was supposed to run after D all along.

That is a graph problem, and I had not thought about graphs properly since university.

## The problem

In school, a graph was circles and arrows. In practice, it is a dependency list, a workflow, a call chain. The drawing is the same. The stakes are higher, because a wrong order means a job runs before its input exists.

So: given tasks and their dependencies, what order is allowed — and how do I notice when no valid order exists?

## How I would solve it

First, the relationship. A graph is nodes connected by edges. A tree is a graph with no cycles, every node except the root having exactly one parent. That rule makes trees easy: exactly one path between any two nodes. Most trees I meet are file systems, org charts, JSON, DOM trees. The useful question is rarely "is this balanced." It is "how do I visit every node, and in what order."

There are two basic ways to walk. Breadth-first search (BFS) goes level by level: all neighbors first, then their neighbors. It is the "closest first" search, the natural pick for the shortest path in an unweighted graph or for processing things in layers. Depth-first search (DFS) goes as deep as it can down one path before backtracking. It is the "follow the thread" search, good for exploring a dependency chain to its end or detecting a cycle.

The implementation difference is small: BFS uses a queue, DFS uses a stack (or recursion, a stack in disguise). A queue makes you finish the current level before going deeper; a stack makes you go deeper before coming back. The data structure is the strategy. Honestly, I used to reach for DFS by default because recursion feels natural in Python. For shortest-path questions, that habit gives the wrong answer.

For the workflow order itself, the tool is topological sort. Given a directed graph with no cycles, it produces an order where every task comes after the things it depends on. That is exactly what a workflow engine does.

The algorithm I like is Kahn's, because it mirrors how a scheduler thinks. Start with tasks that have no dependencies — in-degree zero — in a queue. Take one out, add it to the result, remove its outgoing edges. That may free up new tasks. Repeat until the queue is empty. If it runs out but tasks remain, there is a cycle: something depends on itself, and no valid order exists.

That failure is the interesting part. It is not a bug in the sort — it is the system telling you the dependency graph is broken. In a workflow tool, that is when you show the user an error instead of running steps in a wrong order. Detecting the cycle is the feature.

One more detail: the order is usually not unique. Independent tasks can come in either order, which is why schedulers can run them in parallel.

Here is the small workflow I tried: extract, validate, enrich, register, notify.

```mermaid
flowchart LR
    A[extract] --> B[validate]
    B --> C[enrich]
    B --> D[register]
    C --> D
    D --> E[notify]
```

**Extract.** The only task with no dependencies, so its in-degree is zero. Kahn's algorithm starts here, because nothing has to run before it.

**Validate.** Depends on extract, and fans out to two tasks. A node can free up several tasks at once, and the algorithm handles that with no special case.

**Enrich.** Depends on validate only. It must finish before register, but it does not care about anything else in the graph.

**Register.** The joining point. It waits for both validate and enrich, so its in-degree only reaches zero after both edges are removed.

**Notify.** The last task, with no outgoing edges. When the queue empties and every task is in the result, the order is valid. If tasks remain but the queue is empty, there is a cycle.

```python
from collections import deque

# task -> tasks that must run AFTER it
WORKFLOW = {
    "extract":  ["validate"],
    "validate": ["enrich", "register"],
    "enrich":   ["register"],
    "register": ["notify"],
    "notify":   [],
}

def topo_sort(graph):
    in_degree = {node: 0 for node in graph}
    for nexts in graph.values():
        for nxt in nexts:
            in_degree[nxt] += 1

    queue = deque([n for n, d in in_degree.items() if d == 0])
    order = []
    while queue:
        node = queue.popleft()
        order.append(node)
        for nxt in graph[node]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if len(order) != len(graph):
        raise ValueError("cycle detected — no valid order exists")
    return order

print(topo_sort(WORKFLOW))
# ['extract', 'validate', 'enrich', 'register', 'notify']
```

"Validate" fans out to two tasks, and the algorithm handles it with no special case. I also added a cycle on purpose — "notify" pointing back to "extract" — just to see the error feel familiar instead of surprising.

## What I took away

BFS is closest-first, DFS is follow-the-thread, topological sort is the order a workflow is allowed to run in. The habit I want to keep is drawing the graph before writing code. If I cannot sketch the nodes and arrows on paper, I do not understand the dependencies yet. The drawing is the thinking; the code is just the typing.
