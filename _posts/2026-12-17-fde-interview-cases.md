---
published: false
layout: post
title: "FDE Interview Cases"
date: 2026-12-17
categories: [fde]
tags: [fde, system-design, rag, reliability, interview]
description: "Three system-design rehearsal cases with mid-level and senior prompts and worked approaches."
permalink: /fde/interview-cases/
redirect_from:
  - /study/cases/
---

Three fictional cases for practicing FDE system design. Start with the brief, sketch the system and trace one failure before revealing the worked approach. Allow 15 minutes for each mid-level prompt and another 15 for the senior extension.

## Index a legacy JSON knowledge base
{: #legacy-rag}

A service team needs answers from a JSON export. Users see different documents based on their groups, and published corrections should appear in search within an hour.

- **Mid-level:** Draw the offline indexing and online answer paths. Specify IDs, the search API contract, and what the system does when it finds no credible source.
- **Senior extension:** An ACL revocation races with an index refresh, and an embedding backfill runs during peak traffic. Defend your authority for access checks, cutover criteria, and rollback.
- **Artifact to produce:** A two-lane diagram, sample search response, and a test matrix for update, deletion, and denied access.

<details markdown="1">
<summary>Reveal one worked approach</summary>

- **Data boundary:** Keep immutable source snapshots, validate schema, and record rejected rows. Upsert by stable source ID and version; explicitly tombstone deletions and remove obsolete chunks on update.
- **Serving path:** Apply access filtering during retrieval, then reauthorize candidates against the current ACL before passing text to reranking, answer generation, or citations. Abstain when no authorized source supports an answer.
- **Migration and proof:** Build a versioned index beside the live one and compare evidence recall, authorization, freshness, and latency on a labeled query set. Switch the alias only after the agreed checks pass; keep the old index available for rollback while enforcing current ACLs in both paths.

</details>

[Related concept note]({% post_url 2026-12-17-rag-pipeline-over-legacy-json %})

## Draft a request without double-submitting it
{: #reviewed-agent}

Support staff want an agent to draft claims from messages. The order API is read-only and a human must approve every submission. Messages can arrive more than once.

- **Mid-level:** Define the input fields, order lookup result, and draft states. Explain what happens when an order lookup times out with some valid fields already known.
- **Senior extension:** A delayed webhook retry arrives after an operator edit; then submission times out without revealing whether it committed. Defend your concurrency and reconciliation strategy.
- **Artifact to produce:** A state-transition sketch, a draft transition function, and tests for duplicate events, stale edits, and ambiguous submission.

<details markdown="1">
<summary>Reveal one worked approach</summary>

- **Data boundary:** Preserve known valid fields even when a lookup fails. Treat transient lookup failure as separate from missing or invalid user input. Validate required fields in application code before human review.
- **Race handling:** Deduplicate by durable external event ID, merge updates against the expected draft version, and reject stale writes instead of silently overwriting approved fields. Bind approvals to a specific draft version.
- **Retry and proof:** Persist the approved submission intent and a stable idempotency key. Retry only when the downstream contract makes duplicates safe. If there is no such guarantee after an ambiguous timeout, reconcile by lookup or route to manual review instead of resubmitting.

</details>

[Related concept note]({% post_url 2026-11-28-start-with-the-customer-solution-design-from-a-brief %})

## Keep an LLM feature useful during an upstream slowdown
{: #upstream-slowdown}

Latency rose after a traffic increase. Retries are consuming request slots, and some calls already stream partial output before failing.

- **Mid-level:** Sketch a request deadline and decide which failures can retry. Explain what the user sees when enough time has been spent.
- **Senior extension:** Two tenants share the worker pool and one drives most retries. Defend isolation, degraded behavior after output starts, and how you would roll out limits.
- **Artifact to produce:** A deadline and retry policy, a dashboard annotated with decision thresholds, and a small load test with a slow dependency.

<details markdown="1">
<summary>Reveal one worked approach</summary>

- **Find the bottleneck:** Break end-to-end time into queue wait, time to first output, and generation. Compare request attempts, error rates, and concurrency by dependency and tenant instead of treating all latency as model time.
- **Limit amplification:** Use bounded queues, admission control, tenant concurrency caps, and per-attempt timeouts within one request deadline. Retry eligible transient failures with jitter and a budget; do not replay side effects or silently restart a delivered stream.
- **Roll out safely:** Canary tighter limits, checking latency, completion, queue rejection, and per-tenant impact. Keep explicit partial-result and retry-later states, and roll back if protection improves latency by sacrificing too many useful completions.

</details>

[Related concept note]({% post_url 2026-11-25-operating-llms-in-production %})
