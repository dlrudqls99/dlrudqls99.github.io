---
layout: post
title: "A Production RAG System, Defended: Decisions and Tradeoffs"
date: 2026-11-19
categories: [ai-agents]
tags: [rag, llm, system-design, evaluation]
description: "Defending a production RAG design decision by decision: retrieval quality, evaluation, cost, latency, and failure modes."
---

I built a RAG system at work. It runs in production, real users ask real questions, and it mostly works — so I thought explaining it would be easy. Then I tried out loud, and it fell apart fast. I had made a lot of decisions, but defended none of them. This post is that homework: not the code, the reasoning behind it.

## Chunking: 500 tokens, 20% overlap, and why

I started with fixed-size chunks, about 500 tokens, roughly 20% overlap. Honestly, a guess copied from a tutorial.

Small chunks give precise retrieval, but break context — a table split across two chunks is useless in both. Large chunks keep context, but drag in noise that eats the context window and confuses the model. 500 was where those two problems balanced for our documents.

The overlap was the part I almost skipped — why store the same sentence twice? Then I found a case where the answer sat exactly on a chunk boundary, split in half, and neither half retrieved well. Overlap costs storage, which is cheap. Missing the answer costs trust, which is not.

I also tried sentence-based splitting. It sounded cleaner, but hurt recall on our spec documents, where a single sentence means nothing without the paragraph around it. I dropped it. That is the kind of thing I want to say out loud: I tried it, here is what happened, here is why I went back.

## Search: hybrid, then a reranker, top-k of 5

Pure vector search is what I started with. It worked for questions phrased like the documents, failed quietly on the exact stuff: part numbers, error codes, product names. Embeddings are good at meaning, bad at spelling. So I added BM25 keyword search and combined scores. Hybrid search is not fancy — two imperfect tools covering each other's blind spots.

Then a reranker reads the question against each candidate. It costs a little latency, but fixed our worst failure: the right document at rank 8, below seven almost-right ones, and the model answering from the wrong one.

Top-k is 5 for the same reason. More context is not more knowledge — past a point, extra chunks add contradictions and the model guesses which to believe. Five was where our eval numbers stopped improving.

## The constraint, the scale question, and three nos

One constraint shaped the whole system: no internet access, and the data could not leave. That ruled out hosted APIs entirely — a smaller local model, local embeddings, strict allowlists. I used to apologize for that limitation. Now I think constraints are what make a design a design. Anyone can build RAG with unlimited budget and an open network.

At 100x the documents, the first thing that breaks is not the model, it is the index: a flat index gets slower and harder to update, so you shard it and tune approximate search so recall does not fall off a cliff. Second is freshness — re-indexing everything nightly stops being cute, so index only what changed, with proof nothing went stale. Third is cost, since every chunk costs tokens on every question. Caching common questions is the unglamorous fix — boring and true.

Three options I said no to. Fine-tuning: our data was too small and changed too often, and retrieval already solved the knowledge problem. Fine-tuning is for teaching behavior, not storing facts — that sentence took me a while to earn. A giant context window instead of retrieval: slow, expensive, and the model gets lost in the middle. Graph RAG: genuinely cool, genuinely overkill for our corpus.

## Twenty questions turned opinions into numbers

The habit that changed my thinking: build a tiny eval set before arguing about settings. Twenty questions, each with the document that should answer it. Measure how often the right one shows up in the top k.

```python
# eval_recall.py — tiny recall@k check.
# eval_set: (question, expected_doc_id) pairs.

def recall_at_k(eval_set, retrieve, k=5):
    hits = 0
    for question, expected_id in eval_set:
        retrieved = retrieve(question, k)
        if expected_id in retrieved:
            hits += 1
        else:
            print(f"miss: {question!r} -> got {retrieved}")
    return hits / len(eval_set)

for k in [3, 5, 10]:
    print(f"recall@{k}: {recall_at_k(eval_set, retrieve, k):.2f}")
```

This turns "chunk size 500 is fine" into "recall@5 went from 0.70 to 0.85 when I changed the chunking." A much better sentence to say out loud.

## What I took away

I do not ship a RAG setting I cannot defend out loud. I measure with 20 real questions before I argue about chunking or top-k. Every "no" needs a reason I can say in one sentence.
