---
baseline_commit: 164dc6bd7ba3821affcdf6a31fe0625d5efc703f
---

# Story 1.2: Medical Record Route And Core Model

Status: done

## Story

As a user,
I want medical record data to be owned by a dedicated service,
so that my records are consistently scoped, persisted, and protected.

## Acceptance Criteria

1. Given the backend starts and `/acp/medical-records` routes are registered, when any user-facing medical-record route is called, then it requires `requireAuth`, derives the user from `req.auth.userId`, and keeps route handlers thin while domain behavior lives in `medical-record*` services.
2. Given a request tries to access another user's record, when the service resolves ownership, then the request is rejected before content is returned and the response does not expose whether the unauthorized record exists or any record details.
3. Given records are persisted, when the implementation stores or reads records, then persistence is hidden behind service interfaces and route handlers, pages, and chat code do not depend on file layout or storage mechanics.

## Tasks / Subtasks

- [x] Expand the core medical-record model (AC: 1, 3)
  - [x] Replace the current list-only model with a `HealthEventRecord` source-of-truth interface that includes owner, type, status, base fields, medical fields, AI/provenance fields, consent metadata, reference toggle, and system timestamps.
  - [x] Keep separate model concepts for `MedicalRecordDraft`, `MedicalRecordAuthorization`, `MedicalRecordAccessLog`, and `DeletedMedicalRecordTombstone`; only define what this story needs, but do not collapse these concepts into `HealthEventRecord`.
  - [x] Preserve the existing event type union: `symptom | visit | medication | report | ai_summary`.
  - [x] Preserve the status union: `draft | confirmed | archived | deleted`; services decide eligibility, not pages.
  - [x] Keep response projections such as `MedicalRecordListItem` and any detail DTO free of `userId` and persistence-only fields.

- [x] Add service-owned persistence behind an interface (AC: 1, 3)
  - [x] Update `acp-gateway/src/services/medical-record.service.ts` so route handlers call service methods only; no route should read or write files directly.
  - [x] Use the existing in-memory plus JSON-file pattern only behind the service. Support a configurable store path for tests, and avoid writing to real local data during unit tests.
  - [x] On load, tolerate a missing store file as an empty collection, ignore malformed entries, and never return unknown statuses.
  - [x] On write, create the parent directory if needed and use a safe JSON write pattern similar to `phone-password-auth.service.ts` where practical.
  - [x] Keep persistence paths and cache layout private to the service; pages, chat, and routes must not import or know them.

- [x] Strengthen ownership-safe service APIs (AC: 1, 2, 3)
  - [x] Preserve `listRecordsForUser(userId)` behavior from Story 1.1: owned records only, visible statuses only, parsed `occurredAt` descending sort, no `userId` in returned items.
  - [x] Add a read method for one record, e.g. `getRecordForUser(userId, recordId)`, that returns only owned, non-deleted records and returns a not-found result for missing or other-user records.
  - [x] Add an internal save/upsert path for future stories and tests that persists through the service boundary without exposing a user-facing create route in this story.
  - [x] Keep helper/test APIs explicit and isolated. Prefer constructing a service with a temporary store path in tests over relying on production file state.

- [x] Keep `/acp/medical-records` routes thin and protected (AC: 1, 2)
  - [x] Keep `router.use(requireAuth)` applied to all medical-record user routes and keep `Cache-Control: no-store` on responses containing or protecting sensitive record data.
  - [x] Keep `GET /acp/medical-records` using `req.auth.userId` only. Do not accept query/body `userId`.
  - [x] Add a minimal `GET /acp/medical-records/:recordId` route to prove route-level ownership; return `404` with a generic Chinese message such as `病历不存在` for both missing and unauthorized records.
  - [x] Ensure unauthorized or forbidden responses never include record title, type, owner id, or other medical content.
  - [x] Do not add create, edit, archive, delete, AI draft, upload, staff summary, chat context, or profile contribution routes in this story.

- [x] Update focused tests (AC: 1-3)
  - [x] Extend service tests to cover JSON persistence using a temporary test path, reload behavior, malformed/unknown status filtering, parsed date sorting, and response projection without `userId`.
  - [x] Extend route tests to cover `GET /acp/medical-records/:recordId`: owned record succeeds; other-user record returns a generic not-found response with no content leak.
  - [x] Keep existing Story 1.1 tests passing: unauthenticated list rejection, empty list envelope, owned non-deleted list, page auth-gated fetch behavior, and Worker packaging.
  - [x] Run `npm run build` and `npm test` from `acp-gateway/`.

### Review Findings

- [x] [Review][Patch] Move the default medical-record JSON store out of the tracked `acp-gateway/data` path, or explicitly ignore that file, so sensitive health records are not easy to commit accidentally [acp-gateway/src/services/medical-record.service.ts:32]
- [x] [Review][Patch] Make `upsertRecord` fail when persistence fails instead of returning success after `persistToDisk` only logs the write error [acp-gateway/src/services/medical-record.service.ts:270]

## Dev Notes

### Current Project State

- The active backend is `acp-gateway`; do not use `backend/` or `ai-job-gitee/` patterns for this feature.
- Story 1.1 is done. It created the `/acp/medical-records` route, a minimal in-memory service, a list-only model, focused service/route/page tests, the H5 list page, and Worker packaging.
- Current `medical-record.model.ts` only contains list record/item/result types. This story should turn it into the core domain model without breaking the list page contract.
- Current `medical-record.service.ts` stores records in a private in-memory array and exposes `seedForTest` / `clearForTest`. This story should move toward service-owned persistence and test-time store isolation.
- Current `medical-record.route.ts` already sets `Cache-Control: no-store`, applies `requireAuth`, and exposes `GET /`. Preserve that middleware order.
- `acp-gateway/src/index.ts` already registers `app.use('/acp/medical-records', medicalRecordRouter)` after `authenticateRequest`. No route registration rewrite is expected unless the current code changed.
- Existing dirty worktree changes may be unrelated. Preserve user changes and do not revert generated/runtime files unless this story explicitly requires regeneration.
- `npm run lint` currently fails because this repository does not include an ESLint configuration file. Treat that as an environment gap, not a code regression.

### Architecture Constraints

- Follow the route-service-static-page pattern: routes in `acp-gateway/src/routes`, domain and persistence behavior in `acp-gateway/src/services`, H5 under `pages/`, browser auth through `scripts/auth-client.js`.
- Dedicated API boundary is `/acp/medical-records`; do not fold medical records into `report.route.ts`, `health.route.ts`, or `opencode-agent.service.ts`.
- `HealthEventRecord` is the source of truth for confirmed medical records. Drafts, authorizations, access logs, and tombstones stay separate service-owned concepts.
- Every service that exposes records must evaluate status server-side. `draft` can appear in the user's own list only where explicitly allowed by Story 1.1, but it must not feed profile, chat, or staff summary. `deleted` is audit-only.
- Ownership checks are mandatory. User-facing routes require `requireAuth` and must use `req.auth.userId`; do not accept unauthenticated ACP `context.userId`, query `userId`, or body `userId` for medical records.
- Persistence may use in-memory plus JSON-file storage in v1, but only behind the service boundary. Production datastore, encryption-at-rest, and backup policy are deferred architecture decisions.
- Report analysis remains the source of truth for reports. Store only report references such as `reportId` / `linkedReportIds`; do not duplicate indicator extraction, anomaly rules, or report AI analysis.
- Medical-record data is sensitive health information. Default to least exposure, `no-store` cache control, generic unauthorized/missing messages, and no owner id in client responses.

### Expected Model Shape

Use the existing names where possible, but evolve them toward these concepts:

```ts
type MedicalRecordType = 'symptom' | 'visit' | 'medication' | 'report' | 'ai_summary';
type MedicalRecordStatus = 'draft' | 'confirmed' | 'archived' | 'deleted';
type MedicalRecordFieldSource = 'user' | 'doctor' | 'report' | 'ai';

interface HealthEventRecord {
  id: string; // mr_*
  userId: string;
  title: string;
  type: MedicalRecordType;
  occurredAt: string; // ISO string or user-entered date normalized before display
  status: MedicalRecordStatus;
  allowConsultationReference: boolean;
  mainIssue?: string;
  description?: string;
  symptoms?: string[];
  severity?: string;
  duration?: string;
  diagnosis?: string;
  visitOrganization?: string;
  department?: string;
  doctorAdvice?: string;
  medications?: Array<{
    name: string;
    dose?: string;
    frequency?: string;
    startedAt?: string;
    endedAt?: string;
    effectOrReaction?: string;
  }>;
  linkedReportIds?: string[];
  aiSummary?: string;
  aiTags?: string[];
  consultationReferenceNotes?: string;
  fieldsNeedingConfirmation?: string[];
  sourceLabels?: Partial<Record<string, MedicalRecordFieldSource>>;
  consent?: {
    purpose: string;
    scope: string[];
    grantedAt: string;
  };
  createdAt: string;
  updatedAt: string;
  confirmedAt?: string;
  archivedAt?: string;
  deletedAt?: string;
}
```

This is guidance, not permission to implement all future workflows. Add fields needed for the core model and persistence now; leave AI draft generation, report linking UI, chat context, staff authorization, and delete tombstones to their owning stories unless a minimal type is needed for compile-time boundaries.

If retaining `draft` as a `HealthEventRecord` status for the current list contract, keep `MedicalRecordDraft` separate for future unconfirmed AI/manual draft creation. Draft data must remain ineligible for profile, chat, and staff summary paths.

### Latest Technical Notes

- No dependency upgrade or new library is required for this story.
- Use the existing repo stack: Express 4.18.2, TypeScript 5.3.3, CommonJS gateway output, Jest 29.7.0.
- Use Node built-ins such as `fs` and `path` for JSON-file persistence; do not add a datastore package.

### API Shape

Keep the Story 1.1 list route contract:

```http
GET /acp/medical-records
Authorization: Bearer <token>
```

Success:

```json
{
  "code": 0,
  "data": {
    "list": [],
    "total": 0
  }
}
```

If this story adds route-level single-record ownership proof, use this minimal read route:

```http
GET /acp/medical-records/:recordId
Authorization: Bearer <token>
```

Owned success:

```json
{
  "code": 0,
  "data": {
    "record": {
      "id": "mr_example",
      "title": "胃痛记录",
      "type": "symptom",
      "occurredAt": "2026-06-30T08:00:00.000Z",
      "status": "confirmed",
      "allowConsultationReference": true
    }
  }
}
```

Missing or other-user record:

```json
{
  "code": 404,
  "message": "病历不存在"
}
```

Do not return `userId`, storage path, raw tombstone data, or medical content for unauthorized records.

### File-Specific Guidance

- `acp-gateway/src/services/medical-record.model.ts`
  - Update. It is currently list-only. Add core domain interfaces and response DTOs here.
  - Keep DTOs separate from stored records so future pages/chat cannot accidentally receive `userId`.
- `acp-gateway/src/services/medical-record.service.ts`
  - Update. It currently uses a private array only.
  - Export the service class plus the singleton if tests need temporary isolated stores.
  - Keep all file reads/writes, validation, status eligibility, sorting, and ownership checks inside this service.
- `acp-gateway/src/routes/medical-record.route.ts`
  - Update only the route surface needed by this story.
  - Keep the route thin: parse auth user id, call service, map service result to envelope, return.
- `acp-gateway/tests/medical-record.service.test.js`
  - Update with persistence and ownership tests. Tests load compiled files from `dist`, so build first or rely on `npm test`.
- `acp-gateway/tests/medical-record.route.test.js`
  - Update with route-level not-found/no-leak tests for other-user record access.
- `pages/medical-records/index.html`
  - Avoid changes unless the list DTO changes. Story 1.2 is backend/model focused.
- `scripts/build-cloudflare-worker.mjs` and `cloudflare/worker.generated.mjs`
  - No changes expected for this story because no new static page is in scope.

### Previous Story Intelligence

- Story 1.1 review found that medical-record routes need route-level ownership tests, server-side 401 handling, parsed date sorting, explicit visible statuses, `Cache-Control: no-store`, and page/Worker verification. Keep those protections intact.
- The list service already filters to visible statuses (`draft`, `confirmed`, `archived`), sorts by parsed `occurredAt`, and strips `userId`; do not regress this while adding persistence.
- The H5 page relies on `window.AcpAuth.fetchWithAuth('/acp/medical-records')` and expects `{ code: 0, data: { list, total } }`; keep this contract stable.
- The current page auth behavior is covered by `medical-record.page.test.js`; backend refactors should not require page auth rewrites.
- This story adds a detail route only to prove ownership and prevent data leaks. Do not expand it into detail/edit UX.

### Testing Requirements

- Run from `acp-gateway/`:
- `npm run build`
- `npm test`
- `npm run lint` currently has no ESLint config and fails before linting begins; note this in the debug log.
- Add focused tests before relying on manual verification. At minimum, cover:
  - unauthenticated `/acp/medical-records` and `/acp/medical-records/:recordId` return `401` without data;
  - owned record read succeeds and strips `userId`;
  - other-user record read returns generic `404` without content leak;
  - service persistence writes and reloads from a temporary JSON store;
  - malformed persisted data and unknown statuses are ignored;
  - list order and visible-status filtering from Story 1.1 still pass.

### Boundaries / Do Not Do

- Do not implement AI draft creation, OCR, upload, manual entry UI, confirm-save UI, edit/archive/delete UI, staff summary, chat context, profile contribution, report parsing, or consultation reference toggle flows in this story.
- Do not add a database, require Redis, or introduce a new dependency for storage.
- Do not expose medical-record storage paths, `userId`, authorization internals, or tombstone contents to H5 responses.
- Do not hand-edit `cloudflare/worker.generated.mjs`.
- Do not move auth token parsing or storage into page scripts.
- Do not use `ai-job-gitee` conventions.

### References

- `_bmad-output/planning-artifacts/epics.md` - Epic 1 and Story 1.2 acceptance criteria.
- `_bmad-output/planning-artifacts/prds/prd-ahfu2-2026-06-29/prd.md` - FR2, FR3, FR8-FR11, FR21-FR23, privacy/security NFRs.
- `_bmad-output/planning-artifacts/architecture/architecture-ahfu2-2026-06-29/ARCHITECTURE-SPINE.md` - AD-1, AD-2, AD-3, AD-4, AD-5, AD-10, AD-11, AD-13, AD-14, AD-17, AD-18 and structural seed.
- `_bmad-output/specs/spec-ahfu2-medical-records/SPEC.md` - canonical constraints for sensitive health data, report linking, and eligibility boundaries.
- `_bmad-output/project-context.md` - active project scope, backend/static patterns, auth rules, testing rules, generated worker rules.
- `_bmad-output/implementation-artifacts/1-1-medical-record-entry-and-empty-list.md` - previous story implementation notes and review fixes.
- `acp-gateway/src/services/medical-record.model.ts` - current list-only model to expand.
- `acp-gateway/src/services/medical-record.service.ts` - current in-memory service to harden.
- `acp-gateway/src/routes/medical-record.route.ts` - current authenticated route surface.
- `acp-gateway/src/middleware/auth.middleware.ts` - `authenticateRequest`, `requireAuth`, `resolveRequestUserId`, `isUserScopeAllowed`.
- `acp-gateway/src/services/phone-password-auth.service.ts` - local JSON persistence pattern with configurable path and safe write.
- `acp-gateway/tests/medical-record.service.test.js` and `acp-gateway/tests/medical-record.route.test.js` - focused tests to extend.

## Dev Agent Record

### Agent Model Used

GPT-5 Codex

### Debug Log References

- `npm test -- medical-record.service.test.js medical-record.route.test.js` from `acp-gateway/` passed after implementation.
- `npm run build` from `acp-gateway/` passed after implementation.
- `npm test` from `acp-gateway/` passed after implementation: 11 test suites, 61 tests.
- `npm run lint` from `acp-gateway/` failed because ESLint could not find a configuration file.
- `git check-ignore -v acp-gateway/uploads/medical-records/medical-records.json` confirmed the default runtime store is ignored by the root `uploads/` rule.
- `npm test -- medical-record.service.test.js medical-record.route.test.js` from `acp-gateway/` passed after review remediation: 2 test suites, 14 tests.
- `npm run build` from `acp-gateway/` passed after review remediation.
- `npm test` from `acp-gateway/` passed after review remediation: 11 test suites, 63 tests.

### Completion Notes List

- Implemented a service-owned medical-record core model with `HealthEventRecord`, separate draft/authorization/access-log/tombstone concepts, and DTOs that exclude `userId`.
- Replaced the list-only in-memory service with a JSON-backed service boundary, configurable store path, load validation, safe writes, ownership-safe list and record reads, and an upsert path for future stories.
- Added `GET /acp/medical-records/:recordId` with generic `404` behavior for missing, deleted, and other-user records.
- Extended route and service tests to cover persistence reloads, malformed data filtering, ownership checks, and no-leak behavior.
- Verified with `npm run build` and `npm test`; noted that `npm run lint` is blocked by missing repository ESLint configuration.
- Closed review findings by moving the default store to ignored runtime uploads storage and making persistence failures throw while rolling back in-memory changes.

### File List

- `_bmad-output/implementation-artifacts/1-2-medical-record-route-and-core-model.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `acp-gateway/src/routes/medical-record.route.ts`
- `acp-gateway/src/services/medical-record.model.ts`
- `acp-gateway/src/services/medical-record.service.ts`
- `acp-gateway/tests/medical-record.route.test.js`
- `acp-gateway/tests/medical-record.service.test.js`

### Change Log

- 2026-07-02: Implemented a service-owned medical-record core model, JSON-backed persistence, ownership-safe detail route, and focused tests; verified with build and full test suite.
- 2026-07-02: Addressed code-review findings for ignored default storage path and persistence failure handling; verified with focused and full test suites.
