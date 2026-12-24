---
published: false
layout: post
title: "Concurrency: The Bug That Only Happens Sometimes"
date: 2026-12-07
categories: [cs-fundamentals]
tags: [concurrency, threads, processes, locks, deadlock, fde]
description: "A counter that loses increments only sometimes: race conditions, locks, and deadlock, with a small Python experiment."
---

A race happens when the result depends on which worker gets there first. If two people edit revision 7, checking that the record is still revision 7 when writing is what stops the second save from quietly wiping out the first.

## Practice this

**Say it in 60 seconds.** I make the shared state and smallest atomic operation explicit. Within one process that's a lock or no shared mutation; across workers I need a database constraint or version check instead of pretending a Python lock protects all writers.

**Try it without the notes.** Force two workers to read the same draft version with a barrier. Run both updates and require exactly one commit with the expected version; the other returns a stale-version conflict, not a silent overwrite.

The bugs I trust least are the ones that disappear when I try to reproduce them. Two people open the same draft. One corrects a number. A background job finishes rewriting a paragraph. Both saves say “success.” The number goes back to what it was.

I used to start with “Do we need a lock?” Now I want to see both writes.

## Reduce it to a counter

Suppose two threads each add one to a shared counter 2,000 times. I expect 4,000. The interesting part fits into a single pair of increments:

```mermaid
sequenceDiagram
    participant A as Thread A
    participant C as Shared counter
    participant B as Thread B
    A->>C: read 5
    B->>C: read 5
    A->>C: write 6
    B->>C: write 6
    Note over C: Expected 7, stored 6
```

The second write is based on a value that is no longer current. Running the same loop a thousand times and getting 4,000 every time would not establish that the read and write are indivisible.

Here is the small experiment I keep around. The unlocked branch deliberately yields between the read and the write. It demonstrates a possible interleaving, not a promise that a particular Python version will interrupt a plain `+=` in the same place.

```python
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from time import sleep

def run_counter(locked):
    count = 0
    lock = Lock()

    def increment():
        nonlocal count
        for _ in range(2000):
            if locked:
                with lock:
                    count += 1
            else:
                old = count
                sleep(0)
                count = old + 1

    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(increment) for _ in range(2)]
        for job in jobs:
            job.result()
    return count

print("unlocked:", run_counter(False))  # scheduling-dependent
assert run_counter(True) == 4000
```

The lock works because both threads use the **same lock** around the whole operation. In a conventional GIL-enabled build of CPython only one thread executes Python bytecode at a time, but a multi-step business operation can still interleave. A [free-threaded build](https://docs.python.org/3/library/threading.html#gil-and-performance-considerations) changes what can run in parallel, not the need to protect that operation.

## What should a second save mean?

Back to the draft. The numbers below are a made-up trace. Assume the writer is authorized and the draft exists.

| Time | Editor | Background worker |
| --- | --- | --- |
| 0 ms | Reads revision 7, quantity 12 | Reads revision 7, quantity 12 |
| 80 ms | Corrects quantity to 21. Commits revision 8. | Still generating text about 12 units. |
| 900 ms | Sees “Saved” | Tries to write the old draft plus a new summary. |

Last writer wins would lose the correction. Updating only the summary column sounds better, but the sentence could still say “12 units.” The **input to the summary** changed. The right test is whether the generated text still describes the record I'm saving it against.

For a counter, the database can apply both increments with `SET count = count + 1`. For the draft I want the opposite: reject one of the writes. Read a snapshot, compute outside the transaction, then make the check and write one statement:

```sql
UPDATE drafts
SET summary = :summary, revision = revision + 1
WHERE workspace_id = :workspace AND id = :id
  AND revision = :seen AND state = 'draft';
```

Every change to relevant source fields must advance the revision. Affected rows: one means the edit was accepted, subject to commit. Zero means the precondition failed. The draft may be newer, already submitted, or unavailable in this workspace. Re-read through the same authorization path. Don't just fetch the latest revision number and attach it to the old summary.

If the worker wins first, the editor's save can also lose the race. Keep the user's unsaved text on screen, show the current record, and offer a merge. For frequent conflicts I'd consider a separate revision for the fields the summary actually depends on. That avoids regenerating it because somebody changed a display preference, at the cost of maintaining the dependency list.

## Force the collision instead of hoping for it

This second experiment uses two SQLite connections to a temporary database. Each reads before the barrier opens. The reads finish outside a long-lived transaction, so the exercise tests the conditional write, not an attempt to upgrade two open read transactions. The winner is deliberately unspecified.

```python
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier

def race(path):
    with closing(sqlite3.connect(path, isolation_level=None)) as db:
        db.execute("CREATE TABLE draft (id INTEGER PRIMARY KEY, rev INT, body TEXT)")
        db.execute("INSERT INTO draft VALUES (1, 7, 'original')")

    ready = Barrier(2, timeout=5)

    def save(body):
        with closing(sqlite3.connect(path, isolation_level=None)) as db:
            rev, = db.execute("SELECT rev FROM draft WHERE id=1").fetchone()
            ready.wait()
            return db.execute(
                "UPDATE draft SET body=?, rev=rev+1 WHERE id=1 AND rev=?",
                (body, rev),
            ).rowcount

    with ThreadPoolExecutor(max_workers=2) as pool:
        writes = list(pool.map(save, ["editor", "worker"]))
    assert sorted(writes) == [0, 1]
    with closing(sqlite3.connect(path)) as db:
        row = db.execute("SELECT rev, body FROM draft WHERE id=1").fetchone()
    assert row == (8, ["editor", "worker"][writes.index(1)])

with TemporaryDirectory() as directory:
    race(Path(directory) / "draft.db")
```

Remove the revision predicate **and** its bound parameter. The same schedule now permits two successful writes and revision 9. No random sleeps needed. In production I'd run this against the actual database and isolation level. For example, [PostgreSQL at Read Committed](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED) rechecks the predicate against a concurrently updated row. At stricter isolation a transaction may instead need to restart after a serialization failure.

## Three failures that look like “the second request failed”

- **Stale version:** different operations used the same snapshot. Reconcile the edit or recompute the derived result.
- **Duplicate delivery:** the same operation arrived twice. Persist a unique operation ID in the workspace and record its outcome in the same transaction as the change. Return the recorded result for a matching replay; reject reuse with a different payload. A version check alone can't tell a successful retry from an unrelated edit.
- **Deadlock:** one transaction holds A and waits for B while another holds B and waits for A. Acquire records in a consistent order, keep remote calls outside the lock, and roll back before retrying the entire eligible transaction. A timeout alone doesn't fix the ordering.

One last variation: the worker saves the draft and then sends an email. It crashes between the two. Which line of the SQL above guarantees the email arrives?

None. I'd write a pending notification alongside the draft in the same transaction. A separate sender can retry it. If the mail service accepts a message but loses its reply, avoiding a duplicate still depends on its idempotency or reconciliation support. That boundary is where I'd stop claiming “exactly once.”
