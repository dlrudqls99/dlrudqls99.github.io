---
published: false
layout: post
title: "My Notes on \"Every React Concept Explained in 12 Minutes\""
date: 2026-10-18
categories: [frontend]
tags: [react, javascript, hooks]
description: "My study notes on core React concepts: components, state, hooks, rendering, and the mental model behind everyday React code."
redirect_from:
  - "/frontend/react/react-concepts/"
---

I kept nodding at words like "reconciliation" and "hydration" without really getting them. Then a 12-minute video from Coding2GO filled in the gaps.

Start with a page the server already drew. Hydration is what makes that existing HTML interactive in the browser; reconciliation is how React figures out what to update after the data changes.

<iframe style="width:100%;aspect-ratio:16/9;height:auto" width="560" height="315" loading="lazy" src="https://www.youtube.com/embed/mOfWjc3SP6A" title="Every React Concept Explained in 12 Minutes" allowfullscreen></iframe>

Here's the example I use to check whether I actually understood it. An operator is reviewing AI-generated replies. They open ticket A, switch to B, edit the text, and then the suggestion for A arrives. **Which state is that response allowed to change?**

## One list, two ways to get the count wrong

Say the queue has 80 tickets, 12 waiting for review. One more arrives while the operator is looking at the waiting list. If I store both the visible rows and the count, I can update one and forget the other.

```jsx
function Queue({ tickets, onSelect }) {
  const [waitingOnly, setWaitingOnly] = useState(true);
  const rows = waitingOnly
    ? tickets.filter(t => t.status === "waiting")
    : tickets;

  return (
    <>
      <label>
        <input type="checkbox" checked={waitingOnly}
          onChange={e => setWaitingOnly(e.target.checked)} />
        Waiting only ({rows.length} shown)
      </label>
      {rows.map(t => (
        <button key={t.id} onClick={() => onSelect(t.id)}>
          {t.subject}
        </button>
      ))}
    </>
  );
}
```

`tickets` and `onSelect` are props. The filter belongs to this component. The visible rows and their count are derived during render. No effect, no second copy. A stable key means a new row at the top doesn't give its neighbor a different identity.

The other way to get the count wrong is to receive only page one from the server. If the API sent 20 of 80 rows, `rows.length` is a count **on this page**. To show a queue-wide total, pass the filter to the API and use the total for that same query. A correct React component can still tell a lie about the dataset.

## A response can be current and still be unwelcome

I want the operator's edit to win even if the server returns a newer suggestion for the **same** ticket. The suggestion and the editable reply need to be separate. I also want switching away and back to keep unsent edits. That rules out keeping the only copy of the draft inside a component that gets unmounted.

```jsx
function Review({ ticket }) {
  const [drafts, setDrafts] = useState({});
  const { id, revision } = ticket;
  const draft = drafts[id];

  function edit(text) {
    setDrafts(prev => ({
      ...prev,
      [id]: { text, base: prev[id]?.base ?? revision }
    }));
  }

  return (
    <>
      <textarea aria-label="My reply" value={draft?.text ?? ""}
        onChange={e => edit(e.target.value)} />
      {draft && draft.base !== revision && (
        <p role="alert">Ticket changed. Compare before approving.</p>
      )}
      <Suggestion key={JSON.stringify([id, revision])}
        id={id} revision={revision} />
    </>
  );
}
```

Keep `Review` mounted while changing the ticket prop. Only the preview below gets a fresh [component identity](https://react.dev/learn/preserving-and-resetting-state) when the ticket or revision changes. Here IDs are unique within a single workspace; switching workspaces must reset or partition that map too.

```jsx
function Suggestion({ id, revision }) {
  const [result, setResult] = useState({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    const query = new URLSearchParams({ id, revision });

    async function load() {
      try {
        const res = await fetch("/suggestions?" + query, {
          signal: controller.signal
        });
        if (!res.ok) throw new Error("Lookup failed");
        const data = await res.json();
        if (data.id !== id || data.revision !== revision ||
            typeof data.text !== "string") throw new Error("Mismatch");
        if (current) setResult({ status: "ready", text: data.text });
      } catch {
        if (current) setResult({ status: "error" });
      }
    }
    load();
    return () => { current = false; controller.abort(); };
  }, [id, revision]);

  if (result.status === "loading") return <p>Loading suggestion…</p>;
  if (result.status === "error") return <p>Suggestion unavailable.</p>;
  return <blockquote>{result.text}</blockquote>;
}
```

These snippets use `useState` and `useEffect` from React. The endpoint is a read of an existing suggestion, not a request to send the reply. [Effect cleanup](https://react.dev/reference/react/useEffect) retires the old request and asks the browser to stop it. Aborting doesn't undo work already done on the server. The preview never writes to the textarea.

The cost is that a refresh loses the drafts. That's a deliberate limit of this example. For a long review I'd save drafts on the server, scoped to the operator and workspace. On approval, send the original revision and have the server compare it atomically with the current ticket. If they differ, reject the write and show the changes. Disabling a button isn't concurrency control.

## The test I would write before adding a spinner

Use deferred promises in a fake fetch so the test chooses the order. No timers.

1. Select A at revision 7, type `call back`, then select B at revision 2 and type `refund`.
2. Resolve B, then resolve A **even if the fake received an abort**. The preview must show B, the textbox must still say `refund`, and no write request may have fired.
3. Return to A at revision 8. Expect `call back` with a conflict warning. Clear the textbox; it must stay empty when the new suggestion arrives.
4. Fail the next lookup with a 503. Editing must still work. The operator should see an unavailable suggestion, not the previous ticket's text.

## Terms I want to keep straight

- **JSX** compiles to JavaScript. A fragment groups siblings without a wrapper element. Pass event handlers as functions; `onClick={edit()}` invokes a function during render.
- **Rendering and committing** are different. React can call a component without changing the DOM. Rendering should be pure for the same props, state and context. Reconciliation doesn't make expensive filtering free.
- **Hooks** such as `useState` and `useEffect` belong at the top level of a function component or custom Hook. A ref holds a value without scheduling a render. Development Strict Mode can repeat renders and effect setup/cleanup to expose mistakes.
- **Context** lets descendants read shared values. A portal changes where DOM nodes appear without changing their React parents.
- **Suspense** needs a source that supports it. The fetch in this example handles its own loading and error states. An error boundary won't catch a rejected promise from this effect for me.
- **Server Components** run outside the browser. **Hydration** makes pre-rendered HTML interactive on the client. An app can hydrate without using Server Components.

The test that matters to me is simple: can I switch tickets while a request is in flight without having to reread every word I just typed?
