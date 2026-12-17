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

## My solution

First, I would clarify before designing. How much data is there? How often does it change? What kinds of questions will people ask? Is there personal or medical data that must never reach a model? What latency does voice allow? These answers decide the design more than any tool choice.

For ingestion, the single read API is the bottleneck, so I would treat it gently. A scheduled job pulls data in pages, respects rate limits, and lands the raw JSON in object storage first. Raw data stays untouched, so I can reprocess it later without calling the API again. Each record gets a stable ID, and upserts are idempotent, so re-running the job never creates duplicates. If the API supports an updated-at filter, pulls become incremental. Deletes are the tricky part: without change events, I need a periodic full scan or tombstone records to know what disappeared.

For processing, I would normalize the JSON into documents, then chunk them. Chunking is where I had the least to say, so here is the simple version: split by natural sections or fields first, keep chunks small enough to be specific, and add a little overlap so context is not cut in half. Every chunk keeps metadata — date, category, source ID — because filtering by metadata is often worth more than a smarter model. Personal data gets redacted before embedding, not after.

For the index, I would not choose between vector search and keyword search. Embeddings are good at meaning, keywords are good at exact names and codes. A hybrid index with both, plus metadata filters, covers more real questions. A reranker then reorders the top results before they reach the model.

The search API itself should return chunks with citations, not just text. The agent needs to show where an answer came from. For voice, the latency budget forces choices: stream the response, route simple questions to a small fast model, and cache frequent queries.

Finally, evaluation. I would build a small golden set of real questions with known answers and measure recall — did the right chunk come back at all? If retrieval misses, no prompt will save the answer. That number comes before any claim about quality.

```python
def ingest_page(records, store):
    for r in records:
        key = r["id"]
        if store.get(key, {}).get("updated_at") == r["updated_at"]:
            continue  # unchanged, skip
        store.upsert(key, redact(r))  # idempotent, PII removed early
```

## What I took away

The agent is the visible ten percent. The pipeline under it — ingestion, chunking, indexing, evaluation — is the product. Next time I get a problem like this, I will start from the data and its constraints, not from the model.
