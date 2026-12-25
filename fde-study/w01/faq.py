faqs = {}
seen = set()
index_updates = []

def ingest(faq_id, text, request_id):
    # Stop before changing state if this request was already processed.
    if request_id in seen:
        return

    seen.add(request_id)
    index_updates.append(text)
    faqs[faq_id] = text

ingest('FAQ-001', 'Open at 9', 'REQ-123')
ingest('FAQ-001', 'Open at 9', 'REQ-123')
assert len(index_updates) == 1

ingest('FAQ-001', 'Open at 10', 'REQ-456')
assert faqs['FAQ-001'] == 'Open at 10'
assert len(index_updates) == 2

print('All tests passed!')
