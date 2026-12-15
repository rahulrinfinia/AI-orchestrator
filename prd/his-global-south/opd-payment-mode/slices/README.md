# Slices: opd-payment-mode

PRD: [../prd.md](../prd.md) · Design: [../technical-design.md](../technical-design.md) · Audit: [../audit-2026-10-14.md](../audit-2026-10-14.md) · Status: [status.yaml](./status.yaml)

Pharmacy is out of scope (DEC-8): its billing is handled by the separate ERP integration.

Each slice is one commit on `l3-Issues-fix-v2`, independently buildable and testable. Test case IDs (`TC-N.M`) are referenced from the traceability table below.

**Standards for every slice** (technical-design §7): arrow functions for new and substantially changed code; `COMMENT ON` for new columns; calculations in the backend, not the frontend; structured `{ code, message }` errors; user-initiated errors via `showApiErrorToast`.

| Slice | Title | Stories | Depends on |
|---|---|---|---|
| [OPM-1](./slice-1.md) | Org payment mode setting | US-1 | — |
| [OPM-2](./slice-2.md) | Shared payment position | US-2, US-6 | OPM-1 |
| [OPM-3](./slice-3.md) | Payment position everywhere + receipt lock only by cashier | US-2, US-6, US-7 | OPM-2 |
| [OPM-4](./slice-4.md) | Check-in bill (same for both modes) | US-2, US-3 | OPM-1 |
| [OPM-5](./slice-5.md) | Doctor sign reuses consultation line | US-3, US-7 | OPM-3, OPM-4 |
| [OPM-6](./slice-6.md) | Render at the delivering event | US-4, US-7 | OPM-3 |
| [OPM-7](./slice-7.md) | Backend prepaid hold | US-5, US-6 | OPM-2, OPM-3 |
| [OPM-8](./slice-8.md) | End-to-end verification and CI parity | all | OPM-1…7 |

## Dependency graph

```text
OPM-1 ──► OPM-2 ──► OPM-3 ──┬──► OPM-5 ──┐
   │                        ├──► OPM-6 ──┤
   │                        └──► OPM-7 ──┼──► OPM-8
   └────► OPM-4 ──────────────► (OPM-5) ─┘
```

## Traceability

| Requirement | Findings / audit | Slices | Specs / decisions | Tests |
|---|---|---|---|---|
| Configurable mode, default prepaid | AU-10 | OPM-1 | SP-6, SP-10, DEC-1, DEC-2 | TC-1.1–1.4 |
| Payment never marks a line rendered | F-1, F-3, F-5 | OPM-2, OPM-3 | SP-1, SP-2, DEC-9 | TC-2.1–2.9, TC-3.1–3.6 |
| Payment never locks a receipt; locked receipts never change | F-11, F-12, AU-1 | OPM-3, OPM-5, OPM-6 | SP-2, DEC-12 | TC-3.7, TC-3.9, TC-5.6, TC-6.4, TC-8.7 |
| Cross-visit order paid on ordering visit | AU-2 | OPM-3 | DEC-10 | TC-3.8 |
| Visit-level "paid" | AU-4 | OPM-2, OPM-3 | DEC-11 | TC-3.5 |
| Pharmacy excluded (ERP-owned) | F-10 | OPM-2, OPM-6 | DEC-8 | TC-2.10 |
| One consultation line, same price as check-in | F-2, F-13, AU-6 | OPM-4, OPM-5 | SP-1, SP-5, SP-7 | TC-4.1–4.4, TC-5.1–5.7 |
| Rendered at delivery, re-adjudicated | F-6, AU-7 | OPM-5, OPM-6 | SP-4, SP-5, SP-8 | TC-5.1–5.2, TC-6.1–6.5 |
| Backend enforcement | F-7, AU-11, AU-12 | OPM-7 | DEC-4, SP-7, SP-9, PS-2 | TC-7.1–7.9 |
| Trigger owns money columns | F-8 | OPM-4 | SP-3, SP-8 | TC-4.3 |
| Exempt never held | — | OPM-2, OPM-3, OPM-7 | SP-6, SP-7 | TC-2.6–2.7, TC-3.3, TC-7.4–7.6 |
| POS regression guard | AU-9 | OPM-8 | SP-11 | TC-8.6 |
| No state machine change | — | all | SP-9, DEC-7 | TC-8.5 |
