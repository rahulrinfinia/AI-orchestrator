# CE-2: Resolver alignment — department before PMF, shared with check-in bill

## Purpose

Ensure **receipt** and **estimate** use identical consultation resolution; stop mapped departments from losing to **PMF-12-001**.

## User stories

US-5, US-6, US-1, US-4

## Scope

### Backend

- `resolveConsultationFee` in `handlers.ts`:
  - If `departmentId` provided and dept has mapped service for category → use result even when documenting fallback path; **do not** jump to PMF when map exists but price 0 — return unpriced with correct `serviceCode` / catalog id
  - Reorder step 3 fallback: only when **no dept** or **no default_*_service_id** for category
  - Extract shared `resolveConsultationEstimate()` wrapper (AD-1) used by payerCatalog + handlers
- `visit.checked_in` subscriber: pass same `departmentId` resolution as estimate (already passes `matchedDeptId` — verify category follow-up flags align)
- Move insured default code list to **RCM constants** or billing policy config (no React hardcoding)
- Tests: `department-service-mapping.test.ts` + new cases SHA + ENT → not PMF

### Out of scope

- Frontend display (CE-3/4)
- Patient estimate endpoint (CE-5)

## Acceptance criteria

- [ ] Integration: check-in with SHA patient + ENT dept → receipt `service_code` = ENT-Consult (when mapped + priced)
- [ ] Estimate API and handler share one wrapper function (grep duplicate logic removed)
- [ ] No `PMF-12-001` as first insured fallback when dept map succeeded

## Dependencies

CE-1 merged (response shape can land together if same PR — prefer CE-1 then CE-2)

## Modules

`rcm/shared/handlers.ts`, `payerCatalog.service.ts`, tests under `platform/__tests__`, integration frontdesk/billing
