# S3 — Contract Definitions, Schemas & Prompts

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S1 |
| **Goal** | Define backend TypeScript types, Fastify route validation schemas, and LLM prompt templates |

## Scope
- Create `backend/src/modules/clinical/ambient/ambient.types.ts` (status enums including `'superseded'`, DTOs, `DiarizedSegment`).
- Create `backend/src/modules/clinical/ambient/ambient.schema.ts` (Fastify route validation schemas; client sends only `{ encounterId, consentGiven }`).
- Create `backend/src/modules/clinical/ambient/prompts/soap.v1.ts` (enforcing `"isNotDiscussed": true`, `"content": null`, and `allergyWarnings: string[]`).
- Create `backend/src/modules/clinical/ambient/prompts/labeling.v1.ts` (Doctor/Patient/Unknown speaker classification).

## Safety & Invariants
- Types and schemas only. No runtime modifications to existing endpoints.

## Acceptance
- [ ] `npx tsc --noEmit` passes with 0 errors across backend.

## Rollback
- Delete the created files in `backend/src/modules/clinical/ambient/`.
