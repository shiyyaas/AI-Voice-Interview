# ADR-005: AI output is untrusted until validated

Status: Accepted (Phase 2)

Every model response passes `validateCanonicalEvaluation` before persistence or rendering.
The validator rejects missing evidence, evidence that is not a verbatim transcript
substring, scores outside 1-5, non-integer scores, duplicate dimensions, and an
improvement count other than three. Invalid output is replaced by a deterministic,
evidence-grounded fallback and the rejection is logged and counted.
