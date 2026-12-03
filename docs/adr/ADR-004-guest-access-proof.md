# ADR-004: Guest access must be proven

Status: Accepted (Phase 1)

Guest mode remains a first-class flow. `POST /api/interview/create` issues an opaque
`guest_token` and stores only its SHA-256 hash on the session. `start` and `evaluate`
require the token for sessions whose `user_id` is null. `null === null` is never treated
as ownership. Authenticated sessions require a matching `auth.uid()`.
