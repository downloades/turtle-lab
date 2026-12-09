import time
import uuid
from typing import Dict, Optional, Tuple
from dataclasses import dataclass, field

@dataclass
class PendingLoginTicket:
    ticket_id: str
    student_id: int
    student_number: str
    student_name: str
    attempt_ip: str
    attempt_uuid: str
    created_at: float
    expires_at: float
    status: str = "pending"  # "pending", "approved", "rejected", "timeout", "cancelled"
    session_token: Optional[str] = None
    student_out_dict: Optional[dict] = None

class PendingLoginManager:
    def __init__(self):
        self._tickets: Dict[str, PendingLoginTicket] = {}

    def cleanup(self):
        now = time.time()
        expired_ids = [tid for tid, t in self._tickets.items() if now > t.expires_at + 60.0]
        for tid in expired_ids:
            self._tickets.pop(tid, None)

    def create_ticket(
        self,
        student_id: int,
        student_number: str,
        student_name: str,
        attempt_ip: str,
        attempt_uuid: str,
        timeout_seconds: float = 30.0
    ) -> PendingLoginTicket:
        self.cleanup()
        # Cancel any previous pending tickets for this student
        for t in list(self._tickets.values()):
            if t.student_id == student_id and t.status == "pending":
                t.status = "cancelled"

        ticket_id = f"tkt_{uuid.uuid4().hex[:12]}"
        now = time.time()
        ticket = PendingLoginTicket(
            ticket_id=ticket_id,
            student_id=student_id,
            student_number=student_number,
            student_name=student_name,
            attempt_ip=attempt_ip,
            attempt_uuid=attempt_uuid,
            created_at=now,
            expires_at=now + timeout_seconds,
            status="pending"
        )
        self._tickets[ticket_id] = ticket
        return ticket

    def get_ticket(self, ticket_id: str) -> Optional[PendingLoginTicket]:
        self.cleanup()
        ticket = self._tickets.get(ticket_id)
        if not ticket:
            return None
        if ticket.status == "pending" and time.time() > ticket.expires_at:
            ticket.status = "timeout"
        return ticket

    def resolve_ticket(
        self,
        ticket_id: str,
        status: str,
        session_token: Optional[str] = None,
        student_out_dict: Optional[dict] = None
    ) -> Optional[PendingLoginTicket]:
        ticket = self.get_ticket(ticket_id)
        if not ticket:
            return None
        if ticket.status != "pending":
            return ticket
        ticket.status = status
        ticket.session_token = session_token
        ticket.student_out_dict = student_out_dict
        return ticket

pending_login_mgr = PendingLoginManager()
