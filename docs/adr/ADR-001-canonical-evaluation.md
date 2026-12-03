# ADR-001: Canonical evaluation is 1-5 with evidence

Status: Accepted (Phase 2)

The evaluator returns five dimensions (`technical_accuracy`, `structure`, `relevance`,
`communication`, `confidence`), each scored as an integer from 1 to 5 with a justification,
a verbatim evidence quote capped at 40 words, and one improvement. `overall_score` is the
weighted mean of the dimensions using the weights for the interview type. Legacy 0-100
fields are derived from the canonical scores for existing charts and history; they are not
the source of truth.
