# Implementation plan: Registry verify — jurisdiction slot + Kenya blocks

**Project:** `his-global-south`  
**Type:** Frontend refactor (zero intended behaviour change for Kenya)  
**Scope:** Extract inline “Verify with HIE (Kenya)” from facility + staff dialogs into `registryVerify/`  
**Companion specs:** `facility-hie-prefill-and-verification-storage.md`, `staff-hie-professional-verify-storage.md`  
**PR file inventory (point 5 + 4 slice):** [pr-133-slice-04-platform-catalog-and-05-hie-registry-inventory.md](./pr-133-slice-04-platform-catalog-and-05-hie-registry-inventory.md)  
**Status:** Implemented

---

## 1. Problem

- Facility and professional registry verify UI is **duplicated inline** in `AddFacilityDialog.tsx` and `ClinicalStaffCredentialsEditor.tsx`.
- Both gates use `{isKenya ? … : null}` and hardcoded **“Verify with HIE (Kenya)”** copy.
- Adding UAE/IN (or a third screen) forces **copy-paste or growing `if (isKenya)`** in parent screens.
- Prefill helpers and `hie.service.ts` are already shared; **only the verify UI block** is not.

---

## 2. Solution (summary)

| Piece | Responsibility |
|-------|----------------|
| `RegistryVerifySlot` | `useJurisdiction()` → render country implementation or `null` |
| `kenya/KenyaFacilityRegistryVerify` | Current facility dashed verify block + `searchHieFacility` + `applyHieFacilityPrefill` |
| `kenya/KenyaProfessionalRegistryVerify` | Current staff dashed verify block + `searchHieProfessional` + `applyHieProfessionalPrefill` |
| Parent dialogs | Layout, form fields, Create/Save only; call `onVerified` to merge partial state |
| Backend | **No change** in this PR (optional follow-up: National ID wire + `membership` unwrap) |

Reference pattern: `src/components/preauthPayer/` (`index` + jurisdiction rules + `kenya/sha/*`).

---

## 3. User story

As a **maintainer**, when we add another country’s facility/worker registry or another master-data screen, I want **one slot** in the parent and a **new country folder**, so Kenya flows stay stable and non-Kenya stays hidden without editing dialog logic.

---

## 4. Target file tree

```text
src/components/registryVerify/
├── RegistryVerifySlot.tsx
├── registryVerify.types.ts
├── index.ts
├── kenya/
│   ├── KenyaFacilityRegistryVerify.tsx
│   ├── KenyaProfessionalRegistryVerify.tsx
│   ├── kenyaRegistryVerify.constants.ts   # UI labels only (optional)
│   └── __tests__/
│       ├── KenyaFacilityRegistryVerify.test.tsx
│       └── KenyaProfessionalRegistryVerify.test.tsx
```

**Unchanged (imported by Kenya blocks):**

- `src/components/hieVisitAuth/hie.service.ts`
- `src/pages/facilityMaster/hieFacilityPrefill.ts`
- `src/components/clinicalStaff/hieProfessionalPrefill.ts`

**Thinned:**

- `src/pages/facilityMaster/components/AddFacilityDialog.tsx`
- `src/components/clinicalStaff/ClinicalStaffCredentialsEditor.tsx`

---

## 5. API contract (slot props)

```ts
export type RegistryVerifyKind = 'facility' | 'professional';

export type RegistryVerifySlotProps =
  | {
      kind: 'facility';
      form: FacilityFormState;
      onVerified: (next: FacilityFormState) => void;
    }
  | {
      kind: 'professional';
      form: StaffQualificationInput;
      staffDisplayName?: string;
      onVerified: (next: StaffQualificationInput, meta?: { registryName?: string }) => void;
    };
```

**Dispatcher logic (v1):**

- `jurisdictionCode === 'KE'` → mount Kenya block for `kind`.
- Else → `null`.

**No** UAE/IN implementations in v1.

---

## 6. Phases

### Phase A — Foundation (types + slot, no parent change)

| # | Task |
|---|------|
| A1 | Add `registryVerify.types.ts` with `RegistryVerifyKind` and discriminated `RegistryVerifySlotProps`. |
| A2 | Implement `RegistryVerifySlot.tsx` — `useJurisdiction`, switch on `kind` + `isKenya`, render Kenya child or `null`. |
| A3 | Add `index.ts` barrel export for slot + types. |
| A4 | Unit test slot: `isKenya: true` renders child (mock Kenya); `isKenya: false` renders nothing. |

**Exit:** Slot compiles; tests green; **dialogs still use old inline UI**.

---

### Phase B — Extract Kenya facility block

| # | Task |
|---|------|
| B1 | Create `KenyaFacilityRegistryVerify.tsx` — move state (`hieIdentifierType`, `hieIdentifier`, `hieVerifying`), handlers, and JSX from `AddFacilityDialog` (Verify section + verified hint if kept in child or parent per parity). |
| B2 | Child calls `searchHieFacility`, `applyHieFacilityPrefill`, toasts — same as today. |
| B3 | Replace inline block in `AddFacilityDialog` with `<RegistryVerifySlot kind="facility" form={form} onVerified={onChange} />` (or merge via wrapper callback). |
| B4 | Remove unused imports/state from dialog. |
| B5 | Move/adapt facility HIE tests from dialog tests → `KenyaFacilityRegistryVerify.test.tsx`. Keep one thin dialog test: slot present when Kenya. |

**Exit:** Manual: Kenyatta verify (`FID-47-108521-3`) unchanged; Create still requires internal `code`.

---

### Phase C — Extract Kenya professional block

| # | Task |
|---|------|
| C1 | Create `KenyaProfessionalRegistryVerify.tsx` — move regulator/id type/number state, verify handler, name-mismatch signal to parent if needed (`onNameMismatch` or pass `staffDisplayName` and render warning inside child). |
| C2 | Replace inline block in `ClinicalStaffCredentialsEditor` with slot `kind="professional"`. |
| C3 | Relocate tests from `ClinicalStaffCredentialsEditor.hie.test.tsx` → `KenyaProfessionalRegistryVerify.test.tsx`; slim editor tests. |

**Exit:** Manual: NCK + National ID `32552555` flow unchanged (after backend National ID fix if UI still broken — see §9).

---

### Phase D — Polish (same PR or fast follow)

| # | Task |
|---|------|
| D1 | Kenya facility placeholder: `e.g. FR-10023` → `e.g. FID-47-108521-3` (Kenya file only). |
| D2 | Label: keep **“Verify with HIE (Kenya)”** inside Kenya components (not slot), so future UAE block has its own title. |
| D3 | Ensure all new functions are **arrow functions** per workspace rules. |

---

## 7. Testing

| Layer | Cases |
|-------|--------|
| `RegistryVerifySlot` | KE + facility → facility child; KE + professional → professional child; AE/IN → null |
| `KenyaFacilityRegistryVerify` | Mock `searchHieFacility`: found prefill, not found toast, empty id toast, API error |
| `KenyaProfessionalRegistryVerify` | Mock `searchHieProfessional`: KMPDC/NCK paths, name mismatch warning, not Kenya N/A via slot |
| Regression | Existing `hieFacilityPrefill.test.ts`, `hieProfessionalPrefill.test.ts` — unchanged |
| Integration | No new backend tests required |

**Commands (author):**

```bash
cd projects/his-global-south
npm run lint
npx tsc -b
npm run test -- src/components/registryVerify src/pages/facilityMaster src/components/clinicalStaff
```

---

## 8. Acceptance criteria

- [ ] Non-Kenya jurisdiction: Add Facility and Clinical Staff credentials show **no** verify block (same as today).
- [ ] Kenya: facility verify + create persists HIE fields (manual or existing API tests).
- [ ] Kenya: staff verify + save qualification persists HIE fields (manual).
- [ ] No duplicate verify JSX in `AddFacilityDialog` / `ClinicalStaffCredentialsEditor`.
- [ ] Adding a new country is documented as: new folder under `registryVerify/<code>/` + one branch in `RegistryVerifySlot`.

---

## 9. Out of scope (follow-up PRs)

| Item | Why |
|------|-----|
| Backend: map `national_id` → DHA `National ID` + unwrap `message.membership` | Needed for live nurse verify via API; separate from UI extract |
| UAE/IN registry implementations | No product spec yet |
| `StaffCredentialsPanel` / admin duplicate verify | Only if product asks |
| Hub ADR file under `docs/decisions/` | Optional after merge |

---

## 10. PR strategy

**One PR** if diff stays reviewable (~400–600 LOC move); otherwise:

1. PR1: Phase A + B (facility only)  
2. PR2: Phase C (staff)

Branch suggestion: `chore/registry-verify-jurisdiction-slot` off current feature branch or `preview`.

---

## 11. Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Subtle prefill regression | Lift code mechanically; keep existing prefill tests; snapshot key assertions from editor tests |
| `onChange` vs `onVerified` merge bugs | Slot calls `onVerified(full next form)` identical to today’s `onChange(nextForm)` |
| Name mismatch UX only on staff | Pass `staffDisplayName` into professional slot; keep warning in Kenya professional child |

---

## Approval

- [x] **Approved by:** User (implement request in chat)  
- [x] **Date:** 2026-12-02  
- [x] **Notes:** Phase A–D implemented with unit tests.