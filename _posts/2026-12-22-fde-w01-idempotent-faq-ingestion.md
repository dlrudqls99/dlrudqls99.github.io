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

**Experiment:** Sequential retry and update tests passed. A production-safe implementation is outside the scope of this experiment.

## Problem & goal
{: #w01}

A fictional hospital FAQ ingestion API saves a document, but the response is lost. The client retries. How can a second request reach the service without duplicating its effect?

The goal is to accept a legitimate edit to the FAQ while avoiding another index update for a retry of the same operation.

## My initial approach

I first thought about the duplicate JSON taking up storage and the need to reconcile the actual state with the intended state. The [AWS Builders' Library example](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/) made this concrete: retrying a creation request after a timeout could provision two resources. Identifying the original operation with a unique token seemed like the right direction.

I had to clarify that a request ID represents an operation, not a document. Ingestion writes also affect retrieval quality: duplicated chunks can crowd out relevant search results.

## Design

```text
Source JSON API -> Ingestion worker -> FAQ store -> Search index
```

- `faq_id` identifies the document. Keep it stable across edits.
- `request_id` identifies the operation. Reuse it for a retry; generate a new one for a new edit.

The Python exercise uses a dictionary for current FAQ values, a set for processed request IDs, and a list to simulate index updates.

## Implementation

My first attempt used `is in` instead of `in` and `pass` instead of `return`. I also initially stored the FAQ ID in the request set, then mistakenly stored the request ID as the FAQ's value. With hints, I corrected the membership check, early return, and both identities.

Here is the completed script, with indentation and comments tidied for publication. The logic and assertions are unchanged.

```python
faqs = {}
seen = set()
index_updates = []

def ingest(faq_id, text, request_id):
    # Stop before changing state if this request was already processed.
    if request_id in seen:
        return

    seen.add(request_id)
    index_updates.append(text)
    faqs[faq_id] = text

ingest('FAQ-001', 'Open at 9', 'REQ-123')
ingest('FAQ-001', 'Open at 9', 'REQ-123')
assert len(index_updates) == 1

ingest('FAQ-001', 'Open at 10', 'REQ-456')
assert faqs['FAQ-001'] == 'Open at 10'
assert len(index_updates) == 2

print('All tests passed!')
```

[View the runnable Python file on GitHub](https://github.com/dlrudqls99/dlrudqls99.github.io/blob/master/fde-study/w01/faq.py)

## Tests & results

```bash
python3 fde-study/w01/faq.py
```

```text
All tests passed!
```

| Request | Expected outcome |
| --- | --- |
| `REQ-123`, FAQ-001, Open at 9 | Save FAQ; one index update |
| Retry `REQ-123` | Skip; still one index update |
| `REQ-456`, FAQ-001, Open at 10 | Update FAQ; two index updates total |

The assertions verify the retry doesn't add an index update and that the new request changes the stored text and records a second update. The original script passed on December 24; a repeat run on December 25 also passed.

## What I learned

- `set` is useful for checking membership, a dictionary for current values by key, and a list for recording events in order.
- `assert` raises `AssertionError` if its condition is false in a normal Python run. It made the intended behavior visible without a testing framework.
- Preventing duplicate effects is different from preventing duplicate API calls.

## Limitations & next steps

This is a sequential, in-memory experiment with a simulated index, not a production ingestion pipeline.

In production, persist request records, reject reuse of the same key with a different payload, and scope keys to the authenticated caller. A uniqueness constraint and transaction can protect the canonical write against races and partial failures. An outbox/retry mechanism and stable document ID can help synchronize an external index, with reconciliation where needed.

These cases are not implemented or tested here. The next interview review will explore document freshness when an older request arrives after an update or deletion.

**Lab sessions:** Dec 22 — design; Dec 24 — implementation. Dec 27 review pending.
