---
layout: post
title: "Designing a RAG Pipeline Over a Legacy JSON Store"
date: 2026-12-17
categories: [cs-fundamentals]
tags: [rag, system-design, data-pipeline, search]
description: "A Q&A agent on a legacy JSON store with one read-only API. My second attempt at designing the ingestion pipeline, chunking, hybrid search, and evaluation under it."
---

Recently I was asked to design something I had never built: a Q&A agent, voice included, on top of a legacy database. The data was JSON. There was exactly one API, and it could only read historical data. My job was to design the data pipeline and the search API behind the agent.

I froze on the details. So this post is my second attempt, written slowly.

## The problem

The agent is the easy part to imagine. The hard part is everything under it. The source system was not built for search, the data changes over time, and voice answers have a strict latency budget. If retrieval is slow or wrong, the agent sounds confident and useless.

Before designing, I would clarify: how much data, how often it changes, what questions people ask, whether personal data must never reach a model, and what latency voice allows. These answers decide the design more than any tool choice.

## The design

```mermaid
flowchart LR
    A[Legacy DB<br/>JSON] -->|one read API| B[Ingestion job<br/>scheduled pull]
    B --> C[Raw landing zone<br/>object storage]
    C --> D[Normalize + chunk<br/>metadata, PII redaction]
    D --> E[Hybrid index<br/>vector + keyword]
    F[User question<br/>chat / voice] --> G[Search API]
    G --> E
    E --> H[Reranker]
    H --> I[Agent<br/>answer + citations]
    J[Golden Q&A set] -.->|recall check| G
```

Here is what each piece does, and why it exists.

**Ingestion job.** The single read API is the bottleneck, so I would treat it gently. A scheduled job pulls data in pages and respects rate limits. If the API supports an updated-at filter, pulls become incremental instead of full scans. Deletes are the tricky part: without change events, I need a periodic full scan or tombstone records to know what disappeared.

**Raw landing zone.** Raw JSON lands in object storage untouched. This looks like an extra step, but it means I can reprocess everything later — new chunking, new embedding model — without calling the legacy API again. The raw copy is my insurance.

**Normalize + chunk.** JSON records become documents, then chunks. Split by natural sections or fields first, keep chunks small enough to be specific, and add a little overlap so context is not cut in half. Every chunk keeps metadata — date, category, source ID — because filtering by metadata is often worth more than a smarter model. Personal data gets redacted here, before embedding, not after.

**Hybrid index.** I would not choose between vector search and keyword search. Embeddings are good at meaning; keywords are good at exact names and codes. Both together, plus metadata filters, cover more real questions.

**Search API + reranker.** The API returns chunks with citations, not just text, so the agent can show where an answer came from. A reranker reorders the top results before they reach the model. For voice, the latency budget forces choices: stream the response, route simple questions to a small fast model, cache frequent queries.

**Evaluation.** A small golden set of real questions with known answers, measuring recall — did the right chunk come back at all? If retrieval misses, no prompt will save the answer. That number comes before any claim about quality.

```python
def ingest_page(records, store):
    for r in records:
        key = r["id"]
        if store.get(key, {}).get("updated_at") == r["updated_at"]:
            continue  # unchanged, skip
        store.upsert(key, redact(r))  # idempotent, PII removed early
```

Idempotent upserts matter here: re-running the job after a failure must never create duplicates.

## What I took away

The agent is the visible ten percent. The pipeline under it — ingestion, chunking, indexing, evaluation — is the product. Next time I get a problem like this, I will start from the data and its constraints, not from the model.
