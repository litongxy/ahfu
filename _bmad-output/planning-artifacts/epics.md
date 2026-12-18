---
stepsCompleted:
  - step-01-validate-prerequisites
  - step-02-design-epics
  - step-03-create-stories
  - step-04-final-validation
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-ahfu2-2026-06-29/prd.md
  - _bmad-output/planning-artifacts/architecture/architecture-ahfu2-2026-06-29/ARCHITECTURE-SPINE.md
  - _bmad-output/project-context.md
  - _bmad-output/specs/spec-ahfu2-medical-records/SPEC.md
---

# ahfu2 - Epic Breakdown

## Overview

This document provides the complete epic and story breakdown for ahfu2, decomposing the requirements from the PRD, UX Design if it exists, and Architecture requirements into implementable stories.

## Requirements Inventory

### Functional Requirements

FR1: 用户可以从“我的”页面进入病历功能；未登录用户进入时应被引导登录。
FR2: 用户可以查看自己的健康事件记录列表，列表至少展示标题、类型、发生时间、状态和是否允许后续咨询参考。
FR3: 用户可以查看单条健康事件记录详情，并编辑、删除或归档记录。
FR4: 用户可以通过拍照/上传图片、上传检查报告、粘贴文字或手动填写新增健康事件记录；v1 支持 OCR，手动填写路径必须保留。
FR5: 系统支持症状、就诊、用药、检查报告、AI 总结五类健康事件记录，AI 可建议类型但用户可修改。
FR6: AI 可以根据用户输入生成结构化草稿，至少包含标题、类型、发生时间、主要问题、相关症状、诊断、用药、关联报告、AI 摘要和后续咨询参考要点中的可识别字段。
FR7: 只有用户确认或编辑后保存的记录才成为已确认病历；未确认草稿不得进入用户画像、工作人员查看或后续咨询参考。
FR8: 健康事件记录必须支持标题、类型、发生时间、主要问题、详细描述、相关症状、严重程度和持续时间。
FR9: 健康事件记录可以包含初步诊断、就诊机构、科室、医生建议、用药记录和关联检查报告；检查报告记录复用现有报告分析结果。
FR10: 健康事件记录可以包含 AI 整理摘要、AI 标签、后续咨询参考要点和需用户确认状态；引用时必须区分用户记录、医生诊断和 AI 总结。
FR11: 系统支持草稿、已确认、已归档和已删除状态；删除后保留 180 天审计 tombstone，但不得再用于咨询、画像或授权摘要。
FR12: 用户可以控制每条已确认病历是否允许阿福后续咨询参考。
FR13: 阿福在健康咨询中可以检索当前登录用户允许使用的相关已确认病历；不得引用已删除、已撤回或未确认草稿。
FR14: 阿福引用病历时必须明确提示用户，并允许用户关闭本次引用；关闭后当前咨询不得继续使用病历上下文。
FR15: 系统可以基于病历做轻提醒，但不得做强医疗建议；高风险症状或严重异常应建议线下就医。
FR16: 工作人员默认不能查看用户病历或授权摘要；客服、医生、健康顾问权限必须区分。
FR17: 用户可以授权医生、健康顾问或客服查看病历摘要，授权记录必须包含对象、角色、范围、有效期、授权时间和撤回状态；v1 默认有效期一个月。
FR18: 不同工作人员角色拥有不同查看范围；医生/健康顾问可看更完整摘要和关键医学字段，客服只能看服务必要摘要；v1 预留角色权限配置模型。
FR19: 系统必须记录工作人员查看授权摘要的访问行为，包含访问人、时间、被访问用户、查看范围和访问场景；用户侧展示最近访问记录。
FR20: 用户可以撤回工作人员查看授权；撤回后工作人员不能继续查看摘要，后续不得继续引用撤回范围外内容。
FR21: 系统在处理病历相关医疗健康信息前应向用户说明目的、必要性、影响和授权范围，并取得明确授权。
FR22: 用户可以新增、编辑、删除自己的病历，并控制后续咨询引用和工作人员授权；服务端必须校验归属、状态、引用开关、授权范围和有效期。
FR23: 病历功能仅辅助健康咨询，不替代医生诊断；AI 不得给出处方级建议、冒用医生身份或替代诊疗。

### NonFunctional Requirements

NFR1: Privacy - 病历、检查报告、症状、诊断、用药和 AI 摘要按敏感健康信息处理，默认最小可见。
NFR2: Security - 病历接口必须校验登录用户身份和数据归属，防止访问其他用户病历。
NFR3: Auditability - 工作人员访问授权摘要必须可追溯。
NFR4: Reliability - 删除、撤回授权、关闭引用后，后续咨询不得继续引用对应内容。
NFR5: Explainability - 阿福引用病历时必须提示用户，并能区分用户记录、医生诊断和 AI 总结。
NFR6: Safety - 高风险症状、严重异常、处方级请求应触发线下就医或医生咨询提示。

### Additional Requirements

- AR1: Implement inside the main ahfu2 health assistant app under `acp-gateway` and H5 pages; `ai-job-gitee` is out of scope.
- AR2: Use the existing layered route-service-static-page paradigm; routes stay thin and domain logic lives in `acp-gateway/src/services`.
- AR3: Add a dedicated `/acp/medical-records` API boundary and `medical-record*` service family.
- AR4: Keep `HealthEventRecord` as the source of truth for confirmed records; drafts, authorizations, access logs and tombstones are separate model concepts.
- AR5: Enforce lifecycle server-side: draft cannot feed profile/chat/staff summary, archived follows reference toggle, deleted is audit-only.
- AR6: Keep report analysis as source of truth; medical records link `reportId` and must not duplicate report parsing, anomaly rules or report AI analysis.
- AR7: Chat integration must use `medical-record-context.service`; `opencode-agent.service.ts` must not query raw record storage or inject unfiltered fields.
- AR8: Prompt context must preserve provenance labels for user-entered facts, doctor diagnosis/advice, report-derived facts and AI summaries.
- AR9: Staff summary visibility is default-deny and grant-based with role, scope, expiry, grant time and revocation status.
- AR10: Every staff summary read must append `MedicalRecordAccessLog` before returning content.
- AR11: Medical-record user routes require `requireAuth` and server-side ownership checks; staff routes validate role, grant scope, expiry, revocation and target user.
- AR12: Delete must immediately sever chat/profile/summary eligibility and create a 180-day audit-minimal tombstone.
- AR13: Medical-record profile contribution is internal-only and must not expose a separate user-visible record-derived profile in v1.
- AR14: H5 pages live under `pages/medical-records/*`, use `/styles/common.css`, consume `window.AcpAuth`, and update `scripts/build-cloudflare-worker.mjs` for Worker delivery.
- AR15: Persistence may use the current in-memory plus JSON-file pattern only behind service interfaces.
- AR16: Medical safety safeguards reuse existing health-question and report-anomaly rules in v1.
- AR17: One-turn disable for病历引用 must be backend-visible in chat request context.
- AR18: Chat medical-record context requires authenticated identity; unauthenticated ACP `context.userId` fallback must never load medical records.
- AR19: Sensitive processing consent is server-side state for create, OCR, AI整理, chat reference and staff summary grants.
- AR20: Strict TypeScript build must pass inside `acp-gateway`; tests load compiled service files from `acp-gateway/dist`.
- AR21: Static pages must remain compatible with Express static serving and Cloudflare Worker packaging; generated worker output is regenerated, not hand-edited.

### UX Design Requirements

No standalone UX design contract was found for this feature. UI stories should follow existing project context: Chinese copy, mobile-first H5 layout, shared `styles/common.css`, compact health-brand list/card patterns, bottom navigation compatibility, and `scripts/auth-client.js` for browser auth.

### FR Coverage Map

FR1: Epic 1 - 我的页面病历入口。
FR2: Epic 1 - 病历列表。
FR3: Epic 1 - 病历详情。
FR4: Epic 1 - 多来源新增。
FR5: Epic 1 - 健康事件类型。
FR6: Epic 1 - AI 结构化草稿。
FR7: Epic 1 - 用户确认后保存。
FR8: Epic 1 - 基础字段。
FR9: Epic 1 and Epic 4 - 医学相关字段与报告复用。
FR10: Epic 1 and Epic 4 - AI 字段、来源区分与上下文使用。
FR11: Epic 1 - 记录状态和删除 tombstone。
FR12: Epic 1 - 后续咨询参考开关。
FR13: Epic 2 and Epic 4 - 咨询时自动检索相关病历与内部上下文。
FR14: Epic 2 - 引用提示和本次关闭。
FR15: Epic 2 and Epic 4 - 轻提醒与安全规则复用。
FR16: Epic 3 - 工作人员默认不可见。
FR17: Epic 3 - 用户授权摘要查看。
FR18: Epic 3 - 权限分层。
FR19: Epic 3 - 访问留痕。
FR20: Epic 3 - 撤回授权。
FR21: Epic 1, Epic 2, Epic 3, and Epic 4 - 敏感信息告知与单独授权。
FR22: Epic 1, Epic 2, Epic 3, and Epic 4 - 用户控制权和服务端校验。
FR23: Epic 2 and Epic 4 - 医疗安全边界。

## Epic List

### Epic 1: 用户病历创建与管理

用户可以从“我的”进入病历，创建、查看、编辑、归档、删除健康事件记录，并管理是否允许后续咨询参考。

**FRs covered:** FR1, FR2, FR3, FR4, FR5, FR6, FR7, FR8, FR9, FR10, FR11, FR12, FR21, FR22

**Implementation notes:** This epic owns the first end-to-end病历 user value and should establish the `/acp/medical-records` route, service-owned lifecycle rules, H5 pages under `pages/medical-records/*`, shared auth usage, consent checks, and Cloudflare static packaging updates.

### Epic 2: 咨询中的病历引用

阿福可以在用户授权范围内引用已确认病历，并明确提示用户，支持本次关闭引用和医疗安全边界。

**FRs covered:** FR13, FR14, FR15, FR23

**Implementation notes:** This epic builds on confirmed records from Epic 1. It must route all chat context through `medical-record-context.service`, require authenticated identity, preserve source labels, and make one-turn disable backend-visible.

### Epic 3: 工作人员授权摘要与访问留痕

用户可以授权医生、健康顾问或客服查看必要摘要，按角色限制范围，并可撤回和查看访问记录。

**FRs covered:** FR16, FR17, FR18, FR19, FR20, FR21, FR22

**Implementation notes:** This epic builds on records from Epic 1. It must keep staff visibility default-deny, model role/scope/expiry/revocation, append access logs before returning content, and expose recent access records to users.

### Epic 4: 内部画像与报告复用收敛

病历与现有报告分析、内部画像链路收敛：只引用 `reportId`，不重复报告解析，只有符合条件的病历进入内部上下文。

**FRs covered:** FR9, FR10, FR13, FR15, FR21, FR22, FR23

**Implementation notes:** This epic prevents drift between report analysis, health profile, and chat context. It must preserve report analysis as the truth source, keep medical-record profile contribution internal-only, and reuse existing report anomaly and health-question safety safeguards.

## Epic 1: 用户病历创建与管理

用户可以从“我的”进入病历，创建、查看、编辑、归档、删除健康事件记录，并管理是否允许后续咨询参考。

### Story 1.1: 病历入口与空列表

As a logged-in user,
I want to enter medical records from 我的 and see my own record list,
So that I can start managing my health history from the existing account center.

**Requirements:** FR1, FR2, FR22

**Acceptance Criteria:**

**Given** I am logged in and open 我的
**When** I tap the 病历 entry
**Then** I land on `/pages/medical-records/index.html`
**And** the page loads using `/styles/common.css` and `window.AcpAuth`.

**Given** I am logged in and have confirmed, archived, or draft records
**When** I open the record list
**Then** each list item shows title, type, occurrence time, status, and consultation reference state
**And** only records owned by my authenticated user are listed.

**Given** I am not logged in
**When** I try to open the 病历 page
**Then** I am guided to login before record data is requested
**And** no unauthenticated request can return medical-record data.

**Given** I am logged in and have no records
**When** I open the record list
**Then** I see an empty state and an action to create a record
**And** the page is included in `scripts/build-cloudflare-worker.mjs` for Worker delivery.

### Story 1.2: Medical Record Route And Core Model

As a user,
I want medical record data to be owned by a dedicated service,
So that my records are consistently scoped, persisted, and protected.

**Requirements:** FR22

**Acceptance Criteria:**

**Given** the backend starts
**When** `/acp/medical-records` routes are registered
**Then** user-facing routes require `requireAuth`
**And** routes remain thin while domain behavior lives in `medical-record*` services.

**Given** a request tries to access another user's record
**When** the service resolves ownership
**Then** the request is rejected before content is returned
**And** the response does not expose unauthorized record details.

**Given** records are persisted
**When** the implementation stores records
**Then** persistence is hidden behind service interfaces
**And** route handlers, pages, and chat code do not depend on file layout.

### Story 1.3: AI-Assisted Draft Creation

As a user,
I want to create a draft from uploaded files, pasted text, or manual input,
So that 阿福 can help structure my health event before I confirm it.

**Requirements:** FR4, FR5, FR6, FR9, FR10, FR21

**Acceptance Criteria:**

**Given** I start creating a record
**When** I upload an image, upload a report, paste text, or choose manual entry
**Then** the system creates a draft record only after sensitive-processing consent is recorded
**And** manual entry remains available even if OCR or AI is unavailable.

**Given** the input includes a check report
**When** AI整理 needs report information
**Then** existing report analysis is reused through `reportId`
**And** the medical-record flow does not duplicate report parsing or anomaly rules.

**Given** AI suggests a health event type
**When** the draft form is shown
**Then** the type is one of symptom, visit, medication, report, or ai_summary
**And** the user can change the suggested type before saving.

**Given** AI produces structured fields
**When** the draft is shown
**Then** it includes recognized title, type, time, main issue, symptoms, diagnosis, medication, linked report, AI summary, AI tags, and consultation reference notes where available
**And** the page warns that AI整理 is辅助 and requires user confirmation.

### Story 1.4: Confirm And Save Structured Record

As a user,
I want to review and confirm the AI draft or manual fields,
So that only verified health history becomes a confirmed medical record.

**Requirements:** FR5, FR7, FR8, FR9, FR10, FR21

**Acceptance Criteria:**

**Given** I am editing a draft
**When** I modify fields and save
**Then** the service stores a confirmed `HealthEventRecord`
**And** the record contains title, type, occurrence time, main issue, description, symptoms, severity, duration, medical fields, AI fields, consent metadata, and reference toggle.

**Given** a draft has not been confirmed
**When** chat, profile, or staff summary services query usable records
**Then** the draft is excluded
**And** no draft content is presented as fact.

**Given** AI-generated fields have low confidence
**When** they are displayed or saved
**Then** the user can edit them
**And** the saved record preserves source/provenance labels for user input, doctor advice, report-derived facts, and AI summary.

### Story 1.5: Record Detail, Edit, Archive, Delete

As a user,
I want to inspect and manage a saved record,
So that I can keep my health history accurate and remove records I no longer want used.

**Requirements:** FR2, FR3, FR9, FR10, FR11, FR22

**Acceptance Criteria:**

**Given** I open a confirmed record
**When** the detail page loads
**Then** I see base fields, medical fields, AI summary, linked reports, authorization status, and system status
**And** only my own record can be returned.

**Given** I edit or archive a record
**When** I save the change
**Then** the list and detail reflect the updated status
**And** archived records follow the per-record consultation reference toggle.

**Given** I delete a record
**When** the delete action succeeds
**Then** the record is immediately unavailable to chat, profile, and staff summaries
**And** a 180-day audit-minimal tombstone is retained without full medical content.

### Story 1.6: Per-Record Consultation Reference Toggle

As a user,
I want to control whether each confirmed record can be used in later consultation,
So that I decide which history 阿福 may reference.

**Requirements:** FR12, FR13, FR22

**Acceptance Criteria:**

**Given** I view the list or detail for a confirmed record
**When** I change the consultation reference toggle
**Then** the server stores the updated eligibility
**And** future chat context queries honor the toggle.

**Given** a record has reference disabled
**When** chat or internal profile services query usable records
**Then** the record is excluded from consultation context
**And** the list still shows the current toggle state.

**Given** the toggle is changed
**When** the request is processed
**Then** the service verifies ownership and consent
**And** another user cannot change the record.

## Epic 2: 咨询中的病历引用

阿福可以在用户授权范围内引用已确认病历，并明确提示用户，支持本次关闭引用和医疗安全边界。

### Story 2.1: Prompt-Safe Medical Record Context

As a returning user,
I want 阿福 to use my eligible medical records in chat,
So that answers can reflect relevant health history without exposing unnecessary details.

**Requirements:** FR10, FR13, FR21, FR22, FR23

**Acceptance Criteria:**

**Given** I am authenticated and have confirmed reference-enabled records
**When** I ask a health-related question
**Then** `medical-record-context.service` returns a bounded prompt block for my records
**And** raw record storage is not queried directly by `opencode-agent.service.ts`.

**Given** records are draft, deleted, not mine, reference-disabled, or unavailable by consent
**When** context is assembled
**Then** those records are excluded
**And** no unauthorized record content reaches the prompt.

**Given** context includes multiple source types
**When** the prompt block is formatted
**Then** it labels user records, doctor diagnosis/advice, linked report facts, and AI summaries distinctly
**And** low-confidence unconfirmed AI content is not represented as fact.

### Story 2.2: Chat Integration And Reference Notice

As a user in consultation,
I want to know when 阿福 references my medical history,
So that I can understand why the answer is personalized.

**Requirements:** FR13, FR14, FR21, FR22

**Acceptance Criteria:**

**Given** eligible medical-record context is used
**When** 阿福 responds
**Then** the response or chat metadata clearly indicates that historical medical records were referenced
**And** the answer remains in Chinese and follows existing health-answer safety style.

**Given** there are no eligible records
**When** I ask a health question
**Then** 阿福 answers without medical-record context
**And** it does not imply that history was referenced.

**Given** the chat route receives a user id from unauthenticated ACP context
**When** medical-record context is requested
**Then** the context service refuses to load records
**And** only authenticated identity can unlock sensitive record context.

### Story 2.3: One-Turn Disable

As a user,
I want to turn off medical-record reference for the current consultation turn,
So that I can ask without historical context for that answer.

**Requirements:** FR14, FR22

**Acceptance Criteria:**

**Given** the chat UI sends a one-turn disable option
**When** `/acp/chat` processes the request
**Then** the option is passed into `opencode-agent.service.ts` and `medical-record-context.service`
**And** that turn includes no medical-record context.

**Given** a previous turn used medical-record context
**When** I disable reference for the next turn
**Then** the next answer does not continue using the disabled context
**And** the response does not show a referenced-record notice.

**Given** I do not disable reference on later turns
**When** eligible records still exist
**Then** context may be used again according to record toggles and consent.

### Story 2.4: Light Reminder And Safety Guardrails

As a user asking health questions,
I want 阿福 to use my history for light reminders without acting like a doctor,
So that advice remains useful but medically safe.

**Requirements:** FR15, FR23

**Acceptance Criteria:**

**Given** a referenced record suggests follow-up value
**When** 阿福 answers
**Then** it may lightly remind me to record medication feedback or follow-up results
**And** it must not issue strong instructions such as mandatory medication changes.

**Given** my message or record context includes high-risk symptoms, serious anomalies, or prescription-level requests
**When** 阿福 responds
**Then** it recommends offline medical care or doctor/pharmacist consultation
**And** it does not provide diagnosis or prescription-level advice.

**Given** existing health-question and report-anomaly safeguards apply
**When** record-derived context is present
**Then** those safeguards remain active
**And** the final response still includes appropriate medical disclaimer behavior.

## Epic 3: 工作人员授权摘要与访问留痕

用户可以授权医生、健康顾问或客服查看必要摘要，按角色限制范围，并可撤回和查看访问记录。

### Story 3.1: Grant Staff Summary Authorization

As a user,
I want to authorize a staff role to view a bounded medical-record summary,
So that I can get human help without exposing my complete records by default.

**Requirements:** FR16, FR17, FR21, FR22

**Acceptance Criteria:**

**Given** I have confirmed records
**When** I create a staff summary authorization
**Then** the server stores target user, grantee identity or role, role type, scope, expiry, grant time, and revocation status
**And** the default validity is one month unless a supported scope says otherwise.

**Given** I am about to grant staff summary access
**When** the authorization is presented for confirmation
**Then** the page explains purpose, necessity, impact, scope, and expiry
**And** the server records explicit consent before the grant becomes active.

**Given** I have not granted authorization
**When** staff requests my summary
**Then** access is denied by default
**And** no full medical record content is returned.

**Given** authorization is created
**When** the user-facing state is shown
**Then** I can see the active authorization scope and expiry.

### Story 3.2: Role-Scoped Staff Summary View

As authorized staff,
I want to see only the summary fields allowed for my role,
So that I can support the user without unnecessary sensitive exposure.

**Requirements:** FR16, FR18, FR21, FR22

**Acceptance Criteria:**

**Given** I am authorized as doctor or health consultant
**When** I request the user's authorized summary
**Then** I can see the permitted summary and key medical fields
**And** only records within grant scope, not deleted, and user-confirmed are included.

**Given** I am authorized as customer service
**When** I request the user's authorized summary
**Then** I see service-necessary summary only
**And** detailed diagnosis or medication fields are hidden unless explicitly allowed by grant scope.

**Given** role permissions are evaluated
**When** the service determines field visibility
**Then** it uses modeled role-permission values that can later be configured by an operations backend.

### Story 3.3: Access Logging And User Recent Access

As a user,
I want to see who recently accessed my medical-record summary,
So that staff access is transparent and auditable.

**Requirements:** FR19, FR21, FR22

**Acceptance Criteria:**

**Given** staff is authorized and requests a summary
**When** the summary is returned
**Then** a `MedicalRecordAccessLog` is appended before content leaves the service
**And** the log records accessor, role, time, target user, content scope, and access scene.

**Given** I open recent access records
**When** access logs exist
**Then** I see recent viewer role, view time, and viewed scope
**And** this user-visible list is derived from the same audit log.

**Given** the staff summary request fails authorization
**When** access is denied
**Then** no protected content is returned
**And** failure handling does not expose whether specific records exist.

### Story 3.4: Revoke Staff Authorization

As a user,
I want to revoke staff access,
So that staff can no longer view my medical-record summary.

**Requirements:** FR20, FR22

**Acceptance Criteria:**

**Given** I have an active staff authorization
**When** I revoke it
**Then** the authorization is marked revoked server-side
**And** future staff summary requests using that grant are denied.

**Given** staff previously viewed an authorized summary
**When** I revoke access
**Then** historical audit logs remain available
**And** previous chat answers or past logs are not rewritten.

**Given** staff attempts access after expiry or revocation
**When** the service validates the grant
**Then** it rejects access based on expiry or revocation state
**And** deleted records remain excluded regardless of grant state.

## Epic 4: 内部画像与报告复用收敛

病历与现有报告分析、内部画像链路收敛：只引用 `reportId`，不重复报告解析，只有符合条件的病历进入内部上下文。

### Story 4.1: Link Medical Records To Existing Reports

As a user adding a medical record,
I want to associate an existing analyzed report with the record,
So that report facts can support the event without re-uploading or re-parsing.

**Requirements:** FR9, FR10, FR22

**Acceptance Criteria:**

**Given** I have an existing parsed report
**When** I link it to a medical record
**Then** the record stores a `reportId` reference
**And** report indicators, anomaly rules, extracted text, and report AI analysis remain owned by `report.service`.

**Given** the linked report belongs to another user or is unavailable
**When** I try to link it
**Then** the service rejects the link
**And** the record is not saved with an invalid report reference.

**Given** a record displays linked report information
**When** the report summary is shown
**Then** the page uses safe display summaries
**And** it does not copy report analysis into the medical-record source of truth.

### Story 4.2: Internal Profile Contribution From Confirmed Records

As 阿福,
I want eligible confirmed records to inform the internal health profile,
So that later consultations can be more continuous without exposing a new user-facing profile.

**Requirements:** FR13, FR15, FR21, FR22

**Acceptance Criteria:**

**Given** confirmed, reference-enabled records exist
**When** internal profile derivation runs
**Then** it uses a dedicated medical-record profile builder path
**And** only eligible records contribute.

**Given** records are draft, deleted, reference-disabled, or not consented for use
**When** profile derivation runs
**Then** those records are excluded
**And** manual profile fields are not overwritten directly by record logic.

**Given** the profile contribution exists
**When** the user views v1 profile surfaces
**Then** no separate medical-record-derived profile is exposed
**And** the data is used only for internal consultation context.

### Story 4.3: Shared Context Eligibility Rules

As a developer maintaining 阿福 context,
I want one eligibility policy for chat, profile, and summaries,
So that records do not drift across product paths.

**Requirements:** FR11, FR13, FR20, FR21, FR22

**Acceptance Criteria:**

**Given** a record changes status, reference toggle, consent, ownership, or deletion state
**When** chat, profile, or staff summary code evaluates it
**Then** all paths use the same server-side eligibility rules
**And** no path includes a record that another path correctly excludes.

**Given** a record is deleted
**When** any context-producing service runs
**Then** the record is unavailable to chat, profile, and staff summary
**And** only its audit-minimal tombstone remains.

**Given** consent is missing or revoked
**When** context is requested for that purpose
**Then** the service excludes the record
**And** the user can re-enable use only through the appropriate consent or toggle path.

### Story 4.4: Report And Health Safety Regression Tests

As a developer,
I want focused tests around report reuse and medical-record context safety,
So that new病历 behavior does not regress existing health/report logic.

**Requirements:** FR9, FR10, FR13, FR15, FR21, FR23

**Acceptance Criteria:**

**Given** medical-record report linking is implemented
**When** backend tests run
**Then** tests prove report parsing remains owned by existing report services
**And** no medical-record test expects duplicated indicator extraction.

**Given** medical-record context contributes to chat or profile
**When** tests cover draft, deleted, disabled, unauthenticated, and unconsented records
**Then** those records are excluded from prompt/profile/summary output
**And** authenticated eligible records are included with provenance labels.

**Given** existing health-question and report-anomaly safeguards exist
**When** record-derived context is present in tests
**Then** high-risk and prescription-level scenarios still trigger offline-care or doctor/pharmacist guidance
**And** `npm run build` inside `acp-gateway` succeeds.
