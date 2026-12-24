---
published: false
layout: post
title: "Operating LLMs in Production: Latency, Limits, and Retries"
date: 2026-11-25
categories: [ai-agents]
tags: [llm, production, latency, reliability]
description: "Operating LLMs in production: latency budgets, rate limits, retries, timeouts, and the boring controls that keep agents reliable."
---

A latency budget is the time you can spend on a request. If the user will wait five seconds total, the time spent in a queue comes out of the same budget as retrieval and the model call.

## Practice this

**Say it in 60 seconds.** I split the latency budget into queueing, retrieval, and model calls before optimizing. I retry only transient failures that are safe to repeat, honor a usable Retry-After within the overall deadline, and keep dependency failures visible rather than serving a made-up answer.

**Try it without the notes.** Use a fake clock and scripted responses for 429 then success, 400, and a server error after a non-idempotent write. Expect one bounded retry in the first case, none in the second, and no automatic repeat in the third.

The demo worked. That is the easy part. On my laptop there was one user, no queue, and nobody watching the clock.

Here is the version I find harder. An internal handbook assistant streams a paragraph almost immediately in a demo. At shift change, the same question takes eight seconds. The team wants to switch models. Would I?

## Where did the eight seconds go?

These are **two invented traces** for a read-only question, measured at the application boundary. The columns are consecutive spans from the same request, not a sum of percentile metrics.

| Span | Slow morning | Slow afternoon |
| --- | ---: | ---: |
| Waiting for admission | 4.10 s | 0.10 s |
| Retrieving approved passages | 0.45 s | 0.45 s |
| Sending the prompt to receiving the first token | 0.65 s | 0.65 s |
| First token to last token | 2.60 s | 6.60 s |
| Checking citations and finishing the response | 0.20 s | 0.20 s |
| Total | 8.00 s | 8.00 s |

In the morning the app sees the first token at **5.20 seconds**. In the afternoon it sees it at **1.20 seconds**. The model's first-token latency is the same. The person waiting has a very different experience. I'd also time the first useful text in the UI: a proxy can buffer a stream, and a citation check might intentionally hold it back.

For the morning trace, I'd look at the queue. For the afternoon trace, I'd count output tokens. Suppose the two answers generated 130 and 330 *additional* tokens after the first one. Both took 20 ms per additional token. Shortening the second answer might help; replacing the model on the theory that it generates tokens more slowly has no support here.

If both produced 130 additional tokens instead, the afternoon rate would be about 51 ms per token. Now I'd compare serving load, model version and provider region before touching the prompt.

## Why more workers can make the queue worse

Assume a quota of 180 requests and 120,000 tokens per minute. For this exercise each attempt consumes 2,000 quota tokens, including output. The request quota allows three calls a second on average. The token quota allows **one**. The actual provider may reserve capacity from an estimate or enforce shorter windows. I'd check its accounting before implementing a limiter.

At two questions a second for a minute, 120 questions arrive. With no burst credit and one call per question, at most 60 fit the token budget. Sixty are left over. Starting another worker cannot change that arithmetic. A second model call per question would halve the sustainable question rate again.

I'd give interactive questions their own bounded queue and pause background summaries first. If the oldest question is already too old to finish, I would return the permitted source links with a clear “summary unavailable” message. That is often more useful than a longer queue. If retrieval itself failed, there are no verified links to offer.

A cache is tempting here. I wouldn't key it by question alone. Two employees asking the same thing may be allowed to see different policies. Check authorization on every hit, include scope and document revision in the key, and invalidate on access changes. If I can't do that cheaply, I would cache a less sensitive intermediate result or skip it.

## Is there time for one more attempt?

Suppose the end-to-end deadline is six seconds. I reserve 200 ms to finish the response and require at least 800 ms for another attempt. At 4.7 seconds a 429 arrives with `Retry-After: 1`. Waiting leaves 300 ms, of which only 100 ms belongs to the model. I would stop **now**, not sleep for a second and then discover the problem.

A [429](https://www.rfc-editor.org/rfc/rfc6585.html#section-4) can include a suggested wait. It doesn't tell me the whole quota policy. The HTTP adapter should turn either form of [Retry-After](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3), seconds or an HTTP date, into a nonnegative delay. After that I use a monotonic clock for the request budget.

Here is the decision in isolation. `now` and `deadline` are readings from the same clock, in seconds. `attempt` starts at one. A return value of `None` means stop.

```python
def retry_delay(status, *, attempt, now, deadline, safe,
                retry_after=None, jitter=0.0):
    if not safe or attempt >= 3 or status not in {429, 502, 503, 504}:
        return None
    backoff = 0.25 * 2 ** (attempt - 1)
    wait = max(backoff, retry_after or 0.0) + jitter
    return wait if now + wait + 0.8 + 0.2 <= deadline else None


case = dict(attempt=1, now=4.7, deadline=6.0, safe=True)
assert retry_delay(429, retry_after=1, **case) is None
assert retry_delay(503, **case) == 0.25
assert retry_delay(400, **case) is None
assert retry_delay(503, **{**case, "safe": False}) is None
```

In the caller, sample a small nonnegative jitter for each retry. Recheck the remaining time after sleeping, pass the remaining budget minus the finish reserve to the transport, and cancel work when the caller disconnects. This function doesn't enforce a network timeout. I also want **one** owner of retries: three application attempts over three SDK attempts can send nine calls.

I treat a partial stream differently. If the reader already saw half a paragraph, silently starting over can splice two different answers together. Mark it incomplete and offer an explicit retry. For a write whose acknowledgment was lost, look up the operation by its original key before doing anything else. A fresh key would describe a second operation.

## How I'd decide whether to ship

Replay the same one-minute burst against a stub, once with the original policy and once with bounded admission. Record arrival-to-first-useful-text, completion time, expired queue entries, attempts per question and successful grounded answers **per question received**. Counting only admitted questions would let a policy look faster by rejecting most users.

Then change one thing: require every answer to be checked before any text appears. Which timing target is still honest? I'd show the reader the authorized documents as soon as they're ready, and measure the time to the first **checked** answer separately. A spinner is not a first token.
