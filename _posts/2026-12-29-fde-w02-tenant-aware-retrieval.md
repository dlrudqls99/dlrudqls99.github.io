---
layout: post
title: "W02: Tenant-Aware FAQ Retrieval"
date: 2026-12-29
categories: [fde]
tags: [fde, rag, system-design, security, consistency]
description: "Designing a tenant-isolated search API that remains safe when an asynchronously maintained FAQ index contains stale data."
lab_stage: experiment
lab_sessions:
  - date: '2026-12-29'
    kind: design
  - date: '2026-12-31'
    kind: implementation
permalink: /fde/w02-tenant-aware-retrieval/
---

**Experiment:** A search index can lag behind its source of truth, but it must not decide which documents a user can see. The December 29 design is now backed by a small sequential Python retrieval experiment completed on December 31. Production consistency guarantees remain unverified.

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

### December 31 — from design to code

I modeled membership, the current FAQ state, and a deliberately stale index using Python dictionaries, sets, and a list of tuples. The goal was not to build a search engine, but to test the boundary between candidate retrieval and authorization.

My first working function checked membership, tenant ownership, deletion state, and the version. It passed the three starter assertions. The following is the core of that first attempt (indentation normalized):

```python
def search(uid, tenant):
    if tenant not in members[uid]:
        return []

    for i_tenant, i_faq, i_version in index:
        if db[(i_tenant, i_faq)]["deleted"] != False or i_tenant != tenant:
            continue
        if i_version != db[(i_tenant, i_faq)]["v"]:
            continue
        return [(i_tenant, i_faq, i_version)]
```

The tests passed because each authorized search in the starter dataset had exactly one valid result. However, returning inside the loop stopped the search at its first valid candidate. If there were no valid candidates, the function fell through without returning a list. Direct dictionary access also raised a `KeyError` for unknown users or missing FAQ records.

### Revised implementation

After reviewing my attempt with Codex, I changed the function to collect all valid results, check tenant scope before looking up a candidate in the database, and use `.get()` for missing keys. Here is the final exercise, including its five assertions:

```python
members = {"u1": {"A"}, "u2": {"B"}}

db = {
    ("A", 1): {"v": 2, "deleted": True},
    ("A", 2): {"v": 1, "deleted": False},
    ("A", 3): {"v": 2, "deleted": False},
    ("B", 1): {"v": 1, "deleted": False},
}

# (tenant, faq_id, version) search candidates
index = [("A", 1, 1), ("A", 2, 1),
         ("A", 3, 1), ("B", 1, 1)]

def search(uid, tenant):
    if tenant not in members.get(uid, set()):
        return []

    results = []
    for i_tenant, i_faq, i_version in index:
        if i_tenant != tenant:
            continue
        faq = db.get((i_tenant, i_faq))
        if faq is None or faq["deleted"] or faq["v"] != i_version:
            continue
        results.append((i_tenant, i_faq, i_version))
    return results

assert search("u1", "A") == [("A", 2, 1)]
assert search("u1", "B") == []
assert search("u2", "B") == [("B", 1, 1)]
assert search("unknown", "A") == []

db[("A", 4)] = {"v": 1, "deleted": False}
index.extend([("A", 4, 1), ("A", 5, 1)])
assert search("u1", "A") == [("A", 2, 1), ("A", 4, 1)]
```

The first line of defense is membership: an unknown UID gets an empty set, so access is denied. Each candidate is then scoped to the requested tenant and looked up using a composite key. Candidates whose source row is missing, deleted, or at a different revision are skipped. Only the candidates that pass all checks are accumulated. This returns a list even when nothing matches.

The exercise intentionally scans a small, mixed-tenant list and returns identifiers rather than document text. In production, the search engine itself should apply tenant and permission filters before ranking, with authoritative validation as a second gate.

## Tests & results

I ran `python3 fde-study/w02/search.py` on December 31. All five assertions in the revised script passed; a separate review re-ran the script successfully and executed four more assertions without modifying the original file.

| Scenario | Observed result |
| --- | --- |
| u1 searches A with a tombstone, a current FAQ, a stale revision, and an unrelated B candidate | A / 2 / v1 only |
| u1 requests B without membership | Empty list |
| u2 searches B, which shares FAQ ID 1 with A | B / 1 / v1 only |
| Unknown user requests A | Empty list |
| Two valid A results plus a missing A record | A / 2 / v1 and A / 4 / v1 |
| Additional review: user belongs to both A and B, queries A | Only the two authorized A results |
| Additional review: same user queries B | B / 1 / v1 only |
| Additional review: authorized search with only invalid or unrelated candidates | Empty list, including a tombstone at the current revision |
| Additional review: current A / 3 / v2 alongside stale v1 | Only A / 3 / v2 |

A separate exploratory check appended an identical valid candidate twice. The function returned that candidate twice. This is a real limitation of the current implementation if the result contract requires unique documents; it was not one of the nine passing assertions.

These checks cover sequential filtering, not delivery of index events or concurrent changes to authorization. Later, separate retrieval evaluation from answer evaluation. If the expected authorized source never reaches model context, that is a retrieval problem, not necessarily a generation problem.

## What I learned

- Tenancy is not just a filter in the UI. Ownership and authorization must be represented in the data model and enforced server-side.
- A stable document identity must include its tenant boundary when IDs can overlap.
- A tombstone protects against stale replays at ingestion and helps reject stale search results.
- Index synchronization and search safety are separate concerns. Eventual consistency is acceptable for some retrieval latency, but security cannot depend on the index being fresh.
- Consistency guarantees must describe what happens to concurrent operations, not only the sequential happy path.
- Tuple unpacking makes the three parts of an index candidate explicit. `continue` skips the current candidate without ending the loop.
- A dictionary's `.get()` can return a default for an absent key; using it here lets unknown users and missing source rows fail closed.
- Collecting candidates with `append()` and returning after the loop makes the result a list of all valid matches instead of only the first result. Passing the initial assertions did not prove that the function handled multiple or zero valid results.

## Limitations & next steps

This remains a sequential, in-memory exercise using fictional data. The diagrams describe the proposed architecture, not a deployed service. There is no real authentication, document-level ACL enforcement, database transaction, search engine, durable outbox, or measured index lag. The tests do not establish any guarantee about concurrent permission revocation or deletion. An index that has not yet caught up can also omit current documents. Duplicate valid candidates are not deduplicated.

Next session: revisit these limitations in the interview review, especially how to define the consistency contract when authorization or deletion changes while retrieval is in progress.

**Lab sessions:** Dec 29 — design discussion; Dec 31 — implementation and sequential tests.
