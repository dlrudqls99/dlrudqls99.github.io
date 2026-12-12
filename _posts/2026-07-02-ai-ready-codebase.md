---
layout: post
title: "AI-Ready Codebase Design and Token Cost Optimization"
date: 2026-07-02
categories: [ai-agents]
tags: [ai-agents, token-optimization, codebase-design]
description: "Designing a codebase that AI agents can work in efficiently, with structure and context choices that reduce token cost and mistakes."
redirect_from:
  - "/ai/engineering/cost-optimization/ai-ready-codebase/"
---

I used to think an AI coding agent reads some code, writes some code, and is done. This lecture broke that model.

Most of the cost, and most of the failures, happen before any code is written. The agent is just trying to find its way around.

## Exploration is most of the bill

In one payment task, an agent missed 5 out of 40 related files. It modified duplicate payment code instead, then broke the tests. In cases like that, 80% of token usage can go to exploration. Only 20% goes to the actual change.

A human developer may need about a week to learn a codebase. An agent has the same problem, except it starts from zero every session. If it cannot find the right place, it reads code it does not need and builds things that already exist.

So the work splits in two: check the codebase is healthy, then build it a map.

Health first. Test coverage, dead code removal, consistent conventions, no code smells. A map of an unhealthy codebase just describes the mess more precisely. The old quality rules do new jobs now: tests let the agent verify its own work, conventions let it reuse patterns, dead code removal stops wrong routes.

Then cartography: a map made for agents. Entry points, dependency graphs, a domain glossary, safe-to-change areas, and verification routines. The point is coordinates. The agent should recognise the correct entry point at once, instead of searching for it. In the demo, the generated map included `CLAUDE.md` and architecture docs showing the entry paths, plus an ROI action plan: split and refine `CLAUDE.md`, automate PR verification, add visualisation, use ADRs. One-time checks fade, so diagnosis should be automated too.

## Tokens turn into money fast

The numbers from the lecture: 500,000 input tokens cost about 5 USD, with 100,000 output tokens included. Over 20 days that is about 100 USD for one person a month. A team of 20 is about 1,000 USD a month, about 12,000 USD a year.

Individuals use AI carefully because they pay the bill. At company level, people often use it as if it were unlimited. That is why this needs team-level control, not personal willpower.

One detail I did not expect: a token is not a word. English runs at about 0.75 words per token. Korean runs at about 1.5 to 2 characters per token, roughly twice as costly. Korean can be used, but English wins when cost is the priority.

## Cache is where repeat cost dies

When the same prefix is sent again and again, the server caches the computation. A cache read costs roughly one-tenth of a cache write. The cache TTL is about 5 minutes, so long continuous sessions benefit most.

Reconnecting, changing the prefix, or switching models mid-session — Opus to Sonnet, say — can remove the cache benefit entirely. The lecture had a real case where Claude Code asked whether cache loss was acceptable and recommended compacting instead.

So the writing rule is simple. Fixed information, like `CLAUDE.md`, goes in the cacheable area. Variable information, like the current time, goes later. The rest of the saving techniques are the same idea in different clothes: read large files once, delegate heavy exploration to sub-agents, compact long sessions, do not change the prefix or model mid-session, and reuse results instead of calling the same engine twice. One warning: cutting cost too aggressively can also cut performance.

## Measure it at team level

The lecture parses Claude Code session logs into a dashboard: cost, cache hit rate, tool call frequency, per session and per project. The standards that stuck with me: cache utilisation of 0.85 or higher is top score, and tool calls per 1K output tokens should be 2 to 10 — 20 or more means excessive exploration.

In a test project there were 31 active sessions and 347 USD in total cost, about 11 USD per session. Cache hit rate was 89%, average tool calls 13, score around 90. Acceptable, but it could decline as work grows.

A dashboard explains the past. A cost gate acts now: warn or stop a session that passes a threshold, label a PR whose cumulative cost is too high. Together they combine real-time control with post-work improvement.

## What I took away

I fix exploration before I blame the model. I keep the prefix and the model stable inside a session. And I watch cost at team level, because one careful person does not fix a team's bill.
