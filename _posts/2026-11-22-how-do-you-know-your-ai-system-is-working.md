---
layout: post
title: "How Do You Know Your AI System Is Working?"
date: 2026-11-22
categories: [ai-agents]
tags: [llm, evaluation, system-design, rag]
description: "How to know whether an AI system is actually working: evaluation signals, failure checks, and metrics beyond a good demo."
---

Someone asked me how I know my RAG system is actually working. My honest answer was: vibes. I had tried a few questions by hand, and the answers looked right.

That is not evidence. So I spent a week learning evaluation.

## Start with 20 golden questions, not a metric

My first mistake was reaching for metrics. Accuracy of what, against which questions? The metric is the easy part. The questions are the work.

A golden set is questions with the right answers, or at least the documents that should back each answer. Twenty is enough to start. I pulled mine from real logs, plus edge cases like questions with no answer in the documents. Those matter most: hallucinating confidently instead of saying "I don't know" is worse than simply being wrong.

Writing the set forced a decision I had never written down: what does "good" mean for each question?

## Run it on every change, not once before shipping

I had this backwards. I treated evaluation like a final exam. It is a smoke alarm — it has to keep running, because the system keeps changing. New documents, new prompts, a new model version.

So it is a loop. Collect real traffic, failures included. Label a small slice by hand. Measure on every change, and fail the change if the numbers drop — if a prompt tweak drops faithfulness by five points, it does not ship. Review failures by hand and sort them into types: retrieval misses, grounding failures, bad questions, stale documents.

Then grow the golden set from the failures. Every real failure becomes a test case, so it can never come back silently. The eval set is a memory of every mistake the system has made.

## Two scores matter most

For retrieval, recall@k comes first: is the right document in the top k results? If it is never retrieved, nothing downstream can save the answer.

For the answer, I watch faithfulness: break it into claims and check each against the sources. A claim with no support is a hallucination, even if it sounds right. Especially if it sounds right. Relevance matters too — a faithful answer can still quote an accurate paragraph that has nothing to do with the question. Exact match and ROUGE are only a smoke test; they punish good paraphrases and reward copying.

An LLM judge — a strong model grading answers against the sources and a rubric — felt circular at first. It can share the system's blind spots, and it likes long, fluent answers even when they are wrong. But human grading is slow and expensive, and I cannot rerun it on every prompt change. The judge runs the whole set in minutes, so I actually run it.

Two safeguards keep it honest: a rubric with examples of each score, and calibration — grade a small sample by hand first, and if the judge disagrees with people a lot, fix the rubric, not the system. Humans still get the last word: ten answers, two reviewers, three words — correct, grounded, helpful.

## Five numbers, and a fifteen-minute harness

In production I would watch five things: faithfulness rate, recall@k, answered versus declined, user feedback rate, and latency and cost per query. A system that never says "I don't know" is lying some of the time. And the signal is one number moving while the others stay still. Faithfulness drops but recall is fine? The generator is the problem, not retrieval.

What I built this week was smaller: ten questions and a scorer that checks for the key facts.

```python
EVAL_SET = [
    {"question": "How do I reset the QA inspection flow?",
     "expected_doc": "doc_qa_reset",
     "must_mention": ["reset", "inspection"]},
    {"question": "What is the tolerance for the alignment step?",
     "expected_doc": "doc_alignment_spec",
     "must_mention": ["0.05", "mm"]},
    # ... 8 more, including one with no answer in the docs.
]

def score_answer(answer, must_mention):
    found = [f for f in must_mention if f.lower() in answer.lower()]
    return len(found) / len(must_mention)

def run_eval(answer_fn):
    scores = []
    for case in EVAL_SET:
        score = score_answer(answer_fn(case["question"]),
                             case["must_mention"])
        scores.append(score)
        if score < 1.0:
            print(f"weak: {case['question']!r} -> {score:.2f}")
    print(f"pass rate: {sum(s == 1.0 for s in scores)}/{len(scores)}")
    print(f"mean score: {sum(scores) / len(scores):.2f}")
```

It is a stand-in, not a real judge. But once the harness exists, swapping in a better scorer is easy. My rule: run it before and after every change, and do not ship a change that makes it worse.

## What I took away

No change ships if the eval gets worse. Every failure we find becomes a test case. Vibes are not a metric.
