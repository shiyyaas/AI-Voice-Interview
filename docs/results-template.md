# Evaluation Results Chapter Template

## Study setup

- Answers: 20 fixed transcripts covering technical, behavioral, and mixed interviews.
- Runs: 10 evaluations per answer.
- Evaluator: canonical rubric with deterministic fallback; model version recorded.
- Human ratings: one independent rater per answer on the same 1-5 scale.

## Consistency

| Dimension | Mean | Std. dev. | Min | Max |
| --- | ---: | ---: | ---: | ---: |
| Technical accuracy | TBD | TBD | TBD | TBD |
| Structure | TBD | TBD | TBD | TBD |
| Relevance | TBD | TBD | TBD | TBD |
| Communication | TBD | TBD | TBD | TBD |
| Confidence | TBD | TBD | TBD | TBD |
| Weighted overall | TBD | TBD | TBD | TBD |

Interpretation: lower standard deviation means the evaluator is more stable across repeated
runs. Report any dimension with a standard deviation above 0.5 as a reliability concern.

## Human agreement

| Metric | Value | Interpretation |
| --- | ---: | --- |
| Answers compared | TBD | |
| Cohen's kappa | TBD | Slight / fair / moderate / substantial / almost perfect |
| ICC(2,1) | TBD | Absolute agreement on continuous scores |
| Observed agreement | TBD | Exact rounded-score matches |

## Validity and evidence coverage

- Schema validity: TBD% of runs contained all five dimensions.
- Evidence coverage: TBD% of dimensions contained a non-empty verbatim quote.
- Fallback rate: TBD% of evaluations used the deterministic fallback.

## Threats to validity

- Single-rater agreement limits generalizability.
- Fixed answers may not represent live interview distribution.
- Deterministic fallback is stable by construction; live model variance should be reported
  separately when credentials are available.

## Reproduction

```bash
npm run study
cp study/human-ratings.template.csv study-output/human-ratings.csv
# fill in human_score (1-5) for each answer
npm run agreement
```
