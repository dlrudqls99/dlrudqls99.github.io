---
layout: post
title: "Start With the Customer: Solution Design From a Brief"
date: 2026-11-28
categories: [ai-agents]
tags: [solution-design, discovery, fde, system-design]
description: "Solution design from a customer brief: starting with the workflow and constraints before choosing models, tools, or architecture."
---

I used to start every design problem the same way: someone gives me a brief, I start drawing boxes. Database here, API there, maybe a vector store if it sounds like RAG.

It felt productive. It was backwards. A brief is a sentence someone wrote in a hurry, about a problem they feel more than they can describe. If I jump straight to architecture, I solve the sentence, not the problem — and the sentence is usually wrong in at least one important way.

I learned this the slow way. A customer "wants an AI system that reads their documents and answers questions," and I answered with an architecture before asking a single question. The architecture was fine. The answer was still wrong, because I had no idea what "works" meant to them. So now I keep a short list, and I go through it before I draw anything.

## Who is it for, and what does success look like in a number?

First: who is this for, and what do they do today? Not "the use case" in the abstract — what a person does on a Tuesday afternoon, and where it hurts. A support agent answering the same question forty times a day has a different problem from a compliance officer who needs one answer a month to be exactly right. Same brief, completely different system.

Second: what does success look like, in a number? "Faster" is not a number. "Under five seconds, correct 95% of the time, escalations cut by a third" is — and it changes the design.

If the customer cannot give a number yet, that is fine — then the first deliverable is finding the number, not building the system. I once built something technically good, and nobody could tell whether it helped, because we had never agreed on what "helped" meant.

## What constraint could kill the design, and who owns it after I leave?

Third: the constraints. Where does the data live, and can it leave that place? Who is allowed to see the answers? How much can it cost per request? What happens when the system is wrong — annoying, or a compliance incident? The answer to "can the data leave the building" can rule out half the architectures before you start. I would rather find that out in minute ten than in week six.

Fourth: who decides, and what happens after I leave? Who owns it, maintains the eval set, gets paged when it breaks? A system that only works while I am in the room is not a delivered system, no matter how clean the diagram looks.

## The answers do most of the designing

Only after those questions do I draw boxes, and the drawing gets easier. Data cannot leave the network? On-prem or VPC. Answers need citations? Retrieval is not optional. Pain is volume — hundreds of near-identical questions? Caching and a small model might beat a big model with a fancy pipeline. Pain is accuracy on rare, high-stakes questions? Spend the effort on evaluation and human review instead.

One small habit helps: write the brief back in my own words before proposing anything — "here is what I heard, here is what success looks like, here is what I am assuming." People correct you generously at this stage, much less generously after you have built the wrong thing.

To make the habit stick, I turned the list into a tiny script — each question gets an answer or "unknown", and it counts the gaps:

```python
# brief_checklist.py — discovery questions before architecture.

DISCOVERY = {
    "user": ["Who asks, and how often?",
             "What do they do today without an answer?"],
    "metric": ["What number means success?",
               "What is good enough for v1?"],
    "constraints": ["Can the data leave the network?",
                    "What if the answer is wrong?"],
    "ownership": ["Who owns this after handover?",
                  "Who gets paged when it breaks?"],
}

def report(answers):
    unknown = sum(a == "unknown" for group in answers.values() for a in group)
    print(f"{unknown} questions still unanswered.")
    print("Do not design yet. Go ask." if unknown
          else "Ready to sketch the architecture.")
```

Run it with everything "unknown" and it says the honest thing: do not design yet. Fill in a few answers — docs cannot leave the network, a wrong answer is a compliance problem — and the architecture narrows itself.

## What I took away

No box until I can write down the user, the metric, and the one constraint that matters most. I write the brief back in my own words before I propose anything. If I cannot answer those, I am still guessing.
