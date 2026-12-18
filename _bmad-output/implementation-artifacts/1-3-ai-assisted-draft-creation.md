---
baseline_commit: 164dc6bd7ba3821affcdf6a31fe0625d5efc703f
story_key: 1-3-ai-assisted-draft-creation
created: 2026-07-02
---

# Story 1.3: AI-Assisted Draft Creation

Status: review

## Story

As a user,
I want to create a draft from uploaded files, pasted text, or manual input,
so that 阿福 can help structure my health event before I confirm it.

## Acceptance Criteria

1. Given I am logged in and start creating a record, when I upload an image, upload a report, paste text, or choose manual entry, then a server-owned draft is created only after purpose-specific sensitive-processing consent is recorded, and manual entry remains available when OCR or AI is unavailable.
2. Given the input includes a check report, when the draft needs report information, then the existing report analysis is reused through `reportId`, the report ownership is checked for the authenticated user, and the medical-record flow does not duplicate report parsing, indicator extraction, anomaly rules, or report AI analysis.
3. Given AI or fallback logic suggests a health event type, when the draft form is shown, then the type is constrained to `symptom | visit | medication | report | ai_summary`, and the user can change the suggested type before the later confirm-save step.
4. Given structured fields can be recognized, when the draft is shown, then it includes recognized title, type, time, main issue, symptoms, diagnosis, medication, linked report, AI summary, AI tags, and consultation reference notes where available, and the page clearly warns that AI整理 is辅助 and requires user confirmation.
5. Given a draft is not yet confirmed, when list, detail, chat, profile, or staff-summary paths read medical-record data, then the draft is never exposed as a confirmed fact and cannot feed profile, chat context, or staff summaries.

## Tasks / Subtasks

- [x] Extend draft and consent model contracts (AC: 1, 3, 4, 5)
  - [x] Expand `MedicalRecordDraft` in `acp-gateway/src/services/medical-record.model.ts` beyond the current id/user/source/status shell to include source metadata, suggested structured fields, linked report ids, AI summary/tags, consultation reference notes, fields needing confirmation, source labels, consent evidence, and timestamps.
  - [x] Keep `HealthEventRecord` as the source of truth for user-confirmed records. Do not save a draft as a confirmed `HealthEventRecord` in this story.
  - [x] Add DTOs for draft creation/detail responses that omit `userId`, storage paths, raw auth details, and unauthorized report content.
  - [x] Keep event type validation centralized against the existing union: `symptom`, `visit`, `medication`, `report`, `ai_summary`.

- [x] Add server-side consent and draft persistence behind services (AC: 1, 5)
  - [x] Add a service-owned consent path that records purpose, scope, authenticated user id, timestamp, and optional expiry/revocation fields before OCR/AI整理/draft creation.
  - [x] Add draft storage behind service methods. Prefer a separate private draft store such as `acp-gateway/uploads/medical-records/medical-record-drafts.json`, or a backward-compatible versioned store if reshaping the existing records store is necessary.
  - [x] Preserve the Story 1.2 record store behavior: current `medical-records.json` array loading, safe writes, rollback on persistence failure, owner filtering, deleted exclusion, and DTOs without `userId`.
  - [x] Add ownership-safe draft APIs such as `createDraftForUser`, `getDraftForUser`, and test helpers with configurable temp store paths.
  - [x] Ensure list/detail/profile/chat/staff eligibility continues to treat unconfirmed drafts as ineligible for downstream use.

- [x] Implement AI-assisted draft generation with deterministic fallback (AC: 1, 3, 4)
  - [x] Add `acp-gateway/src/services/medical-record-ai.service.ts` for source-to-draft extraction and type suggestion. Routes must not contain prompt, parsing, or draft-shaping logic.
  - [x] For pasted text and manual fields, generate a best-effort draft without requiring an AI provider. Preserve user-entered facts as user-sourced fields.
  - [x] For AI output, validate and normalize every field before persistence. Invalid event types must fall back to a safe allowed type and be marked for user confirmation.
  - [x] Mark low-confidence or inferred fields in `fieldsNeedingConfirmation` and `sourceLabels`; AI-generated summary/tags must not be presented as doctor diagnosis.
  - [x] If AI/OCR fails, return a usable manual draft shell with the original user text/manual fields preserved and an actionable Chinese message. Do not fail the whole creation path when manual input is available.

- [x] Reuse report analysis by `reportId` only (AC: 2, 4)
  - [x] When source type is `report`, require `reportId`, call existing `reportService.getReport(reportId)`, and verify `report.userId === req.auth.userId` before using any report-derived information.
  - [x] Store only `linkedReportIds` and any bounded display summary needed for the draft. The existing `report.service` and `report.model` remain the source of truth for parsed indicators, extracted text, anomaly flags, recommendations, and report AI analysis.
  - [x] Do not copy report indicator extraction, anomaly rules, or `report.service` parsing code into `medical-record-ai.service.ts`.
  - [x] If the user uploads a check report from the create page, use the existing `/acp/report/upload` flow to obtain `reportId`, then create the medical-record draft from that id.

- [x] Add protected medical-record draft routes (AC: 1, 2, 5)
  - [x] Keep `router.use(requireAuth)` and `Cache-Control: no-store` for all `/acp/medical-records` user routes.
  - [x] Add a consent endpoint, for example `POST /acp/medical-records/consents`, that uses `req.auth.userId` only and returns a server-generated `consentId`.
  - [x] Add `POST /acp/medical-records/drafts` for JSON sources: `manual`, `text`, and `report`. It must reject missing/invalid consent before doing sensitive processing.
  - [x] Add `GET /acp/medical-records/drafts/:draftId` or equivalent if the create page needs reload-safe draft display; it must return generic not-found for missing, deleted, expired, or other-user drafts.
  - [x] If adding an upload endpoint for non-report images, scope it to draft source capture/OCR only. Check-report uploads must still go through existing report analysis to avoid duplicate report parsing.
  - [x] If using `multer` for draft uploads, validate consent in middleware before the file is stored or parsed. Do not write sensitive files to disk and then discover consent is missing.
  - [x] Do not accept `userId` from query/body. Do not return another user's draft/report existence or content.

- [x] Build the H5 create/draft experience (AC: 1, 3, 4)
  - [x] Update `pages/medical-records/index.html`: replace the disabled create button with a link/action to the create page while preserving the existing list fetch contract.
  - [x] Add a page such as `pages/medical-records/create.html` using `/styles/common.css`, `zh-CN`, mobile-first layout, and `window.AcpAuth`.
  - [x] Provide four entry modes: upload check report, upload image/photo, paste text, and manual entry. Manual entry must remain visible and usable if upload, OCR, or AI整理 fails.
  - [x] Show a purpose/scope consent panel before calling draft/OCR/AI endpoints. Page copy alone is not enough; the page must record server-side consent before draft creation.
  - [x] If the create page uploads a check report through `/acp/report/upload`, record the medical-record sensitive-processing consent before starting that upload, because the upload triggers report analysis on health data.
  - [x] Show an editable draft form with type select, title, occurrence time, main issue, symptoms, diagnosis, medications, linked report, AI summary, tags, and consultation reference notes where present.
  - [x] Show Chinese warning copy equivalent to "AI 整理结果仅供辅助，请确认后保存". The confirm-save action itself belongs to Story 1.4, so do not create confirmed records here.
  - [x] Update `scripts/build-cloudflare-worker.mjs` for any new static page and regenerate `cloudflare/worker.generated.mjs`; do not hand-edit the generated worker.

- [x] Add focused tests and verification (AC: 1-5)
  - [x] Service tests: consent gating, consent user/purpose binding, manual/text draft fallback, allowed type normalization, low-confidence confirmation flags, draft DTO without `userId`, and "no confirmed record created" behavior.
  - [x] Report reuse tests: owned report id creates a linked draft; other-user or missing report returns a generic failure without leaking report title/content/user id; no duplicated anomaly parsing is invoked from medical-record code.
  - [x] Route tests: auth required, no-store headers, missing consent rejection, valid consent plus draft creation, draft read ownership, and no query/body `userId` trust.
  - [x] Page tests: unauthenticated redirect still happens before sensitive requests, consent is posted before draft creation, manual mode is usable without AI/upload, warning text is present, and type options are constrained.
  - [x] Worker packaging tests: new create page route and aliases are listed in `scripts/build-cloudflare-worker.mjs`.
  - [x] Run from `acp-gateway/`: `npm run build` and `npm test`. `npm run lint` is currently blocked by missing ESLint config and should be noted if checked.

## Dev Notes

### Current Project State

- Active scope is the main ahfu2 health assistant app: `acp-gateway/`, `pages/`, `scripts/`, and `_bmad-output/`. Do not use `ai-job-gitee` patterns.
- Story 1.1 created the 病历 entry/list page and Worker packaging. The list page currently uses `window.AcpAuth.fetchWithAuth('/acp/medical-records')`, redirects unauthenticated H5 users, and has a disabled "新增病历即将开放" button.
- Story 1.2 created `HealthEventRecord`, a minimal `MedicalRecordDraft` concept, JSON-backed service-owned persistence, ownership-safe list/detail reads, and `GET /acp/medical-records/:recordId`.
- `medical-record.service.ts` currently persists only `HealthEventRecord[]` to an ignored runtime path under `acp-gateway/uploads/medical-records/medical-records.json`. Draft and consent persistence do not exist yet.
- `medical-record.route.ts` currently exposes only authenticated list and detail GET routes. It already applies `Cache-Control: no-store` and `requireAuth`; preserve that middleware behavior.
- `report.route.ts` already requires auth, uploads/analyzes reports through `/acp/report/upload`, fetches reports through `/acp/report/:reportId`, and blocks authenticated users from reading another user's report.
- Existing report parsing includes PDF/image extraction, indicator parsing, anomaly rules, AI analysis, and existing report-profile side effects. Story 1.3 must link to this through `reportId`; it must not fork that logic or add medical-record profile contribution.
- Worktree contains many unrelated dirty and untracked files. Preserve unrelated user changes. Do not hand-edit generated/runtime output except regenerated Worker output when required.

### Architecture Constraints

- Follow the layered route-service-static-page pattern: pages in `pages/medical-records/*`, browser auth in `scripts/auth-client.js`, routes in `acp-gateway/src/routes`, domain/persistence/AI draft behavior in `acp-gateway/src/services`.
- The dedicated API boundary is `/acp/medical-records`. Do not fold this flow into `report.route.ts`, `health.route.ts`, or `opencode-agent.service.ts`.
- Drafts, authorizations, access logs, tombstones, and confirmed records are separate concepts. A draft can be visible to its owner but cannot be used as confirmed medical history.
- Purpose-specific consent must be server-side state before create/OCR/AI整理. Client-side checkbox state alone is insufficient.
- Medical-record user routes must derive identity from `req.auth.userId`; unauthenticated ACP `context.userId`, query `userId`, and body `userId` must not load or mutate sensitive medical records.
- H5 pages must use absolute assets such as `/styles/common.css` and `/scripts/auth-client.js`; page scripts should consume `window.AcpAuth` instead of duplicating token parsing.
- Static pages that need Cloudflare Worker delivery must be added to `scripts/build-cloudflare-worker.mjs`, then `node scripts/build-cloudflare-worker.mjs` should regenerate `cloudflare/worker.generated.mjs`.

### Suggested API Shape

Consent:

```http
POST /acp/medical-records/consents
Authorization: Bearer <token>
Content-Type: application/json
```

```json
{
  "purpose": "medical_record_draft",
  "scope": ["create", "ocr", "ai整理"],
  "noticeVersion": "2026-07-02"
}
```

Draft creation:

```http
POST /acp/medical-records/drafts
Authorization: Bearer <token>
Content-Type: application/json
```

```json
{
  "consentId": "mrc_example",
  "sourceType": "text",
  "text": "最近三天饭后胃痛，医生说可能是胃炎，开了药。",
  "manualFields": {
    "type": "symptom",
    "title": "饭后胃痛"
  },
  "reportId": "report_example"
}
```

Successful draft response should be shaped like:

```json
{
  "code": 0,
  "data": {
    "draft": {
      "id": "mrd_example",
      "status": "draft",
      "sourceType": "text",
      "title": "饭后胃痛",
      "type": "symptom",
      "occurredAt": "2026-07-02T00:00:00.000Z",
      "mainIssue": "饭后胃痛",
      "symptoms": ["胃痛"],
      "diagnosis": "可能是胃炎",
      "linkedReportIds": [],
      "aiSummary": "用户描述近三天饭后胃痛，需用户确认后保存。",
      "aiTags": ["胃部不适"],
      "consultationReferenceNotes": "后续咨询可询问疼痛位置、持续时间、用药反应和是否有黑便/呕血等红旗症状。",
      "fieldsNeedingConfirmation": ["diagnosis", "occurredAt"],
      "sourceLabels": {
        "mainIssue": "user",
        "diagnosis": "doctor",
        "aiSummary": "ai"
      },
      "createdAt": "2026-07-02T00:00:00.000Z",
      "updatedAt": "2026-07-02T00:00:00.000Z"
    }
  }
}
```

Never include `userId`, store paths, raw report files, unauthorized record/report data, or staff authorization internals in draft responses.

### File-Specific Guidance

- `acp-gateway/src/services/medical-record.model.ts`
  - Update. It already has core record types and a minimal `MedicalRecordDraft`; add draft payload/DTO/consent types without collapsing drafts into `HealthEventRecord`.
- `acp-gateway/src/services/medical-record.service.ts`
  - Update. Add consent/draft persistence and ownership-safe methods. Preserve current record list/detail behavior and persistence rollback.
- `acp-gateway/src/services/medical-record-ai.service.ts`
  - New. Own source-to-draft extraction, AI prompt/fallback behavior, report summary shaping, type normalization, and low-confidence flags.
- `acp-gateway/src/routes/medical-record.route.ts`
  - Update. Keep handlers thin: read `req.auth.userId`, validate request shape, call services, map results to `{ code, data, message }`.
- `acp-gateway/src/routes/report.route.ts`
  - Avoid modifying unless absolutely needed. The create page may call existing report endpoints, but medical-record route/service should only reuse reports by `reportId`.
- `pages/medical-records/index.html`
  - Update. Enable the create entry and keep existing list behavior/tests intact.
- `pages/medical-records/create.html`
  - New if using the recommended H5 path. Use Chinese copy, shared mobile styles, `window.AcpAuth`, consent-first flow, manual fallback, and editable draft controls.
- `scripts/build-cloudflare-worker.mjs`
  - Update if adding the create page. Regenerate `cloudflare/worker.generated.mjs` with the build script.
- `acp-gateway/tests/medical-record.service.test.js`, `acp-gateway/tests/medical-record.route.test.js`, `acp-gateway/tests/medical-record.page.test.js`
  - Update with focused draft/consent/report-reuse/page tests. Tests load compiled code from `dist`, and `npm test` already runs `npm run build`.

### Previous Story Intelligence

- Story 1.2 moved the default medical-record JSON store to ignored runtime uploads storage. Keep new draft/consent stores under ignored runtime storage as well.
- Story 1.2 changed persistence failures to throw and roll back in-memory state. Draft/consent writes must follow the same fail-and-rollback principle.
- Story 1.2 DTOs intentionally strip `userId`. Do not regress this in draft, consent, report-linked, list, or detail responses.
- Story 1.2 `GET /acp/medical-records/:recordId` returns generic `病历不存在` for missing, deleted, and other-user records. Use the same no-leak style for draft/report ownership failures.
- Existing backend tests load from `acp-gateway/dist`; run build before focused tests or rely on `npm test`.
- `npm run lint` currently fails because the repository lacks ESLint config. Do not treat that as a Story 1.3 code regression if unchanged.

### Latest Technical Notes

- No dependency upgrade or new datastore package is required for this story.
- Use the existing stack: Express 4.18.2, TypeScript 5.3.3, CommonJS gateway output, Jest 29.7.0, multer 2.1.1, and existing report/OpenCode integration where already present.
- Do not introduce a new OCR dependency. If robust OCR is not available for non-report images, keep the upload/manual fallback path honest and mark fields for user completion.

### Boundaries / Do Not Do

- Do not implement confirm-save to `HealthEventRecord`; that belongs to Story 1.4.
- Do not implement full detail/edit/archive/delete UX; that belongs to Story 1.5.
- Do not implement per-record consultation reference toggle; that belongs to Story 1.6.
- Do not implement chat context, one-turn disable, staff authorization, staff summary, access logging, or profile contribution in this story.
- Do not duplicate report parsing, indicator extraction, anomaly rules, or report AI analysis in medical-record code.
- Do not expose `userId`, storage paths, raw report files, unauthorized report existence, draft internals, or medical content from another user.
- Do not move browser token storage/parsing into individual pages.
- Do not use `ai-job-gitee` conventions.

### References

- `_bmad-output/planning-artifacts/epics.md` - Story 1.3 acceptance criteria; FR4, FR5, FR6, FR9, FR10, FR21.
- `_bmad-output/planning-artifacts/prds/prd-ahfu2-2026-06-29/prd.md` - UJ-1, glossary for unconfirmed drafts, FR4-FR7, FR9-FR10, FR21-FR23, privacy/security/safety NFRs.
- `_bmad-output/planning-artifacts/architecture/architecture-ahfu2-2026-06-29/ARCHITECTURE-SPINE.md` - AD-1, AD-2, AD-3, AD-4, AD-5, AD-7, AD-10, AD-13, AD-14, AD-15, AD-18.
- `_bmad-output/specs/spec-ahfu2-medical-records/SPEC.md` - canonical constraints for authenticated identity, server-side consent, report source of truth, and draft downstream ineligibility.
- `_bmad-output/project-context.md` - active project scope, auth rules, static page conventions, Worker generation, and test rules.
- `_bmad-output/implementation-artifacts/1-2-medical-record-route-and-core-model.md` - previous story implementation notes, review fixes, and testing outcomes.
- `acp-gateway/src/services/medical-record.model.ts` - current core model and minimal draft concept.
- `acp-gateway/src/services/medical-record.service.ts` - current JSON-backed record service boundary.
- `acp-gateway/src/routes/medical-record.route.ts` - current protected medical-record route surface.
- `acp-gateway/src/routes/report.route.ts` and `acp-gateway/src/services/report.service.ts` - existing report upload, analysis, ownership, and report retrieval path.
- `pages/medical-records/index.html` - current H5 list page and disabled create entry.
- `scripts/build-cloudflare-worker.mjs` - static Worker packaging source.

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- Red phase: `npm test -- medical-record.service.test.js medical-record.route.test.js medical-record.page.test.js` failed before implementation because draft/consent service methods, routes, create page, and Worker packaging were missing.
- Focused verification: `npm test -- medical-record.service.test.js medical-record.route.test.js medical-record.page.test.js` passed after implementation: 3 suites, 30 tests.
- Full regression: `npm test` from `acp-gateway/` passed after implementation: 11 suites, 75 tests.
- Lint check: `npm run lint` from `acp-gateway/` failed before linting because ESLint could not find a configuration file.
- Worker packaging: `node scripts/build-cloudflare-worker.mjs` regenerated `cloudflare/worker.generated.mjs`.
- Note: an accidental `npm test` run from the repository root failed because the root folder has no `package.json`; the correct `acp-gateway/` run passed.

### Implementation Plan

- Keep confirmed records in the existing `HealthEventRecord` store and create separate service-owned draft and consent stores under ignored runtime uploads storage.
- Route all draft shaping through `medical-record-ai.service.ts`; use deterministic fallback and strict normalization instead of adding a new AI/OCR dependency.
- Reuse report analysis by `reportId` through `reportService.getReport`, with ownership checked before report-derived data enters a draft.
- Keep H5 page auth through `window.AcpAuth`; record consent before draft creation and preserve manual fallback when report upload, OCR, or AI整理 is unavailable.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.
- Implemented server-side medical-record consent records and draft records with separate JSON-backed service stores, ownership-safe DTOs, and rollback on draft/consent persistence failures.
- Added `medical-record-ai.service.ts` with deterministic source-to-draft extraction for manual/text/report/upload sources, event type normalization, source labels, and confirmation flags.
- Added protected `/acp/medical-records/consents`, `POST /acp/medical-records/drafts`, and `GET /acp/medical-records/drafts/:draftId` routes using authenticated `req.auth.userId` only.
- Added the H5 create page with manual, text, report, and image entry modes; the page records server-side consent before creating drafts and shows the required AI auxiliary warning.
- Enabled the list-page create entry, updated Worker packaging for the create page, and regenerated the generated Worker.
- Added service, route, page, and Worker tests for consent gating, draft creation, report reuse, no `userId` exposure, auth behavior, manual fallback, and packaging.

### File List

- `_bmad-output/implementation-artifacts/1-3-ai-assisted-draft-creation.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `acp-gateway/src/routes/medical-record.route.ts`
- `acp-gateway/src/services/medical-record-ai.service.ts`
- `acp-gateway/src/services/medical-record.model.ts`
- `acp-gateway/src/services/medical-record.service.ts`
- `acp-gateway/tests/medical-record.page.test.js`
- `acp-gateway/tests/medical-record.route.test.js`
- `acp-gateway/tests/medical-record.service.test.js`
- `cloudflare/worker.generated.mjs`
- `pages/medical-records/create.html`
- `pages/medical-records/index.html`
- `scripts/build-cloudflare-worker.mjs`

### Change Log

- 2026-07-02: Implemented Story 1.3 AI-assisted draft creation with consent-gated draft APIs, reportId reuse, H5 create page, Worker packaging, and focused/full test coverage.
