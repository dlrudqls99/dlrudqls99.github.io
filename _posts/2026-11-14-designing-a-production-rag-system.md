---
layout: post
title: "Designing a Production RAG System"
date: 2026-11-14
categories: [ai-agents]
tags: [rag, llm, system-design, search]
description: "Designing a production RAG system: retrieval, chunking, evaluation, latency, and the tradeoffs that matter after the demo works."
redirect_from:
  - "/ai/system design/designing-a-production-rag-system/"
---
I build RAG systems at work, and it is the topic I get asked about most when I study system design. So I wrote down how I would design one for a real company.

A demo takes an afternoon: load documents, embed, grab top chunks, let the model answer. Production is different — documents are private, permissions differ per person, data keeps changing, and a made-up answer might get acted on. The model is the easy part; most work is chunking, permissions, sources, checking answers.

## Four answers decide most of the design

Before I draw anything, I want four answers. Who uses it, and what do they ask? How many documents, and how often do they change? Is the data confidential, and who can see what? How fast does it need to be?

A lookup question ("what is the spec for X") and a research question ("compare these three reports") need different systems; a slower answer with sources can beat a fast one without. In a company the answers are usually: yes, confidential; permissions per team or document; every answer needs a source. Those three decide most of the design.

The system is two pipelines, not one. Ingestion runs offline: read, chunk, embed, update the index. The query pipeline runs when a user asks, and has to be fast. Keeping them separate means re-indexing or trying new chunking never touches what users depend on.

## Chunking and search: where quality is won or lost

Chunking decides what one piece of retrieval is. Too small, no context. Too big, and the embedding averages three topics, matching nothing well.

What I do: split by structure first — headings, sections, paragraphs — and use fixed-size windows only when there is no structure. A small overlap keeps a cut sentence whole in the next chunk. Every chunk keeps metadata: document id, section, page, updated date, who may see it. Skip the metadata and you built a demo.

For search, embedding search is good at meaning and bad at exact words — it misses part numbers, error codes, product names, exactly what people search for at work. Keyword search (BM25) is the opposite. So most real systems run both and merge: hybrid search. Then a reranker scores the merged results against the question again. Retrieval casts a wide net, say top 50; the reranker picks the real top 5. Two stages are cheap and clearly better than one.

## Sources, honest failures, and permissions

If an answer has no source, the user cannot check it. So the model answers only from retrieved chunks and cites them, with the source text shown next to the answer. The other half is the honest failure: if nothing relevant comes back, say "I couldn't find this in the documents" instead of guessing. I learned this the hard way — a system that always answers eventually answers wrong with full confidence. That is worse than no answer.

Permissions are what every tutorial leaves out, and often the hardest part. Filter by permission during retrieval, using the list stored with each chunk — never after the answer is made. If the model never sees the chunk, it cannot leak it. And handle removal fast: deleted documents and lost access must leave the index quickly. Normal indexing can be eventual; permission removal should not be.

## Measure it, cache carefully, know your trade-offs

"It feels better" is not a test. I keep a golden set — real questions, known good answers — and measure three things: did the right chunk show up in the top k (recall@k), is the answer based on the cited chunks, and when the answer is not in the documents, does the system say so? Every thumbs-down is a new candidate. That loop makes the system improve after launch instead of slowly getting worse.

Caching needs care. Exact-question caching rarely helps — people phrase the same thing differently. Semantic caching (reuse a very similar question's answer) helps when questions repeat, like support, but a wrong match is a confident wrong answer. So: only common, verified questions, high similarity threshold, TTL from how fast documents change.

Underneath, trade-offs are speed, freshness, isolation. Reranking improves answers, slows them; streaming hides some wait, not all. Re-embedding everything is simple, expensive; incremental indexing cheaper, easier to get wrong. A shared index costs less; separate indexes isolate better, and some customers require that.

## What I took away

Treat production RAG as normal engineering, not magic. Spend the effort on data, permissions, and checking answers. The model is the easy part.
