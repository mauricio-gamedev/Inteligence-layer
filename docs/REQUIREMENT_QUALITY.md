# Requirement Quality Analysis

The `analyze_requirement_quality` MCP tool runs before implementation planning. It accepts the same structured contract used by the other tools and returns stable finding codes, affected requirement/criterion IDs, suggested clarification questions, summary metrics, and a readiness label.

## Checks

| Finding code | Default severity | Meaning |
|---|---|---|
| `vague-language` | medium | A recognized subjective or unbounded phrase appears without a numeric target in that text, for example fast, easy, secure, stable, smooth, rápido, or fácil. |
| `criterion-not-verifiable` | medium | An acceptance criterion has neither a recognized observable outcome nor a numeric threshold. |
| `unmapped-requirement` | high for must; medium otherwise | No acceptance criterion references the requirement. |
| `invalid-criterion-reference` | high | An acceptance criterion references an unknown requirement ID. |
| `criterion-without-requirement-map` | low | An acceptance criterion is not linked to a requirement. |
| `possible-duplicate-requirements` | low | Two or more requirement statements have the same normalized subject/action after common filler and modal words are removed. |
| `possible-contradictory-requirements` | high | Two or more statements have the same normalized subject/action and opposite explicit polarity. |

## Readiness labels

- `NEEDS_REFINEMENT`: at least one high/critical finding exists. Resolve requirement coverage, invalid references, or possible contradictions before implementation.
- `REVIEW_RECOMMENDED`: only medium/low findings exist. Clarify subjective language and verify acceptance-criterion quality.
- `NO_HEURISTIC_ISSUES`: these rules found no signals. This is not proof that the contract is complete or unambiguous.

## Design boundaries

- The analyzer is deterministic and uses no external model API or paid inference.
- Phrase matching includes selected English and Portuguese terms. The suggestions are currently written in English.
- A numeric target suppresses the vague-language signal only within the same text field. It does not establish that the target is appropriate.
- Duplicate and contradiction checks are lexical heuristics, not semantic reasoning. Different wording can evade detection, and distinct requirements can be flagged as duplicates.
- The analyzer does not infer missing business context, define product priorities, or approve requirements automatically.
- Findings are advisory. A human must confirm them and may keep an item unchanged with a documented reason.

## Recommended order

1. Create or refine the project contract.
2. Run `analyze_requirement_quality`.
3. Resolve high-risk findings and clarify medium findings that affect implementation or test design.
4. Audit the implementation plan.
5. Implement on a feature branch, review the diff, execute tests, and use the evidence-based delivery gate.
