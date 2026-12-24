---
published: false
layout: post
title: "Designing a RAG Pipeline Over a Legacy JSON Store"
date: 2026-12-17
categories: [cs-fundamentals]
tags: [rag, system-design, data-pipeline, search]
description: "A worked system-design exercise: ingest legacy JSON reliably, build a search API, and prove that the right source reaches the agent."
---

**Practice prompt:** A Q&A agent needs to answer text and voice questions from hospital FAQs and policy documents. The legacy system exposes one read-only JSON API. Design ingestion and search. Use synthetic data for the exercise; this is not a system for answering clinical questions.

Ingestion is the work of copying and preparing source records for search. Serving is what happens when a question arrives. If a background sync fails, people can still search the last good copy, but you need to know when it is too stale to trust.

## The 60-second answer

> I’d separate ingestion from serving so a slow legacy API can’t slow down every question. I’d sync approved records into a search index using stable IDs, updates that can replay safely, and a saved position from the last successful batch, keeping a full FAQ together and splitting longer policies by section. The search API would filter by access and validity, then return ranked passages with source IDs. I’d test whether the correct evidence reaches the top results before judging whether the agent’s answer is grounded. If the source is stale or the evidence is weak, the agent should say so or hand off rather than guess.

## 1. Ask before drawing

- **What is searchable?** Assume approved FAQs, not patient records. Ask about languages, source citations, who can see each record, and which questions must go to a human.
- **How do we detect change?** Ask whether the API supports stable pagination, update timestamps or a cursor, and deletes. An API that exposes historical records is not necessarily an authoritative snapshot of current policies.
- **What is fast and current enough?** Agree separately on freshness after a policy change and the voice turn's time to first useful response. Ask about volume and rate limits before choosing infrastructure.

## 2. Draw the two paths

```mermaid
flowchart TD
  A["Read-only JSON API"] --> B["Scheduled sync with checkpoint"]
  B --> C["Validate approved docs and attach source metadata"]
  C --> D["FAQ pairs or policy sections"]
  D --> E["Search index"]
  F["Chat or voice question"] --> G["Search API: access, language, validity"]
  G --> E
  E --> H["Ranked passages with citations"]
  H --> I["Cited answer or handoff"]
```

The top path is asynchronous. The bottom path never needs the legacy API for a normal question. If sync stalls, monitor index age and decide what is safe to serve; do not silently serve expired policies.

## 3. Make ingestion replayable

Start with a scheduled paginated pull. If the API supports a stable ordered cursor, use it; if it only has timestamps, check tie handling and use an overlap window with idempotent upserts. If it offers neither, use a snapshot only if the API can provide one reliably within its limits.

| Decision | What I’d implement first |
| --- | --- |
| Document boundary | One FAQ question and answer per document. For a long policy, split by heading; keep the section title and source ID with each passage. |
| Identity | Use a stable source ID scoped to the hospital. Track a source revision or a fingerprint covering searchable text and relevant metadata, not just embedding text. |
| Updates | Replace the old chunk set when a document shrinks. Make a new version visible only once all its chunks are ready. Keep an embedding version for reindexing. |
| Failures | Retry eligible timeouts and rate limits with bounded backoff. Advance the checkpoint only after the write or durable queue handoff succeeds. Invalid records need a visible quarantine path, not silent loss. |
| Deletes | Use explicit deletes when available. Keep a tombstone, a small deletion record that stops an old update from bringing the document back. Infer deletion from absence only after a successful authoritative snapshot; a failed page or history-only endpoint cannot prove a deletion. Define expiry and reconciliation with the source owner when deletes are not exposed. |

Retain a restricted raw copy only if policy permits it. Prefer an approved-source allowlist, field minimization, and explicit access controls; redaction alone is not a guarantee. Never put private fields into embedding requests, index payloads, public examples, or logs.

## 4. Explain the search API, not just the index

`POST /search` accepts a query, a language hint, and a bounded limit. Derive allowed scope from the authenticated caller, not request text. Apply visibility and effective-date filters before returning candidates, and include each passage's document ID, title or section, and a stable citation in the response.

Start with a lexical baseline to catch exact names and terms. Add vector search if the baseline misses plausible paraphrases, then combine rankings (for example, with reciprocal rank fusion, which gives more weight to hits that appear high in either ranked list) rather than adding raw scores on incompatible scales. Try reranking only if it improves retrieval enough to justify its measured latency. For voice, time speech-to-text, retrieval, generation, and speech synthesis separately. Streaming can help responsiveness; it cannot repair slow or wrong retrieval.

## 5. Know where to look when it fails

- **Retrieval:** Build a small set of questions with relevant document IDs. Track Recall@k across synonyms, exact terms, language variants, and changed policies; separately test cross-scope leakage and no-answer cases.
- **Generation:** Given the retrieved evidence, check correctness, grounding, working citations, and whether the agent abstains when it should. A good retrieval score does not prove a good answer.
- **Operations:** Measure sync lag, time since last successful sync, rejected records, and p95 search latency, the time within which 95% of queries finish. For example, if an updated visiting-hours answer is wrong, first check which source version made it into the index.

## Worked case: the answer is right, for the wrong hospital

These are fictional operating constraints, not benchmark results. Two hospitals share the agent. Start with 20,000 approved records, at most 300 changes per day, and a legacy API capped at 30 requests per minute with 100 records per page. Target 15-minute freshness for documents the source exposes through a change cursor, and a p95 retrieval time within 250 ms (the threshold at or below which 95% of requests finish) at 10 queries per second. The voice response has a separate end-to-end budget. Both latency and freshness need measurement; these service-level objectives (SLOs) are targets, not guarantees.

A sweep needs 200 page reads, at least 6 minutes 40 seconds before network delays, retries, indexing and any quota shared with other work. Polling a change feed with checkpoints is cheaper than sweeping repeatedly. But if the source cannot reliably enumerate changes, don't promise 15 minutes without timing full ingestion or negotiating a better export.

| Evidence from a synthetic replay | Decision |
| --- | --- |
| A query retrieves a policy from the other hospital, even though the text looks plausible. | Block rollout. Scope retrieval before results reach reranking or generation. Use a trusted tenant from authentication, test colliding document IDs across hospitals, and scope any cache by tenant and policy version. |
| The old visiting-hours policy stays searchable after a document shrinks. | Replace the whole chunk set or publish a ready revision atomically. Add a regression for revision 2 producing fewer chunks than revision 1. |
| Lexical search misses colloquial paraphrases but nails exact ward names. | Keep the lexical baseline, try hybrid against both slices, and inspect the disagreements. Don't discard the only method already covering exact terms. |
| A status dashboard is green, but the source has been failing for 40 minutes. | Alert on time since the last confirmed sync and index lag; for policy classes where stale answers matter, abstain or route to staff. Quarantine bad records with a visible counter and ownership. |

**Senior follow-up: migrate an index without silently changing answers.** Build a shadow index (a second copy users do not query yet) from a consistent starting point, replay deltas, and run the same labeled queries on both versions. Compare scope and citations, Recall@5 on answerable questions, no-answer behavior, p95 latency, and index age. Switch the search API to the new index only after the new index catches up and passes the agreed checks. Keep the old version updated during the rollback window; a pointer to the old index cannot make an abandoned copy fresh.

**Build it locally:** [Download the Python + SQLite FTS5 lab]({{ '/assets/labs/faq_search_lab.py' | relative_url }}). It tests safe rollback on invalid data, duplicate and late updates, deletion, tenant isolation, and no-answer behavior. The local database uses one transaction and a serial writer. The shared FTS5 table scopes returned rows but shares corpus-level ranking statistics. If stronger separation is required, use isolated indexes. See the [SQLite FTS5 documentation](https://www.sqlite.org/fts5.html) for the lexical match and ranking behavior. A managed search index still needs a durable publishing mechanism, and multilingual tokenization needs its own evaluation.

## 15-minute coding drill

Implement a page sync on synthetic FAQs. Assume `save` durably replaces an entire page's document changes and checkpoint in one transaction; the dictionary copies below only stage the changes in memory. For a remote search index, acknowledge a durable outbox entry instead and have a separate retryable indexer publish versioned updates.

```python
def apply_page(state, rows, next_cursor, save):
    docs = dict(state["docs"])
    for row in rows:
        key = (row["hospital_id"], row["id"])
        revision = row["revision"]  # monotonic per document
        if key in docs and docs[key]["revision"] >= revision:
            continue
        if row.get("deleted"):
            # Keep the revision to prevent stale replays from resurrecting it.
            docs[key] = {"revision": revision, "deleted": True}
        else:
            docs[key] = {
                "revision": revision,
                "question": row["question"],
                "answer": row["answer"],
                "source": row["source"],
            }
    candidate = {"docs": docs, "cursor": next_cursor}
    save(candidate)  # must succeed before the caller changes its state
    return candidate
```

Use an explicit cursor for the page and serialize this exercise's worker; the function alone does not resolve concurrent checkpoint writers. Test that:

1. Replaying a page leaves one copy of each FAQ and an old revision can’t replace a new one.
2. A delete stays deleted when a previous page is replayed.
3. If `save` raises, the caller keeps the previous cursor and can replay the page.

**Close the note and answer out loud:** “The API has no update timestamp, and a full scan takes three hours. What would you promise about freshness?” Then: “Recall@5 went up, but voice responses got slower. How would you decide whether to keep the reranker?”

**Next:** [Designing a Production RAG System]({{ '/ai-agents/designing-a-production-rag-system/' | relative_url }}) for retrieval tradeoffs, then [How Do You Know Your AI System Is Working?]({{ '/ai-agents/how-do-you-know-your-ai-system-is-working/' | relative_url }}) for evaluation.
