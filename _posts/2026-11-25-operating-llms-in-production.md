---
layout: post
title: "Operating LLMs in Production: Latency, Limits, and Retries"
date: 2026-11-25
categories: [ai-agents]
tags: [llm, production, latency, reliability]
description: "Operating LLMs in production: latency budgets, rate limits, retries, timeouts, and the boring controls that keep agents reliable."
---

The demo worked. That is the easy part.

It ran on my laptop, with one user, no rate limits, and nobody watching the clock. Production is a different job.

## An eight-second request has four different fixes

Time to first token (TTFT) is how long until the user sees anything. Time per output token (TPOT) is how fast the rest streams in. Then there is everything before the model starts: queue time and retrieval time. I log all four separately.

If TTFT is the problem, the prompt may be too long or retrieval is slow. If TPOT is the problem, the model is generating too many tokens and the answer should be shorter. If the queue is the problem, I do not have a model problem. I have a capacity problem.

Long prompts hurt twice: they cost more, and the model has to process the whole prompt before it can say anything. That is the argument for tight retrieval. Send the three passages it needs, not the twenty it might need.

## A 429 is a speed limit, not an error

Every LLM API has limits, and I will hit them. A 429 is the API telling me exactly how fast I am allowed to go. The model that clicked for me is a token bucket: it refills at a fixed rate, every request takes tokens out, and when it is empty, I wait.

So I design for the limit. Queue requests instead of firing them all at once, track usage before I hit the wall, and respect the Retry-After header. That sounds obvious. I have still done the wrong thing in code more than once.

The naive retry — try again, right away, three times — makes an overload worse. That is the thundering herd, and it is embarrassingly easy to cause. What works is exponential backoff with jitter: wait a second, then two, then four, plus a random bit so not everyone retries at the same moment. The jitter is the part I used to skip. Without it, a hundred clients that failed together retry together. Same spike, just delayed.

Some requests should not be retried at all. A 400 means my request is wrong. And the scary case is a request that went through but timed out on the way back — retrying it could double-charge something. That is why idempotency keys matter: the server can tell a retry from a new request.

## Cache, batch, and fail honestly

Not every request needs to hit the model. If users keep asking the same question, cache the answer. I kept putting this off because it felt unglamorous. It is the cheapest way to get faster and cheaper at the same time.

Batching is the same idea on the other side. Fifty small jobs mean fifty round trips; group them and the overhead drops. Great for background jobs, bad for a user waiting on a screen.

Guardrails I used to file under security; in production they are an operations topic. Graceful degradation is the plan for when the model is gone: a smaller model, a cached answer, a partial answer with a note, or just "I cannot do that right now." Users can work with unavailable. They cannot work with a spinner that never ends.

## The retry wrapper took twenty minutes

What I built this week: a wrapper that retries with backoff and jitter, logs each attempt, and gives up cleanly instead of hanging.

```python
import random
import time

def timed_call(prompt, max_retries=3, base_delay=1.0):
    attempt = 0
    while True:
        started = time.monotonic()
        try:
            answer = call_model(prompt)  # your real API call
            print(f"ok in {time.monotonic() - started:.2f}s")
            return answer
        except Exception as e:
            attempt += 1
            # Retry 429/5xx. Never retry a 400.
            retryable = "429" in str(e) or "rate limit" in str(e).lower()
            if not retryable or attempt > max_retries:
                raise
            delay = base_delay * (2 ** (attempt - 1))
            delay += random.uniform(0, delay * 0.5)  # jitter
            print(f"attempt {attempt} failed, waiting {delay:.2f}s")
            time.sleep(delay)
```

Two things stuck with me. The jitter line is one line of code, and it is the difference between a retry storm and a polite queue. And the "gave up cleanly" branch matters as much as the retry logic. A wrapper that retries forever is just a slower way to fail.

## What I took away

Measure latency in pieces, not as one number. Retry with backoff and jitter, and never retry a bad request. Cache what I can, and plan for the day the model is not there.
