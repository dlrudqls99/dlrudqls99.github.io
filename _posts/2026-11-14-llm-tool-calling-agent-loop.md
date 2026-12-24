---
published: false
layout: post
title: "How LLM Tool Calling Works: Building a Simple Agent Loop"
date: 2026-11-14
categories: [ai-agents]
tags: [llm, tool-calling, ai-agents, python]
description: "How LLM tool calling works in practice, with a simple agent loop that plans, calls tools, reads results, and decides what to do next."
redirect_from:
  - "/ai/agents/llm-tool-calling-agent-loop/"
---

A tool is a function the application exposes to the model, such as looking up an order. The model can request a call, but your code decides whether it has permission and which arguments are safe to use.

## Practice this

**Say it in 60 seconds.** A tool call is a request from the model, not permission to run arbitrary code. I validate the name and arguments, dispatch only allowed tools, return their result with the call ID, and cap the loop; writes get an explicit approval boundary.

**Try it without the notes.** Stub calls for a valid lookup, malformed arguments, and an unsupported tool. Assert the valid call executes once, the others never dispatch, and repeated bad calls hit the step cap.

Tool calling confused me at first because the name sounds like the model runs code. It doesn't.

The short version: the model only writes a request — "call this tool with these arguments." My code runs the tool, and my code can also say no. Once I understood that, agent frameworks stopped looking like magic. Most of them are this one loop with better packaging.

## Worked case: the return was created, but the caller timed out

*Fictional exercise. All IDs and numbers below are illustrative.*

A support agent may look up an order and prepare a return, but only a human can approve submission. A read commonly takes 400 ms; submission can outlast the caller's two-second timeout. A worker can also restart between making the request and saving its result. A useful UI must distinguish **rejected**, **pending confirmation**, and **created**; “something went wrong” invites the operator to submit again.

**Decision.** Let the model propose lookup and draft arguments. Keep submission in an application-owned state machine, not in the conversation. Approve a specific draft revision, then persist a submission intent with a stable key derived from the tenant, draft ID, and approved revision. A worker uses that same key on every safe retry. Editing the draft invalidates prior approval. A tool schema checks argument shape; authenticated tenant scope and revision checks decide permission.

```mermaid
flowchart LR
  A["Draft revision 7"] --> B["Human approves revision 7"]
  B --> C["Persist submission intent"]
  C --> D["Submit with stable key"]
  D -->|confirmed| E["Created"]
  D -->|timeout| F["Unknown: query or reconcile"]
  F -->|confirmed| E
```

**Reject:** “Retry the whole agent turn.” The model may generate a new call ID or changed arguments, and neither is a suitable business idempotency key. If the downstream does not support deduplication or lookup by reference, do not promise exactly-once creation: route an ambiguous result to reconciliation rather than automatically repeating it.

**Debug the incident.** The UI says pending, the external system has a return, and the queue shows a retry. Compare the stored intent, approved revision, downstream key, and lookup outcome. Count ambiguous submissions and duplicate business operations separately. Don't log private order contents to debug the timeline.

**15-minute drill.** Stub a downstream function that stores the first result under a key and then raises `TimeoutError`. Redeliver the same intent twice; there must be one downstream return and an eventually confirmed UI state. Now change the draft to revision 8 before processing an approval for revision 7: expect no tool call. **Senior follow-up:** replace the downstream with one that has neither lookup nor idempotency. Draw where manual reconciliation starts, who owns it, and the condition for returning the intent to the queue.

## Five steps are the whole loop

```mermaid
flowchart TD
  A["Model call"] --> B{"Tool requested?"}
  B -->|No| C["Return final answer"]
  B -->|Yes| D["Validate name, arguments and permission"]
  D --> E{"Call allowed?"}
  E -->|No| F["Return structured tool error"]
  E -->|Yes| G["Execute with timeout and record result"]
  F --> H{"Within step budget?"}
  G --> H
  H -->|Yes| A
  H -->|No| I["Stop or hand off"]
```

```text
1. Send the user's question + a list of tool definitions to the model.
2. The model either answers directly, or replies: "call tool X with these arguments."
3. My code runs the tool and gets a result.
4. Send the result back to the model.
5. The model answers using the result — or asks for another tool call.
   Repeat from 3 until there is a final answer (or a step limit hits).
```

That is really the whole thing. Frameworks add state, retries, and nicer APIs on top, but the skeleton is these five steps.

## One small tool is enough to learn it

Say the user asks: *"Who was the second person to walk on the moon?"* The model might not know, so I give it one tool:

```python
tools = [{
    "name": "wikipedia_search",
    "description": "Search Wikipedia and return the top result's summary.",
    "parameters": {
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "Search query"}
        },
        "required": ["query"],
    },
}]
```

The tool itself is just normal code. Wikipedia has a public API that needs no key:

```python
import requests

def wikipedia_search(query: str) -> str:
    resp = requests.get(
        "https://en.wikipedia.org/w/api.php",
        params={
            "action": "query",
            "list": "search",
            "srsearch": query,
            "format": "json",
        },
        headers={"User-Agent": "study-notes/1.0"},
        timeout=10,
    )
    results = resp.json()["query"]["search"]
    if not results:
        return "No results found."
    top = results[0]["title"]
    page = requests.get(
        "https://en.wikipedia.org/w/api.php",
        params={
            "action": "query",
            "prop": "extracts",
            "exintro": True,
            "explaintext": True,
            "titles": top,
            "format": "json",
        },
        headers={"User-Agent": "study-notes/1.0"},
        timeout=10,
    )
    pages = page.json()["query"]["pages"]
    return next(iter(pages.values()))["extract"]
```

And the loop. This is pseudocode, but it maps onto any provider's API:

```python
def ask(question: str, max_steps: int = 5) -> str:
    messages = [{"role": "user", "content": question}]
    for _ in range(max_steps):
        response = chat(messages, tools=tools)          # provider call
        tool_call = response.tool_calls[0] if response.tool_calls else None
        if tool_call is None:
            return response.text                        # final answer
        # validate before executing — see below
        result = run_tool(tool_call.name, tool_call.arguments)
        messages.append(response.message)
        messages.append({"role": "tool", "content": result})
    return "Stopped: too many steps."
```

## Model output is untrusted input, so check before you run anything

The arguments come from a model, so they are untrusted input, same as text from a web form. I check the tool name against a list of allowed tools and validate the argument types.

Anything with real side effects — sending mail, deleting data, paying for something — should need a human's approval, not run on its own.

## An uncapped loop just burns money

A step limit and a timeout are not optional. Models sometimes bounce between two tools forever, and an agent that never stops just burns money.

## Small, boring tools get called correctly

"Search Wikipedia and return a summary" works well. "Do research" does not.

Small tools with clear descriptions get called correctly. Vague tools get called in creative ways I did not expect.

## Without logs, you cannot tell what went wrong

Log every step: the question, the tool call, the arguments, the result, the final answer.

When an agent does something wrong, the log is the only way to tell what happened. Did the model choose the wrong tool, did the tool return junk, or was my parsing broken?

## History is cheap until the process restarts

Saving each question and answer costs almost nothing. It pays off the first time someone asks "what did it tell the user yesterday?"

In-memory storage is fine for a study project. The moment it matters, I move to a real database — everything in memory is gone when the process restarts.

## What I took away

Building the loop by hand once taught me more than reading about three frameworks.
Now I ask what a framework adds: validation, limits, logging, well-designed tools.
Sometimes the answer is "a lot." Sometimes it is "not much, but with nice docs."
