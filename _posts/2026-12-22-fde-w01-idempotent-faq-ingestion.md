---
layout: post
title: "W01: Idempotent Hospital FAQ Ingestion"
date: 2026-12-22
categories: [fde]
tags: [fde, rag, system-design, reliability, idempotency]
description: "A weekly FDE practice note on safe JSON ingestion, request retries, and duplicate writes."
lab_stage: experiment
lab_sessions:
  - date: '2026-12-22'
    kind: design
  - date: '2026-12-24'
    kind: implementation
permalink: /fde/w01-idempotent-faq-ingestion/
redirect_from:
  - /study/practice/
---

**Status:** In progress. Tuesday's design and Thursday's Python implementation are complete; Sunday's interview review is pending.

A fictional hospital FAQ export delivers the same item twice after an ingestion request times out. Design a predictable outcome using synthetic data only.

## Tuesday, December 22 — Design
{: #w01}

Read the [AWS Builders' Library article on idempotent APIs](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/). Consider what happens if a write succeeds but its response never arrives.

### My initial reasoning

- I understood the ingestion as an API client collecting FAQ JSON from a server backed by a database. If a call is interrupted, retrying can cause the same JSON to be saved twice.
- This could double storage for that record. The EC2 example has a similar problem: two instances could run, and the client would then have to check what actually happened (reconciliation).
- A unique token seems like the way to identify a retry and avoid duplicates. I have not implemented this pattern before.

### Corrections and feedback

- Correct: a timeout leaves the outcome uncertain, and blindly repeating a write can produce duplicate resources. Reconciliation is the process of checking the actual state against the intended state.
- Clarification: the ingestion worker reads JSON from the source API; the ingestion service writes to its own store. The client does not need direct database access. Repeating a read is usually harmless; repeating a write is the problem in this example.
- Clarification: AWS uses a client-provided request ID (ClientToken) to identify the original creation intent, not to recover a terminated instance. A retry can reach the server twice; the goal is to make its effect occur at most once.
- Beyond storage, duplicate FAQ chunks can crowd out useful search results, repeat evidence, consume embedding resources, and complicate updates.

### Better design

- Separate operation identity from document identity. Reuse the same idempotency key on a retry; use a stable source document ID to identify the FAQ across updates. A new update must not be mistaken for a duplicate retry.
- For the production design, store the request record and database mutation atomically, scope keys to an authenticated caller, reject reuse of a key with a different payload, and return an equivalent result for the same completed request.
- Flow: Source JSON API → ingestion worker/API → canonical FAQ store → search index. Give index writes a stable document key as well; a database transaction alone cannot guarantee an external index is updated atomically. Reconcile failed index writes.

## Thursday, December 24 — Implementation

I implemented `ingest(faq_id, text, request_id)` in Python and ran the exercise locally.

### Implementation

- `seen` (set): tracks request IDs that have already been processed. If the same ID arrives again, return before making another change.
- `faqs` (dictionary): stores the current FAQ text by document ID.
- `index_updates` (list): records each accepted update to the simulated search index.

This separates the identity of a request from the identity of a document. A legitimate edit can use the same FAQ ID with a new request ID.

### Test results

I ran:

```bash
python3 fde-study/w01/faq.py
```

The original request and its retry produced only one index update. A new request for the same FAQ changed its text to `Open at 10` and produced a second index update. The script printed `All tests passed!`

I learned that Python's `assert` raises `AssertionError` when its condition is false. This helped me see why a set works for membership checks, a dictionary for looking up the current state, and a list for recording updates.

### What is still missing in production?

The exercise uses in-memory collections and a simulated index. It confirms the sequential retry and update cases, not production reliability.

- Persist request records so a process restart does not erase the deduplication history.
- Reject reuse of a request ID with different input instead of silently treating it as the original request.
- Handle concurrent requests and partial failures: a check followed by a write is not atomic. A database uniqueness constraint and transaction can protect the canonical write; a reliable outbox/retry mechanism and stable document ID can help synchronize the external index.

These cases have not been implemented or tested yet. They are useful follow-ups for Sunday's interview practice.

## Sunday, December 27 — Interview review

**Pending.** Run the tests, explain the design aloud, and record one improvement to try next.

## Future experiments

- RAG ingestion, retrieval, and document freshness.
- Concurrent writes, persistent request records, and recovery after a partial failure.

