"""Synthetic revision-bound approval and idempotent dispatch exercise.

Run: python assets/labs/approval_workflow_lab.py
The fake receiver models a documented idempotency contract; it is not a real API.
"""
import unittest
from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class Draft:
    id: str
    revision: int
    location: str
    fault: str


@dataclass(frozen=True)
class Command:
    key: str
    draft: Draft


def prepare_submit(draft: Draft, approved_revision: Optional[int]) -> Command:
    if approved_revision != draft.revision:
        raise ValueError("review required for this revision")
    if not draft.location.strip() or not draft.fault.strip():
        raise ValueError("location and fault are required")
    return Command(f"report:{draft.id}:{draft.revision}", draft)


class Receiver:
    """Represents atomic application plus key storage at a receiver."""

    def __init__(self):
        self.committed = {}

    def submit(self, command: Command, lose_response=False) -> str:
        last = self.committed.get(command.key)
        if last and last[0] != command.draft:
            raise ValueError("idempotency key reused for different payload")
        if not last:
            last = (command.draft, f"receipt-{len(self.committed) + 1}")
            self.committed[command.key] = last
        if lose_response:
            raise TimeoutError("receiver committed before response was lost")
        return last[1]


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.draft = Draft("d1", 3, "Zone B", "Pressure reading missing")

    def test_complete_approved_draft_can_submit(self):
        command = prepare_submit(self.draft, 3)
        self.assertEqual(Receiver().submit(command), "receipt-1")

    def test_stale_approval_and_missing_location_are_rejected(self):
        with self.assertRaises(ValueError):
            prepare_submit(self.draft, 2)
        with self.assertRaises(ValueError):
            prepare_submit(Draft("d1", 3, "", self.draft.fault), 3)

    def test_lost_ack_must_retry_with_same_payload_and_key(self):
        command = prepare_submit(self.draft, 3)
        receiver = Receiver()
        with self.assertRaises(TimeoutError):
            receiver.submit(command, lose_response=True)
        self.assertEqual(receiver.submit(command), "receipt-1")
        self.assertEqual(len(receiver.committed), 1)

    def test_reused_key_cannot_submit_different_payload(self):
        command = prepare_submit(self.draft, 3)
        receiver = Receiver()
        receiver.submit(command)
        changed = Draft("d1", 3, "Zone C", self.draft.fault)
        with self.assertRaises(ValueError):
            receiver.submit(Command(command.key, changed))


if __name__ == "__main__":
    unittest.main(verbosity=2)
