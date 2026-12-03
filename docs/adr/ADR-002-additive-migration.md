# ADR-002: Additive database migration, no destructive rename

Status: Accepted (Phase 3)

Physical table names (`interview_configs`, `interview_sessions`, `interview_feedback`) are
kept. The product-alignment migration adds `profiles.target_role`,
`profiles.experience_level`, canonical feedback columns (`dimensions`, `improvements`,
`model_version`, `interview_type`), `interview_sessions.guest_token_hash`, and the
`evaluation_runs` table. A unique index enforces one feedback row per session after
de-duplication. `interview_sessions.transcript` remains the live JSONB store, normalized
through a shared helper.
