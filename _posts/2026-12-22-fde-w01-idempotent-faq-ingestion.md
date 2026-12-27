---
layout: post
title: "W01: Idempotent Hospital FAQ Ingestion"
date: 2026-12-22
categories: [fde]
tags: [fde, rag, system-design, reliability, idempotency]
description: "A weekly FDE practice note on safe JSON ingestion, request retries, and duplicate writes."
lab_stage: validated
lab_sessions:
  - date: '2026-12-22'
    kind: design
  - date: '2026-12-24'
    kind: implementation
  - date: '2026-12-27'
    kind: review
permalink: /fde/w01-idempotent-faq-ingestion/
redirect_from:
  - /study/practice/
---

**Validated scope:** Sequential retry and update tests passed. The interview review extends the design to out-of-order updates and deletes; those extensions are not implemented or tested.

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

## Interview review: out-of-order updates and deletes

On December 27, I was asked what would happen if an older FAQ update arrived after a newer update or deletion. I initially treated v1 and v2 as API calls or API versions, then considered using the same `seen` set with the FAQ ID. The flaw was that a new edit legitimately shares the same FAQ ID.

Once document versions were clarified, I proposed rejecting a request whose version is lower than the version already processed. This exposed a gap in the original implementation: a previously unseen request can still carry stale data.

### Proposed design (not implemented)

Assume the source assigns monotonically increasing versions per FAQ. These three fields serve different purposes:

| Field | Responsibility |
| --- | --- |
| `faq_id` | Stable document identity |
| `request_id` | Idempotency: recognize the same operation on retry |
| `version` | Freshness: reject older or already-applied document revisions |

| Arrival order for FAQ-001 | Expected effect |
| --- | --- |
| `r2`, version 2, update | Accept and index the current text |
| `r2`, version 2, retry | No additional effect |
| `r1`, version 1, delayed first arrival | Reject as stale even though the request ID is new |
| `r3`, version 3, delete | Remove from search and retain a deletion marker |
| `r4`, version 2, delayed update | Reject; do not resurrect the deleted FAQ |

The deletion marker is a **tombstone**: for example, keep `{"faq_id":"FAQ-001","version":3,"deleted":true}` as durable metadata while removing the searchable document. Simply deleting all state would also erase the version boundary.

In a production design, the version comparison and write must be atomic, including any asynchronously applied index changes. Tombstones must survive the possible replay window; search visibility also depends on index synchronization. [Elasticsearch's external versioning](https://www.elastic.co/docs/api/elasticsearch/operation/operation-index) is a concrete example of accepting newer versions despite out-of-order delivery. Its [delete API](https://www.elastic.co/docs/api/elasticsearch/operation/operation-delete) also illustrates why deletion-version retention matters.

## What I learned

- `set` is useful for checking membership, a dictionary for current values by key, and a list for recording events in order.
- `assert` raises `AssertionError` if its condition is false in a normal Python run. It made the intended behavior visible without a testing framework.
- Preventing duplicate effects is different from preventing duplicate API calls.
- Idempotency, version checks, and tombstones solve distinct problems: retry duplication, stale updates, and resurrection after deletion.

## Limitations & next steps

This is a sequential, in-memory experiment with a simulated index, not a production ingestion pipeline.

In production, persist request records, reject reuse of the same key with a different payload, and scope keys to the authenticated caller. A uniqueness constraint and transaction can protect the canonical write against races and partial failures. An outbox/retry mechanism and stable document ID can help synchronize an external index, with reconciliation where needed.

These cases are not implemented or tested here. The interview review identified version checks and tombstones as the next design extensions. Future tests should cover delayed updates, retries with changed payloads, and deletion followed by replay. The sequential in-memory test results do not establish production readiness.

**Lab sessions:** Dec 22 — design; Dec 24 — implementation; Dec 27 — review.
