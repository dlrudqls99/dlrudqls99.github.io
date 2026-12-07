---
layout: post
title: "Trees and Graphs: The Order Things Run In"
date: 2026-12-04
categories: [cs-fundamentals]
tags: [trees, graphs, bfs, dfs, topological-sort, fde]
description: "Trees and graphs through BFS, DFS, and topological sort: choosing traversal order for search, dependencies, and scheduling."
---

I started this topic because of a question that kept coming up at work: when a workflow has ten steps and some of them depend on each other, how do you decide the order they run in? It sounds like a simple scheduling problem until you draw it out and realize step C needs step A, step D needs B and C, and step B was supposed to run after D all along. That is a graph problem, and I had not thought about graphs properly since university.

Trees and graphs are one of those topics where the textbook version feels far from real work. In school, a tree was a binary search tree and a graph was a drawing with circles and arrows. In practice, a graph is a dependency list, a workflow, a call chain, or a set of tasks that have to happen in the right order. The drawing is the same. The stakes are just higher, because a wrong order means a job runs before its input exists.

## A tree is a graph with rules

The first thing that helped me was getting the relationship straight: a tree is a special kind of graph. A graph is just nodes connected by edges. A tree is a graph with no cycles, where every node except the root has exactly one parent. That one rule — no cycles — is what makes trees easy to reason about. There is exactly one path between any two nodes, and you can always tell which direction is "down."

Most of the trees I actually meet are not binary search trees. They are file systems, org charts, JSON documents, DOM trees, and decision flows. The useful question is rarely "is this balanced." It is "how do I visit every node, and in what order." That is where traversal comes in, and it turns out the same two ideas show up everywhere.

## BFS and DFS: two ways to walk

Breadth-first search (BFS) visits level by level: all of a node's neighbors first, then their neighbors. Depth-first search (DFS) goes as deep as it can down one path before backtracking. Same graph, completely different order, and the order is the whole point.

I think of BFS as the "closest first" search. It is the natural pick when you want the shortest path in an unweighted graph, or when you want to process things in layers — like running all the independent steps of a workflow before moving to the next layer. DFS is the "follow the thread" search. It is the natural pick when you want to explore a dependency chain to its end, or when you need to detect a cycle, because a cycle shows up as a node you are already visiting on your current path.

The implementation difference is small and worth knowing: BFS uses a queue, DFS uses a stack (or recursion, which is a stack in disguise). I used to memorize that as a fact. Now I see it as a consequence: a queue makes you finish the current level before going deeper, and a stack makes you go deeper before coming back. The data structure is the strategy.

One honest note: I used to reach for DFS by default, because recursion feels natural in Python. But for shortest-path questions and level-by-level processing, that habit gives the wrong answer. Knowing which one to pick is the actual skill; writing either one is the easy part.

## Topological sort: the order that respects dependencies

Topological sort is the part of this topic that connects most directly to my work. Given a directed graph with no cycles — a DAG — it produces an order where every node comes after the things it depends on. If task B depends on task A, A always appears before B in the result. That is exactly what a workflow engine does when it decides the execution order of steps.

The algorithm I like is Kahn's algorithm, because it mirrors how a scheduler actually thinks. You start with all the nodes that have no dependencies — the ones with in-degree zero — and put them in a queue. You take one out, add it to the result, and remove its outgoing edges, which may free up new nodes with no remaining dependencies. Repeat until the queue is empty. If you run out of queue but nodes remain, there is a cycle: something depends on itself, directly or indirectly, and no valid order exists.

That last part is the interesting one for real systems. A topological sort that fails is not a bug in the sort. It is the system telling you the dependency graph is broken. In a workflow tool, that is the moment you show the user an error instead of running steps in a wrong order and failing halfway through. Detecting the cycle is the feature.

There is a detail worth remembering: a topological order is usually not unique. When two tasks are independent, either can come first. That is fine, and it is also why schedulers can run independent tasks in parallel — the graph only constrains the order where a real dependency exists, and everything else is free.

## A small experiment: sort a workflow by hand

The thing I actually tried, in about fifteen minutes. I wrote a tiny dependency graph that looks like a small workflow — extract, validate, enrich, register, notify — and ran Kahn's algorithm on it. Then I added a cycle on purpose, just to see the failure, because I wanted the error to feel familiar instead of surprising.

```python
# topo_sort.py — Kahn's algorithm on a small workflow graph.
# Edges mean "must run before": A -> B means A runs first.

from collections import deque

# task -> list of tasks that must run AFTER it
WORKFLOW = {
    "extract":   ["validate"],
    "validate":  ["enrich", "register"],
    "enrich":    ["register"],
    "register":  ["notify"],
    "notify":    [],
}


def topo_sort(graph):
    # in-degree = how many dependencies each task still waits on
    in_degree = {node: 0 for node in graph}
    for node, nexts in graph.items():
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


if __name__ == "__main__":
    print(topo_sort(WORKFLOW))
    # ['extract', 'validate', 'enrich', 'register', 'notify']

    # Now break it on purpose: make 'notify' depend back on 'extract'.
    broken = {k: list(v) for k, v in WORKFLOW.items()}
    broken["notify"] = ["extract"]
    try:
        topo_sort(broken)
    except ValueError as e:
        print(f"broken graph: {e}")
```

One thing the experiment made clear: "enrich" and "register" are not the interesting part. The interesting part is that "validate" fans out to two tasks, and the algorithm handles that without any special case — the queue just picks up both when they are ready. I also tried shuffling the starting queue order, and the result changed while staying valid. That is the non-uniqueness I mentioned: the order is a choice, not a fact, as long as the dependencies hold.

I also rewrote the same thing with DFS and a "currently visiting" set, which is the other classic way to detect cycles. It is shorter to write, but Kahn's version is easier to explain to someone, because the queue of "ready tasks" maps directly onto how a scheduler thinks. When I have to explain a design in an interview, that matters more than saving five lines.

## What I took away

Trees and graphs stopped feeling abstract once I saw them as dependency problems. BFS is closest-first, DFS is follow-the-thread, and topological sort is the order a workflow is allowed to run in. The question I want to ask before picking a traversal now is simple: do I need the shortest path, the deepest chain, or an order that respects dependencies? The answer picks the algorithm, and the algorithm is usually ten lines.

The habit I want to keep is drawing the graph before I write the code. If I cannot sketch the nodes and the arrows on paper, I do not understand the dependencies yet, and no amount of clever traversal will fix that. The drawing is the thinking; the code is just the typing.
