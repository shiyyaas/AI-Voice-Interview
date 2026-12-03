# ADR-008: Rename the product to InterviewLoop

## Status

Accepted.

## Context

The Phase-1 prototype shipped as **VocalPrep**. `PRODUCT.md` now describes a broader
product, **InterviewLoop**, whose promise is evidence-grounded, consistency-validated
feedback rather than voice practice alone. The old name appears in the README, page
metadata, the navbar, and the marketing footer, which confuses reviewers and users.

## Decision

Use **InterviewLoop** as the user-facing brand everywhere:

- page metadata, navbar, marketing footer, and exported portfolios
- README and ADRs
- new local-storage keys (the legacy `vocalprep_guest_sessions` key is read once and
  migrated; it is not deleted so users do not lose history)

Internal identifiers that are expensive to rename (package name, repository slug, legacy
API aliases) keep their existing names. They are implementation details, not the brand.

## Consequences

- Users see one consistent product name.
- Existing guest history survives the rename through the storage migration.
- Legacy API routes remain available while clients move to `/api/interviews/*`.
