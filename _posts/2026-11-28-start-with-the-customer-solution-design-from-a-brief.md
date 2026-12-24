---
published: false
layout: post
title: "Start With the Customer: Solution Design From a Brief"
date: 2026-11-28
categories: [ai-agents]
tags: [solution-design, discovery, fde, system-design]
description: "Solution design from a customer brief: starting with the workflow and constraints before choosing models, tools, or architecture."
---

An acceptance test is a real situation the customer can use to decide whether the workflow is ready. For a report assistant, ‘an incomplete draft cannot be submitted’ is something an engineer can actually try.

## Practice this

**Say it in 60 seconds.** I start with who does the task today, where it fails, and who owns the result after launch. Then I pick one measurable outcome and a guardrail so the proposed workflow can be accepted or rejected without debating which model sounds better.

**Try it without the notes.** For a defect-report assistant, define one success measure, one guardrail, and an acceptance test owned by an engineer. A draft missing a required field must not be submitted even if it would improve throughput.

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

```mermaid
flowchart LR
  A["Who does the work today?"] --> B["What should improve?"]
  B --> C["What must never happen?"]
  C --> D["Who owns the outcome?"]
  D --> E["Smallest testable workflow"]
```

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

## Worked case: draft a field report without taking over submission

**Scenario.** A service team wants technicians to dictate a fault report. Asset lookup is read-only and sometimes unavailable; a missing location blocks submission; engineers must approve every report. The rollout begins at one site. The example is fictional.

**First release.** Accept free text, extract candidate fields, show what is missing, and allow the technician to finish manually. Validate required fields and their provenance outside the model. Keep lookup advisory. Submit only the exact revision a person approved. This improves the current workflow without granting authority to the agent or waiting for a full backend replacement.

| Case | Expected acceptance result |
| --- | --- |
| Technician supplies fault and location; lookup is available. | Draft shows the source of the matched asset and remains editable. |
| Lookup times out after useful fields were extracted. | The fields survive, lookup is visibly pending or unavailable, and the technician can correct the asset manually. |
| Technician edits the draft after review. | Approval is invalid for the new revision. The reviewer sees what changed. |
| Submission returns a timeout after the service might have committed. | Keep the same submission key and reconcile with the external system; don't generate a new key and send a duplicate. |

**Prove the tradeoff.** Compare median active time to a reviewable draft and the rate of reviewer corrections against the old workflow. Track incomplete submissions and unapproved submissions as guardrails. Don't infer a win from shorter time when people spend longer fixing drafts. Ask who monitors fallback volume and who can disable the automated draft path at the pilot site.

**Build it locally:** [Download the approval and retry lab]({{ '/assets/labs/approval_workflow_lab.py' | relative_url }}). Run its tests, then add a durable command table. In production, authorize the reviewer and atomically persist the approved payload plus its operation key; a stale read of approval must not race with edits. The receiver in this lab simulates idempotency; without that contract, use reconciliation instead of blind retry.

**Senior drill.** Write a one-page rollout decision. Include the status words users see, a stop condition, the owner for rollback, and which question you will not answer until you measure the existing workflow. Defend why you did *not* automate submission first.

## What I took away

No box until I can write down the user, the metric, and the one constraint that matters most. I write the brief back in my own words before I propose anything. If I cannot answer those, I am still guessing.
