---
published: false
layout: post
title: "A Production RAG System, Defended: Decisions and Tradeoffs"
date: 2026-11-19
categories: [ai-agents]
tags: [rag, llm, system-design, evaluation]
description: "Defending a production RAG design decision by decision: retrieval quality, evaluation, cost, latency, and failure modes."
---

The easiest way to lose a design discussion is to say “500-token chunks and top five” before saying what failed. The settings only make sense in relation to the errors they're meant to fix.

A chunk is the passage the search index stores as one unit. If a chunk keeps a maintenance step but cuts off the warning right above it, the system can retrieve text that looks relevant and still produce the wrong answer.

## Case: the right manual exists, but search keeps missing its warning

**Fictional design-review exercise.** A support corpus mixes repair tables, multi-step procedures, and two generations of the same product. The useful answer often depends on a model identifier and a qualifier such as “only before firmware 3.2.” The team has a local embedding model, a lexical index, and a strict CPU and query-latency budget. Documents cannot leave the environment. A baseline retrieves some relevant pages but misses the exact step or shows a superseded procedure.

I would pin a document snapshot, index build, and ranking configuration to every experiment. Otherwise a refreshed manual can make a new chunking strategy look better even though nothing about the chunking improved.

```mermaid
flowchart LR
    L["Lexical candidates"] --> M["Fuse ranked lists and deduplicate"]
    V["Semantic candidates"] --> M
    M --> C["Authorized, current candidates"]
    C --> R["Optional rerank of a bounded set"]
    R --> P["Assemble evidence under token budget"]
    P --> Q["Evaluate evidence and answer separately"]
```

## Which knob would I actually turn?

| Failure | First experiment | Rejected shortcut and why |
| --- | --- | --- |
| A table row loses its column headers or a safety qualifier. | Compare fixed windows to section-aware chunks; repeat a table's headers with each bounded row group, and test parent-section expansion for short steps. | Increase every chunk size. That can recover context but increases unrelated text, duplicate evidence, and generation cost. |
| A paraphrase misses the right procedure, or a nearly identical part number wins. | Compare lexical-only with lexical plus vector. Fuse by rank instead of adding unrelated raw score scales; keep identifier matching as its own slice. | Replace keyword retrieval with embeddings. A near-neighbor can be topically close and operationally wrong. |
| Gold evidence is at candidate rank 8 but only five chunks are passed downstream. | Try a bounded reranker or adjust candidate selection; compare at the same generator context budget. | Give the generator every hit. Conflicting manual editions and duplicate chunks consume the budget without guaranteeing better answers. |

Scope authorization and revision filters to each retriever; the diagram's eligibility stage is a final invariant check, not the sole filter. If using reciprocal rank fusion, a document's contribution from a list is `1 / (c + rank)` and zero when absent. Choose candidate depth and `c` with the evaluation set; the method sidesteps score calibration, it doesn't remove the need to measure relevance.

## How I would diagnose the loss

Measure a ladder, not a single score: gold revision eligible → appears in candidates → survives reranking → survives token-budget assembly → answer cites supporting text. Log candidate and final evidence IDs with stages and revisions. A higher candidate Hit@10 tells me nothing about generation if the right chunk gets cut during assembly. For a one-gold case, success if any gold evidence appears is Hit@k; for a multi-evidence question, measure the fraction of required evidence retrieved as Recall@k and separately check all-required-evidence coverage.

Track p95 retrieval time, context tokens, and abstention on unavailable evidence. Compare paired results on the same cases. If reranking improves five paraphrases but breaks two exact part-code cases, drill into those reversals before averaging them away. A small set is enough to catch concrete regressions, not to claim universal improvement.

## Practice: one change at a time

Create four fictional chunks: `A` exact code `P-106` with firmware qualifier; `B` near-match `P-160`; `C` superseded `P-106` procedure; `D` the matching warning for a two-source question. Run the same mock questions through two ranked outputs:

| Question | Gold | Baseline top 2 | Candidate top 2 |
| --- | --- | --- | --- |
| Exact `P-106` only | A | B, A | A, B |
| Which warning applies with the procedure? | A and D | A, B | A, D |
| Source not available to caller | none | C, B | no eligible evidence |

**Pass:** explain why the first row is unchanged at Hit@2 but improves at rank 1; calculate second-row recall as `1/2 → 2/2`; exclude the third case from retrieval recall and grade abstention and evidence policy separately. Identify what changes if candidate p95 grows from 220 ms to 470 ms against a 400 ms budget. Don't roll out the slower variant as-is: reduce the candidate/rerank depth, route selectively, or improve the reranker before retesting.

[Reference: Elastic documents rank fusion and its rank-window tradeoffs.](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/reciprocal-rank-fusion)
