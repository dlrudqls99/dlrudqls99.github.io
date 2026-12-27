# Reference extension for W01: sequential, in-memory simulation.
# shortcut: no persistence or atomic transactions; add those before concurrent or durable ingestion.
seen = set()
states = {}
search_index = {}
index_updates = []

def ingest(faq_id, request_id, version, text=None, deleted=False):
    if request_id in seen:
        return "duplicate"

    current = states.get(faq_id)
    if current is not None and version <= current["version"]:
        return "stale"

    if deleted:
        search_index.pop(faq_id, None)
    else:
        search_index[faq_id] = text

    # Retain the latest version even when searchable content is deleted.
    states[faq_id] = {"version": version, "deleted": deleted}
    index_updates.append((faq_id, version))
    seen.add(request_id)
    return "applied"


# 1. A newer version arrives first.
assert ingest("FAQ-001", "r2", 2, "Open at 10") == "applied"
assert search_index["FAQ-001"] == "Open at 10"

# 2. A retry with the same request ID has no effect.
assert ingest("FAQ-001", "r2", 2, "Open at 10") == "duplicate"
assert len(index_updates) == 1

# 3. A delayed first arrival is stale even with a new request ID.
assert ingest("FAQ-001", "r1", 1, "Open at 9") == "stale"
assert search_index["FAQ-001"] == "Open at 10"
assert len(index_updates) == 1

# 4. A different request with the same version cannot overwrite it.
assert ingest("FAQ-001", "r2b", 2, "Different text") == "stale"
assert search_index["FAQ-001"] == "Open at 10"

# 5. Delete the searchable document but preserve its latest version.
assert ingest("FAQ-001", "r3", 3, deleted=True) == "applied"
assert "FAQ-001" not in search_index
assert states["FAQ-001"] == {"version": 3, "deleted": True}

# 6. Replay of an earlier revision cannot resurrect it.
assert ingest("FAQ-001", "r4", 2, "Open at 10") == "stale"
assert "FAQ-001" not in search_index
assert len(index_updates) == 2

print("All 6 scenario checks passed!")
