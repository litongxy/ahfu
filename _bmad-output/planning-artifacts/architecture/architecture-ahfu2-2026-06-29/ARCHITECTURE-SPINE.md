---
name: '阿福病历功能'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'Layered route-service-static-page'
scope: '阿福主健康助手中的病历功能；不包含 ai-job-gitee'
status: final
created: '2026-06-29'
updated: '2026-06-29'
binds:
  - 'PRD FR-1..FR-23'
  - 'MVP 病历入口、AI 整理、咨询引用、授权摘要、访问留痕'
sources:
  - '_bmad-output/planning-artifacts/prds/prd-ahfu2-2026-06-29/prd.md'
  - '_bmad-output/project-context.md'
companions:
  - '_bmad-output/planning-artifacts/architecture/architecture-ahfu2-2026-06-29/.memlog.md'
---

# Architecture Spine - 阿福病历功能

## Design Paradigm

Layered route-service-static-page。

`pages/` owns H5 interaction, `scripts/auth-client.js` owns browser auth bootstrap, `acp-gateway/src/routes` owns HTTP shape and auth middleware, `acp-gateway/src/services` owns domain behavior, persistence, prompt formatting, report reuse, authorization, audit, and profile derivation. `opencode-agent.service.ts` composes already-filtered context blocks; it does not own medical-record storage or filtering.

```mermaid
flowchart LR
  Page[pages/medical-records/*] --> Auth[scripts/auth-client.js]
  Page --> Route[/acp/medical-records]
  ChatPage[chat.html] --> ChatRoute[/acp/chat]
  Route --> RecordSvc[medical-record.service]
  Route --> AiSvc[medical-record-ai.service]
  Route --> GrantSvc[medical-record-authorization.service]
  ChatRoute --> Agent[opencode-agent.service]
  Agent --> ContextSvc[medical-record-context.service]
  ContextSvc --> RecordSvc
  RecordSvc --> ReportSvc[report.service]
  RecordSvc --> ProfileSvc[medical-record-profile.service]
  GrantSvc --> Audit[MedicalRecordAccessLog]
```

## Invariants & Rules

### AD-1 - Existing Layered Paradigm [ADOPTED]

- **Binds:** all feature implementation
- **Prevents:** one part of the feature bypassing existing project boundaries while another follows them
- **Rule:** implement病历功能 by extending the existing H5 static page + Express route + TypeScript service pattern. Routes stay thin; domain decisions, persistence, prompt filtering, report reuse, profile derivation, authorization, and audit live in `acp-gateway/src/services`. Browser auth stays through `scripts/auth-client.js`.

### AD-2 - Dedicated Medical-Record Boundary

- **Binds:** FR-1..FR-23
- **Prevents:** records being split across report, health profile, and chat modules with incompatible ownership
- **Rule:** add a dedicated `/acp/medical-records` API surface and `medical-record*` service family. Do not fold medical records into `report.route.ts`, `health.route.ts`, or inline `opencode-agent.service.ts` logic.

### AD-3 - HealthEventRecord Is The Record Source Of Truth

- **Binds:** FR-2, FR-3, FR-7..FR-11, FR-16..FR-20
- **Prevents:** drafts, confirmed records, grants, access logs, and tombstones sharing one ambiguous data shape
- **Rule:** model `HealthEventRecord` as the source of truth for user-confirmed病历. Keep `MedicalRecordDraft`, `MedicalRecordAuthorization`, `MedicalRecordAccessLog`, and `DeletedMedicalRecordTombstone` as separate concepts with separate service-owned mutation paths.

### AD-4 - Server-Enforced Lifecycle

- **Binds:** FR-7, FR-11..FR-14, FR-16..FR-20, FR-22
- **Prevents:** draft, archived, deleted, or disabled records leaking into chat, profile, or staff summary through different paths
- **Rule:** every service that exposes records must evaluate status server-side. `draft` cannot feed profile, chat, or staff summary. `confirmed` may be used only when the relevant reference/grant rule allows it. `archived` follows the per-record reference toggle. `deleted` is excluded from all product uses except audit tombstones.

### AD-5 - Reports Are Linked, Not Re-Owned

- **Binds:** FR-4, FR-9, FR-10
- **Prevents:** a medical-record flow reimplementing report parsing and drifting from report analysis
- **Rule:** `report.service` and `report.model` remain the source of truth for parsed reports, indicators, anomaly rules, extracted text, and report AI analysis. Medical records may store `reportId` references and display summaries, but must not duplicate or re-own indicator extraction, anomaly decisions, or report AI analysis.

### AD-6 - Chat Uses A Formatted Record Context Service

- **Binds:** FR-12..FR-15, FR-23
- **Prevents:** chat code querying raw records and injecting inconsistent or over-broad sensitive context
- **Rule:** `opencode-agent.service.ts` may compose medical-record context only by calling `medical-record-context.service`. That service returns a bounded prompt block assembled from confirmed, not deleted, reference-enabled records for the current user and current turn.

### AD-7 - Prompt Provenance Labels Are Required

- **Binds:** FR-10, FR-13, FR-14, FR-21, FR-23
- **Prevents:** AI summaries, user claims, doctor advice, and report-derived facts being indistinguishable in answers
- **Rule:** any medical-record prompt block must preserve source labels for user-entered facts, doctor diagnosis/advice, linked report-derived facts, and AI summaries. Low-confidence AI draft content cannot be presented as fact until user confirmation.

### AD-8 - Staff Visibility Is Grant-Based

- **Binds:** FR-16..FR-18, FR-20..FR-22
- **Prevents:** staff roles or customer-service flows defaulting to broad病历 visibility
- **Rule:** staff summary visibility is default-deny. A `MedicalRecordAuthorization` must bind target user, grantee identity or role, role type, scope, expiry, grant time, and revocation status before any staff summary can be generated. Role permission values are represented in v1 and may be configured by a future operations backend.

### AD-9 - Staff Reads Are Audited Before Return

- **Binds:** FR-19, FR-20, FR-21
- **Prevents:** staff summaries being viewable without traceability or user-visible recent access records drifting from backend audit
- **Rule:** every successful staff summary read appends a `MedicalRecordAccessLog` before returning content. User-visible recent access records and backend audit views derive from the same log.

### AD-10 - Ownership And Scope Checks Are Mandatory

- **Binds:** FR-1..FR-3, FR-12..FR-22
- **Prevents:** authenticated users or staff accessing another user's病历 through query/body `userId`, stale grants, or expired scopes
- **Rule:** user-facing medical-record routes require `requireAuth` and server-side ownership checks. Staff summary routes must validate staff identity or role, grant scope, expiry, revocation, target user, and requested record scope inside the service before content leaves the boundary.

### AD-11 - Delete Is Product Removal Plus Audit Tombstone

- **Binds:** FR-11, FR-20, FR-22
- **Prevents:** deleted records continuing to influence chat/profile/summary or tombstones becoming a hidden record copy
- **Rule:** deleting a record immediately removes it from chat, profile, and staff-summary eligibility and creates a 180-day `DeletedMedicalRecordTombstone` for audit only. Tombstones carry audit-minimal metadata, not full medical content.

### AD-12 - Profile Contribution Is Internal-Only

- **Binds:** FR-13, FR-15, resolved RQ-6
- **Prevents:** builders exposing a separate user-facing medical-record-derived profile or mutating manual profile fields directly
- **Rule:** confirmed, reference-enabled records may contribute to internal `getEffectiveHealthProfile` behavior only through a dedicated medical-record profile builder path. v1 must not expose a separate user-visible medical-record-derived profile.

### AD-13 - Static Delivery Follows Existing H5 Packaging

- **Binds:** FR-1..FR-3 and all H5 screens
- **Prevents:** pages working in Express but missing from Cloudflare Worker deployment, or duplicating auth/bootstrap conventions
- **Rule:** medical-record pages live under `pages/medical-records/*`, use `/styles/common.css`, and consume `window.AcpAuth`. Any new static page that must deploy through the worker is added to `scripts/build-cloudflare-worker.mjs`; `cloudflare/worker.generated.mjs` is regenerated, not hand-edited.

### AD-14 - Persistence Is Hidden Behind Services

- **Binds:** FR-2..FR-22
- **Prevents:** routes, pages, or chat coupling to the current report-style in-memory/json persistence and blocking later datastore hardening
- **Rule:** v1 may use the existing in-memory plus JSON-file pattern behind service interfaces, but persistence details must not leak into route handlers, prompt formatters, or pages. Store layout and future datastore migration are owned by the medical-record service layer.

### AD-15 - Medical Safety Reuses Existing Safeguards

- **Binds:** FR-15, FR-21, FR-23
- **Prevents:**病历 context making the assistant sound more diagnostic or prescriptive than the existing health assistant rules allow
- **Rule:** v1 record-derived answers reuse existing health-question and report-anomaly safeguards. Prompt context and AI整理 outputs must reinforce no diagnosis/prescription substitution and high-risk offline-care guidance.

### AD-16 - One-Turn Disable Is Backend-Visible

- **Binds:** FR-14
- **Prevents:** the UI hiding reference while backend still injects病历 context
- **Rule:** “本次关闭病历引用” is represented as a chat request context option and passed through `chat.route.ts` into `opencode-agent.service.ts` and `medical-record-context.service`. Disabled turns must include no medical-record context even when eligible records exist.

### AD-17 - Authenticated Identity Required For Record Context

- **Binds:** FR-13, FR-21, FR-22
- **Prevents:** the existing unauthenticated ACP `context.userId` fallback loading sensitive病历 data
- **Rule:** medical-record chat context requires an authenticated `req.auth.userId`-derived identity. The existing unauthenticated `context.userId` fallback may remain for non-sensitive chat/session behavior, but `medical-record-context.service` must not load records for unauthenticated requests.

### AD-18 - Consent Is Server-Side State

- **Binds:** FR-4, FR-12, FR-14, FR-17, FR-21, FR-22
- **Prevents:** sensitive processing relying only on page copy or client-side toggles
- **Rule:** purpose-specific consent evidence is stored and checked server-side before create/OCR/AI整理, future chat reference, one-turn reference, and staff summary authorization actions. Consent records must bind purpose, scope, user, timestamp, and expiry or revocation when applicable.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| API naming | Route prefix `/acp/medical-records`; response envelope follows existing `{ code, data, message }` pattern for non-ACP endpoints. |
| File naming | `medical-record.route.ts`, `medical-record.model.ts`, `medical-record.service.ts`, `medical-record-ai.service.ts`, `medical-record-context.service.ts`, `medical-record-authorization.service.ts`, `medical-record-profile.service.ts`. |
| Entity ids | Prefix ids by entity: `mr_`, `mrd_`, `mra_`, `mral_`, `mrt_`; report references keep existing `report_` ids. |
| Dates | Persist dates as ISO strings; normalize display-only dates in page layer or formatter helpers. |
| Record status | `draft`, `confirmed`, `archived`, `deleted`; services, not pages, enforce eligibility. |
| Event types | `symptom`, `visit`, `medication`, `report`, `ai_summary`; labels are localized in page/formatter code. |
| Prompt format | Use bounded Chinese sections with source labels: 用户记录、医生诊断/建议、检查报告、AI 摘要. |
| Auth | `authenticateRequest` remains optional globally; medical-record routes opt in with `requireAuth` and service ownership checks. |
| Consent | Purpose-specific consent is recorded server-side and checked in services before sensitive processing. |
| Audit | Staff access logging is append-only; user-facing recent access is a filtered view of the same log. |
| Errors | User-facing errors stay Chinese and specific enough for action, without exposing unauthorized record existence. |

## Stack

| Name | Version |
| --- | --- |
| Express | 4.18.2 |
| TypeScript | 5.3.3 |
| CommonJS gateway output | acp-gateway 1.0.0 |
| Jest | 29.7.0 |
| multer | 2.1.1 |
| ioredis | 5.3.2 |
| helmet | 7.1.0 |
| cors | 2.8.5 |
| @opencode-ai/sdk | 1.3.3 |

## Structural Seed

```text
acp-gateway/src/
  routes/
    medical-record.route.ts
  services/
    medical-record.model.ts
    medical-record.service.ts
    medical-record-ai.service.ts
    medical-record-context.service.ts
    medical-record-authorization.service.ts
    medical-record-profile.service.ts
pages/
  profile/index.html
  medical-records/index.html
  medical-records/detail.html
  medical-records/edit.html
scripts/
  auth-client.js
  build-cloudflare-worker.mjs
```

```mermaid
erDiagram
  HealthEventRecord ||--o{ MedicalRecordDraft : confirms_from
  HealthEventRecord }o--o{ HealthReport : links_report_id
  HealthEventRecord ||--o{ MedicalRecordAuthorization : grants_summary
  MedicalRecordAuthorization ||--o{ MedicalRecordAccessLog : records_read
  HealthEventRecord ||--o| DeletedMedicalRecordTombstone : leaves_audit_trace
```

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> confirmed: user confirms save
  confirmed --> archived: user archives
  archived --> confirmed: user restores
  confirmed --> deleted: user deletes
  archived --> deleted: user deletes
  deleted --> [*]
```

## Capability To Architecture Map

| Capability / Area | Lives in | Governed by |
| --- | --- | --- |
| FR-1 我的页面病历入口 | `pages/profile/index.html`, `pages/medical-records/index.html`, `scripts/build-cloudflare-worker.mjs` | AD-1, AD-13 |
| FR-2..FR-3 列表和详情 | `medical-record.route.ts`, `medical-record.service.ts`, `pages/medical-records/*` | AD-2, AD-3, AD-4, AD-10, AD-14 |
| FR-4..FR-7 新增、OCR、AI 整理、确认 | `medical-record-ai.service.ts`, `medical-record.service.ts`, existing `report.service` where report analysis is reused | AD-3, AD-4, AD-5, AD-7, AD-15 |
| FR-8..FR-11 结构化字段和状态 | `medical-record.model.ts`, `medical-record.service.ts` | AD-3, AD-4, AD-11, conventions |
| FR-12..FR-15 咨询引用和轻提醒 | `medical-record-context.service.ts`, `opencode-agent.service.ts`, `chat.route.ts` | AD-6, AD-7, AD-12, AD-15, AD-16, AD-17, AD-18 |
| FR-16..FR-20 授权摘要、角色、访问留痕、撤回 | `medical-record-authorization.service.ts`, `medical-record.service.ts`, `medical-record.route.ts` | AD-8, AD-9, AD-10, AD-11, AD-18 |
| FR-21..FR-23 隐私、控制权、医疗安全 | route/service auth checks, consent state, authorization service, context formatter, AI整理 prompt | AD-4, AD-7, AD-8, AD-10, AD-11, AD-15, AD-17, AD-18 |
| 用户画像内部使用 | `medical-record-profile.service.ts`, `user-profile.store.ts` integration | AD-12 |
| 关联检查报告 | `report.service`, `report-context.service`, medical-record `reportId` links | AD-5 |

## Deferred

| Decision | Deferred Until | Reason |
| --- | --- | --- |
| Production datastore, encryption-at-rest implementation, backup/restore policy | Before real production scale or compliance sign-off | This feature spine must hide persistence behind services now; exact storage technology is an operational/platform decision not settled by the current brownfield app. |
| Full operations backend for staff role-permission configuration | Staff workflow implementation starts | v1 must model role permissions and grants, but the PRD explicitly says后台配置 comes later. |
| Complete staff/operator UI | Staff product surface is scoped and staffed | This spine reserves API/service/audit boundaries; it does not decide the separate staff UI product. |
| Independent high-risk medical rule engine for病历 | Existing health-question/report safeguards prove insufficient | PRD says v1 reuses existing rules first. |
| Family member or multi-patient record ownership | A future PRD adds family/member management | v1 assumes records belong to the current logged-in user only. |
| PDF export, advanced disease timeline, multi-doctor annotation | A future MVP expands those non-goals | Explicitly outside current PRD MVP. |
