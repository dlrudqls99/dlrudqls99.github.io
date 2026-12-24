---
published: false
layout: post
title: "Designing a Production RAG System"
date: 2026-11-14
categories: [ai-agents]
tags: [rag, llm, system-design, search]
description: "Designing a production RAG system: retrieval, chunking, evaluation, latency, and the tradeoffs that matter after the demo works."
redirect_from:
  - "/ai/system design/designing-a-production-rag-system/"
---

The hard part of internal-document RAG is not getting an answer. It's proving that the system used the right version of a document the caller was allowed to read.

RAG, or retrieval-augmented generation, means finding useful passages first and giving those passages to the model before it answers. In this case the passages must be both relevant and allowed for the person asking.

## Case: a shared maintenance handbook with private site addenda

**Fictional design.** Two plants share equipment manuals, but each has private procedures for its own line. Operators mostly ask for exact error-code procedures or describe a symptom in their own words. Assume 40,000 documents, modest search traffic, a 15-minute target for new revisions, and a 400 ms p95 retrieval budget. Access revocation is a separate requirement: don't keep showing a document just because the embedding pipeline hasn't caught up.

Before drawing the design I'd confirm the source of truth for permissions, what requires abstention, and whether a citation may reveal that a private document exists. I'd also ask who owns stale source material. No amount of reranking resolves two conflicting procedures without a rule about authority.

```mermaid
flowchart LR
    S["Manuals and source revisions"] --> N["Normalize, version, and split by section"]
    N --> I["Versioned search corpus"]
    U["Signed-in operator"] --> A["Search API: resolve identity and access"]
    A --> R["Filter lexical and semantic candidates"]
    I --> R
    R --> V["Recheck access, validate sources"]
    V --> G{"Authorized evidence sufficient?"}
    G -->|yes| O["Answer with versioned citations"]
    G -->|no| X["Abstain or hand off"]
```

## Decisions I would defend

| Decision | Alternative I would not start with | Evidence that would change my mind |
| --- | --- | --- |
| Keep ingestion off the serving path; each chunk records document ID, revision, section, policy key, and a versioned citation. | Fetch all sources or embed at query time. That hands the user the source system's latency and availability. | A small corpus backed by an already reliable, authorized source search that meets the budget without a duplicate index. |
| Start with exact code matching plus lexical search. Add semantic candidates for the symptom paraphrase slice when tests show lexical misses. | Semantic-only. Similar descriptions can hide one changed code or model variant. | Measured traffic contains little identifier lookup and semantic-only achieves the same exact-code and citation quality. |
| Filter candidates using a trusted identity and source policy; recheck before any snippets reach the model or response. | Let the model discard unrelated private text, or apply a top-k filter only after search. The former exposes content, the latter can starve authorized results. | A simpler physically separated index works if permissions really follow a few stable partitions; still verify each request's partition. |

### Update behavior matters more than the index brand

Keep previous and new revisions distinct. For a single revised document, ensure only the committed revision is eligible at query time: a manifest pointer or equivalent visibility mechanism must update atomically with respect to readers. For a full rebuild, backfill a second generation, verify counts and critical retrieval slices, then switch readers. Rollback to the old generation is only safe if access revocations and hard deletions still apply outside that generation.

Use document policy keys rather than copying group membership into chunks. Resolve current membership at query time or use a policy cache whose staleness matches the revocation contract. If authoritative policy is unavailable, fail closed for affected content; don't fall back to cached answers across users. Any answer cache must be scoped to the effective authorization and source revision or be limited to genuinely public content.

## What I would check first when quality drops

- **Old revision appears:** compare source revision and its visible index commit; measure freshness from source update to successful search visibility, not job start.
- **Known code ranks low:** inspect exact-field tokens, filters, each retriever's candidates, and ranking before synthesis. Track exact-code hit rate separately from paraphrase hit rate.
- **Evidence was retrieved but answer claims more:** save the references actually sent to the model, then score citation correctness and unsupported claims.
- **Timeouts or private leaks:** split queue, retrieval, policy check, and rerank latency. Track unauthorized-candidate leakage into model input or response as a hard failure, not an average. Avoid storing raw private text in routine traces.

## Practice: prove the policy boundary

Use a shared manual `manual:3` which says “E-101: inspect the sensor,” a plant-B addendum `b:2` which overrides that procedure for B, and a superseded `manual:2`. Implement `select_evidence(caller, candidates, active_revisions, policy)` for a ranked mock response.

1. Plant A sees `manual:3` only, even if the private addendum ranks first.
2. Plant B can see `b:2` and `manual:3`; answer selection prefers the plant-specific revision when both apply.
3. B's permission is revoked while the index still contains `b:2`. No title, snippet, citation, or model input includes it.
4. If only unauthorized or superseded evidence remains, return an empty authorized result and abstain. If the policy check itself fails, report that separately as an operational error.

**Pass:** all four behaviors are tested and the design still fills candidate slots with authorized hits where possible. **Follow-up:** how does your revocation guarantee change when policy is available only through an eventually consistent source?

[Reference: Elastic's filtered kNN documentation distinguishes pre-filtering inside candidate retrieval from filtering afterward.](https://www.elastic.co/docs/solutions/search/vector/knn/filtered-knn-search)
