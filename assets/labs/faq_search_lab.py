"""Synthetic FAQ ingestion + lexical retrieval lab. Python 3.10+, SQLite FTS5.

Run: python assets/labs/faq_search_lab.py
The caller supplies an already-authorized tenant; this is a local lab, not an HTTP service.
"""
import re
import sqlite3
import unittest

SCHEMA = """
CREATE TABLE docs (
  tenant TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL,
  PRIMARY KEY (tenant, id)
);
CREATE TABLE checkpoints (tenant TEXT PRIMARY KEY, cursor TEXT NOT NULL);
CREATE VIRTUAL TABLE faq USING fts5(
  tenant UNINDEXED, id UNINDEXED, question, answer, source UNINDEXED
);
"""


def sync_page(db, tenant, expected_cursor, next_cursor, records):
    """One transaction on a serial writer. A retry must reload the durable cursor."""
    with db:
        row = db.execute(
            "SELECT cursor FROM checkpoints WHERE tenant=?", (tenant,)
        ).fetchone()
        if (row[0] if row else None) != expected_cursor:
            raise ValueError("stale checkpoint")
        for r in records:
            id_, version = r["id"], r["revision"]
            old = db.execute(
                "SELECT revision FROM docs WHERE tenant=? AND id=?", (tenant, id_)
            ).fetchone()
            if old and old[0] >= version:
                continue
            db.execute(
                "INSERT INTO docs VALUES (?,?,?) ON CONFLICT(tenant,id) "
                "DO UPDATE SET revision=excluded.revision", (tenant, id_, version)
            )
            db.execute("DELETE FROM faq WHERE tenant=? AND id=?", (tenant, id_))
            if not r.get("deleted"):
                db.execute(
                    "INSERT INTO faq VALUES (?,?,?,?,?)",
                    (tenant, id_, r["question"], r["answer"], r["source"])
                )
        db.execute(
            "INSERT INTO checkpoints VALUES (?,?) ON CONFLICT(tenant) "
            "DO UPDATE SET cursor=excluded.cursor", (tenant, next_cursor)
        )


def search(db, authorized_tenant, query, limit=5):
    # Normalize to lexical words only, then bind the expression as a parameter.
    # This does not provide Japanese/Korean word segmentation or semantic retrieval.
    words = re.findall(r"[^\W_]+", query[:500])[:12]
    if not words:
        return []
    expr = " OR ".join(f'"{word}"' for word in words)
    return db.execute(
        "SELECT id, answer, source FROM faq WHERE faq MATCH ? AND tenant=? "
        "ORDER BY bm25(faq), id LIMIT ?",
        (expr, authorized_tenant, max(1, min(limit, 20)))
    ).fetchall()


class LabTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(SCHEMA)
        self.row = {"id": "hours", "revision": 1, "question": "visiting hours",
                    "answer": "Until 6 pm", "source": "policy-hours"}
        sync_page(self.db, "north", None, "n1", [self.row])

    def test_scope_even_when_other_tenant_matches(self):
        sync_page(self.db, "south", None, "s1", [dict(self.row, answer="Until 8 pm")])
        self.assertEqual(search(self.db, "north", "visiting"), [
            ("hours", "Until 6 pm", "policy-hours")
        ])
        self.assertEqual(search(self.db, "missing", "visiting"), [])

    def test_replace_and_skip_duplicate_or_old_rows(self):
        newer = dict(self.row, revision=2, answer="Until 7 pm")
        sync_page(self.db, "north", "n1", "n2", [newer, newer, self.row])
        self.assertEqual(search(self.db, "north", "visiting"), [
            ("hours", "Until 7 pm", "policy-hours")
        ])

    def test_tombstone_prevents_resurrection(self):
        tombstone = {"id": "hours", "revision": 2, "deleted": True}
        sync_page(self.db, "north", "n1", "n2", [tombstone, self.row])
        self.assertEqual(search(self.db, "north", "visiting"), [])

    def test_failed_page_changes_neither_index_nor_cursor(self):
        newer = dict(self.row, revision=2, answer="Until 7 pm")
        with self.assertRaises(KeyError):
            sync_page(self.db, "north", "n1", "n2", [newer, {"id": "invalid"}])
        self.assertEqual(search(self.db, "north", "visiting")[0][1], "Until 6 pm")
        sync_page(self.db, "north", "n1", "n2", [newer])
        with self.assertRaises(ValueError):
            sync_page(self.db, "north", "n1", "n3", [self.row])

    def test_no_answer(self):
        self.assertEqual(search(self.db, "north", "parking"), [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
