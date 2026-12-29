---
layout: post
title: "W02: Tenant-Aware FAQ Retrieval"
date: 2026-12-29
categories: [fde]
tags: [fde, rag, system-design, security, consistency]
description: "Designing a tenant-isolated search API that remains safe when an asynchronously maintained FAQ index contains stale data."
lab_stage: hypothesis
lab_sessions:
  - date: '2026-12-29'
    kind: design
permalink: /fde/w02-tenant-aware-retrieval/
---

**Design hypothesis:** A search index can lag behind its source of truth, but it must not be allowed to decide which documents a user can see. Today's design discussion is complete; implementation and tests are still pending.

## Problem & goal
{: #w02}

In [W01](/fde/w01-idempotent-faq-ingestion/), I learned how request IDs, document versions and tombstones solve different problems in FAQ ingestion. This week, I am extending the same fictional hospital FAQ service to the retrieval side.

Two hospitals share the service. Both have a document with `faq_id=1`. Hospital A deleted its document, but the search index still contains an earlier revision. Hospital B's document is still available.

| Tenant | FAQ ID | Canonical DB | Search index |
| --- | --- | --- | --- |
| A | 1 | v2, deleted | v1, searchable |
| B | 1 | v1, active | v1, searchable |

What should happen when a Hospital A user searches? The service must return neither Hospital A's deleted document nor Hospital B's unrelated document. In a RAG system, neither should reach the model's context.

The real-world reference was [Slack's enterprise search engineering article](https://slack.engineering/how-we-built-enterprise-search-to-be-secure-and-private/). Slack uses the requesting user's permissions and federated, real-time searches of connected external services rather than storing copies of those external documents. Our exercise deliberately assumes a separate asynchronous index, so we have to account for stale data ourselves.

## My initial approach

I first thought the API should tell the user that FAQ 1 was deleted. I connected the situation to tenant isolation: a user should not be able to access data belonging to a tenant they are not permitted to join. My starting idea was to check whether the authenticated user's UID belongs to the requested tenant before allowing a search.

The next question was how the shared database would distinguish identical FAQ IDs in different tenants. I also recognized that the deletion marker from last week's exercise is useful beyond ingestion. If a search happens before the next index synchronization, the old entry may still come back.

That led to this week's design: authorization and freshness are separate gates. The index is only a way to locate possible matches.

## Design

### 1. Define identity and ownership

One possible design is a shared database with tenant-scoped primary keys. Separate databases or schemas per tenant are other deployment models; this exercise does not assume every real system uses the same storage layout.

```text
Membership(user_id, tenant_id, role)
FAQ(tenant_id, faq_id, version, deleted, text)
Outbox(event_id, tenant_id, faq_id, version, operation)
SearchDocument(tenant_id, faq_id, version, indexed_text)
```

The FAQ key is `(tenant_id, faq_id)`, not `faq_id` alone. Both the database and the index must preserve that scope. Request IDs still identify operations, not documents.

A search request must use the authenticated user's identity from trusted server-side authentication. A client-supplied UID or tenant ID is not proof of membership. The server checks membership and any applicable role/document-level permission; a user can potentially belong to more than one tenant.

### 2. Write path: commit the delete, then update the index

Imagine a successful deletion of A's FAQ v1. The canonical database keeps revision v2 with `deleted=true`, and the indexing job may arrive later.

[![Write path: FAQ tombstone and outbox event are committed together, then a worker asynchronously removes stale index content.](/assets/images/fde/w02-write-path.svg)](/assets/images/fde/w02-write-path.svg)

*Figure 1. Proposed asynchronous write path. Tap the diagram to expand it.*

A direct write to the database followed by a separate index write has a failure gap: the first operation may succeed and the second may fail. In the proposed design, a [transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) records the index update event within the same database transaction as the deletion.

A worker subsequently delivers the event and retries failures. Since an event can be delivered more than once or out of order, the worker needs idempotent processing and an atomic monotonic version check. Removing searchable content alone is insufficient: the index or its durable processing state must retain the version boundary long enough to reject a delayed v1 update. The canonical tombstone also protects the read path.

This makes synchronization recoverable, not instantaneous.

### 3. Read path: treat the index as candidates

[![Read path: check tenant membership, search only Hospital A, validate the candidate against the canonical database, and return no document to the LLM.](/assets/images/fde/w02-read-path.svg)](/assets/images/fde/w02-read-path.svg)

*Figure 2. Proposed authorization and freshness gates. Tap the diagram to expand it.*

1. Authenticate the caller and authorize the requested tenant. Reject unauthorized access before running the search.
2. Scope the search query to that tenant. A global top-k search followed only by filtering is not sufficient: irrelevant or unauthorized candidates could crowd out valid results.
3. For each candidate, check the trusted current state and permission in the canonical database. Require the same tenant, an active document, and a matching revision. A missing record, revoked permission, tombstone or version mismatch must not pass. If the canonical check fails, fail closed rather than serving unverified content.
4. Return or give the LLM only verified content. Use the canonical authorized content, or an index copy whose revision is verified. Do not send raw cross-tenant or stale results to the LLM and ask the prompt to filter them.

For the example, A v1 is stale and deleted in the source of truth. B v1 belongs to another tenant. The ordinary search should return no matching results, rather than revealing the existence of an inaccessible document. A separate, authorized point lookup may expose an explicit deletion status if that is part of its API contract.

| Gate | A v1 candidate | B v1 candidate |
| --- | --- | --- |
| Tenant scope | In scope | Excluded |
| Canonical state | v2, deleted | Not examined for A |
| Returned to A | No | No |

### 4. What if deletion happens during a search?

I initially pictured the index continuing to return old results until it synchronizes. This is an eventual-consistency problem, but there is also a separate race:

```text
t1  Search index returns A / FAQ 1 / v1
t2  Database validation observes A / FAQ 1 / v1 active
t3  A / FAQ 1 / v2 tombstone commits
t4  Search attempts to return its validated result
```

A final database check reduces the stale-data window, but another deletion can still occur after that check. A precise consistency contract matters more than another arbitrary check.

For this exercise, the proposed guarantee is **no deleted content for searches that begin after the deletion commits**, assuming the validation and authorization reads observe the committed authoritative state (not a lagging replica or stale cache). A consistent read snapshot can define what an already-running search is allowed to see. The snapshot must be acquired within that search.

A stronger contract, such as preventing any response or model-context delivery after a deletion or permission revocation completes, requires explicit coordination with in-flight work (e.g., a lock/fence or revocation and cancellation protocol). It has latency and availability trade-offs. This is a design decision, not something the outbox alone guarantees.

There is also an opposite failure: a new or updated document may not be present in the index yet. Rejecting stale results protects correctness and security, but can temporarily lower recall. Reconciliation, monitoring index lag and appropriate retry/backfill behavior are still necessary.

## Implementation

Pending. The next coding session will model a membership table, tenant-scoped FAQ state, and an index that deliberately lags behind the database. I will test the retrieval boundary independently of the LLM.

## Tests & results

No code has been run for W02 yet. These are planned assertions, not results.

| Planned scenario | Expected result |
| --- | --- |
| Authorized A user searches active A FAQ | Return A's current document |
| A and B share FAQ ID 1 | Never return B's document to A |
| A user requests B without membership | Reject before search |
| A tombstone exists, old index entry remains | Exclude the stale candidate |
| Active FAQ has a newer DB revision | Exclude mismatched index revision |
| Replayed or retried index event | No resurrection or duplicate effect |

Later, separate retrieval evaluation from answer evaluation. If the expected authorized source never reaches model context, that is a retrieval problem, not necessarily a generation problem.

## What I learned

- Tenancy is not just a filter in the UI. Ownership and authorization must be represented in the data model and enforced server-side.
- A stable document identity must include its tenant boundary when IDs can overlap.
- A tombstone protects against stale replays at ingestion and helps reject stale search results.
- Index synchronization and search safety are separate concerns. Eventual consistency is acceptable for some retrieval latency, but security cannot depend on the index being fresh.
- Consistency guarantees must describe what happens to concurrent operations, not only the sequential happy path.

## Limitations & next steps

This is an architecture hypothesis based on a real design discussion and a fictional example. There is no production database, real search engine, durable outbox, concurrency test or measured index lag yet. The diagrams describe proposed behavior, not an implemented system.

Next session: implement the small retrieval exercise with actual data and assertions, then revisit the consistency and authorization assumptions in the interview review.

**Lab sessions:** Dec 29 — design discussion.
