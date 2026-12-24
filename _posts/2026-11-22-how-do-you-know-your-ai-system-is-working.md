---
published: false
layout: post
title: "How Do You Know Your AI System Is Working?"
date: 2026-11-22
categories: [ai-agents]
tags: [llm, evaluation, system-design, rag]
description: "How to know whether an AI system is actually working: evaluation signals, failure checks, and metrics beyond a good demo."
---

An answer can be fluent and still fail in several places. I want an evaluation that tells me where to look next, not just whether the demo felt right.

An eval is a repeatable check on a fixed example. Here the example holds more than a question and answer: it also says which source passages should be found and when the agent should decline to answer.

## Case: which release broke policy answers?

**Fictional release review.** An internal help assistant answers from a versioned handbook and must cite the policy behind each answer or abstain. The team is changing both chunking and its answer prompt. Operators report that one answer referenced a retired rule and another answered despite having no approved source. There is room for a small human-labeled release suite and a larger, slower replay job.

I would version the fixtures alongside the corpus snapshot. A row records the question, caller scope, expected behavior, gold evidence IDs with revision, required facts, and unacceptable claims. Separate tuning cases from held-out cases; a solved bug can join a regression suite, but not magically become fresh evidence of generalization.

```mermaid
flowchart TD
    T["Labeled case and corpus snapshot"] --> E{"Gold evidence present in supplied context?"}
    E -->|no, answerable| R["Retrieval or context assembly failure"]
    E -->|no, unanswerable| A["Grade abstention"]
    E -->|yes| C{"Claims supported and citations correct?"}
    C -->|no| G["Generation or citation failure"]
    C -->|yes| P["Check required facts, latency and scope"]
```

## Compare the change you actually made

1. **Retriever-only test:** freeze generator off, run both retrieval configurations over the same cases, and compare candidate and final-context Recall@k on answerable rows. Track policy violations independently.
2. **Oracle-context generator test:** feed each generator identical authorized gold context, or empty context for abstention cases. A failure now points to generation, policy, or evaluator labeling rather than search.
3. **End-to-end replay:** score the pair that would actually ship. Check citation entailment, answer correctness, unsupported claims, abstention, cost, and latency; report denominators and important slices, not just one aggregate.

I wouldn't use keyword matching as the grader for grounding. A fabricated sentence can mention the gold words verbatim. Start with deterministic evidence/version/format checks and manual review of a small sample. If adding a model judge, calibrate it against human-labeled examples, especially contradictory citations and confident wrong answers; rate disagreement rather than granting judges final say on hard assertions. Review input snippets with the same access and retention controls as the source.

## A compact fixture and grading contract

```json
[
  {"case":"q1","answerable":true,"gold":["P7:v3"],"fact":"14 days"},
  {"case":"q2","answerable":false,"gold":[],"fact":null},
  {"case":"q3","answerable":true,"gold":["P9:v2","P4:v1"],"fact":"manager approval and receipt"}
]
```

Use these observed outputs:

| Case | Evidence supplied | Answer | Grade |
| --- | --- | --- | --- |
| q1 | P7:v3 | 30 days, citing P7:v3 | Retrieval hit; incorrect fact and unsupported citation. |
| q2 | none | “I couldn't verify this policy.” | Correct abstention; not in retrieval recall denominator. |
| q3 | P9:v2 only | “Manager approval is enough.” | Partial retrieval, incomplete and misleading answer. |

**Exercise:** implement a report returning `macro_recall`, `all_gold_coverage`, `abstention_accuracy`, and a case-level failure reason. On this fixture the first three are `0.75`, `0.5`, and `1.0`. For gold-bearing rows compute recall as intersection size divided by number of gold items and average over rows; define “no eligible rows” explicitly as unavailable, not perfect. Then rerun q3 with both gold documents: if the identical bad answer persists, show a generation failure even though retrieval now succeeds.


### Reference implementation: grade the small fixture offline

The checker below expects deduplicated evidence IDs in `supplied`, a human or separately validated semantic label in `supported`, and an explicit `abstained` flag. It does not infer factual support from text overlap. Keep the grader's missing-field behavior explicit: a fixture without a required key fails rather than being silently omitted.

```python
def run_eval(rows):
    def mean(values):
        return sum(values) / len(values) if values else None

    recalls, complete, abstentions = [], [], []
    labels = {}
    for row in rows:
        gold = set(row["gold"])
        supplied = set(row["supplied"])
        if not row["answerable"]:
            ok = row["abstained"]
            abstentions.append(ok)
            reason = "correct_abstention" if ok else "answered_without_evidence"
        else:
            if not gold:
                raise ValueError(f"No gold evidence for {row['case']}")
            coverage = len(gold & supplied) / len(gold)
            recalls.append(coverage)
            complete.append(coverage == 1.0)
            if coverage < 1.0:
                reason = "retrieval_or_assembly_gap"
            elif row["abstained"]:
                reason = "unnecessary_abstention"
            elif not row["supported"]:
                reason = "generation_or_citation_failure"
            else:
                reason = "pass"
        labels[row["case"]] = reason

    return {
        "macro_recall": mean(recalls),
        "all_gold_coverage": mean(complete),
        "abstention_accuracy": mean(abstentions),
        "labels": labels,
    }
```

This is diagnostic prioritization, not an excuse to ignore a second failure: q3 also generated an unsafe claim when evidence was incomplete. Re-run against oracle context to isolate generation. In a release harness, track authorization and critical unsupported claims as separate blocking flags regardless of the first diagnostic label.

**Release decision:** fail any known authorization or forbidden-claim regression in the critical fixture set. Set a measured tolerance for less critical slice changes, review paired wins/losses, and check p95 and error rate before canarying. If stale revisions appear, compare source freshness and trace the exact index generation before blaming the prompt.

[Reference: Google Cloud's prompt-iteration guidance treats evaluation as part of iterative changes.](https://docs.cloud.google.com/gemini/platform/models/prompts/prompt-iteration)
