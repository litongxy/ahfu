---
project_name: 'ahfu2'
user_name: 'Litongb'
date: '2026-06-28'
sections_completed: ['technology_stack', 'discovery_summary', 'language_rules', 'framework_rules', 'testing_rules', 'quality_rules', 'workflow_rules', 'anti_patterns']
existing_patterns_found: 12
scope: 'Main ahfu2 health assistant app; ai-job-gitee is treated as a separate subtree unless explicitly selected.'
status: 'complete'
rule_count: 41
optimized_for_llm: true
---

# Project Context for AI Agents

_This file contains critical rules and patterns that AI agents must follow when implementing code in this project. Focus on unobvious details that agents might otherwise miss._

---

## Technology Stack & Versions

### Scope Boundary

- Treat the main `ahfu2` health assistant app as the BMAD-managed scope unless the task explicitly says otherwise.
- Main scope includes `acp-gateway/`, `chat.html`, `pages/`, `styles/`, `scripts/`, `data/`, `questions/`, `docs/`, `miniprogram-shell/`, `cloudflare/`, and `specs/`.
- Treat `ai-job-gitee/` as a separate product subtree. Do not import its Vue/Spring Boot conventions into the health assistant context unless the task targets that subtree.
- `backend/` exists, but the active main backend surface discovered so far is `acp-gateway/`; verify before changing `backend/`.

### Main Health Assistant Surface

- Runtime: Node.js project surfaces with TypeScript 5.3.3 where backend code is used.
- Gateway: `acp-gateway`, Express 4.18.2, CommonJS TypeScript, strict mode enabled, output to `acp-gateway/dist`.
- Gateway dependencies: `helmet`, `cors`, `dotenv`, `ioredis`, `multer`, `pdf-parse`, `jspdf`, `jspdf-autotable`, `uuid`, `yaml`, `@opencode-ai/sdk`.
- Gateway tests: Jest 29.7.0 with `ts-jest`; `npm test` runs `npm run build` first and then `jest --runInBand`.
- Static app: `chat.html`, `pages/**/*.html`, `styles/common.css`, `scripts/auth-client.js`, and `data/recipes.js`.
- Cloudflare worker build: edit source static files or `scripts/build-cloudflare-worker.mjs`; regenerate `cloudflare/worker.generated.mjs` instead of hand-editing it.
- WeChat shell: `miniprogram-shell` wraps the H5 chat URL in a web-view and exchanges `wx.login` code for `/acp/auth/mini-program/login`.
- Knowledge base: Chinese Markdown health QA content under `questions/`; product and flow PDFs plus project docs under `docs/`.
- Existing specs: `.specify` workflow artifacts under `specs/001-*` through `specs/006-*`.

### Secondary Subtree

- `ai-job-gitee` contains a separate AI job-hunting product: Vue 3.4.14 + Vite 5.0.11 + Pinia 2.1.7 frontend, and a Java 17 Spring Boot 3.2.5 backend.
- Only document or modify `ai-job-gitee` rules when the task explicitly targets that subtree.

## Discovery Summary

### Existing Project Shape

- `acp-gateway/src/index.ts` is the main API/static server entry point. It configures Helmet CSP, CORS, JSON body limits, static serving, optional Redis-backed sessions, auth middleware, ACP protocol injection, and route registration.
- `acp-gateway/src/routes` owns HTTP routes; `acp-gateway/src/services` owns domain behavior and data access helpers.
- `acp-gateway/src/protocol` owns ACP parsing and session management.
- Static user pages live in `pages/` and use shared CSS variables/components from `styles/common.css`.
- Auth bootstrap and browser token handling are centralized in `scripts/auth-client.js`.
- Report parsing, health recommendations, knowledge search, content recommendation, and user profile persistence are service-layer responsibilities.

### Existing Patterns Found

- Strict TypeScript is enforced in `acp-gateway/tsconfig.json`; backend additions must satisfy `npm run build`.
- Express route handlers return JSON envelopes with `code`, `data`, `message`, and/or ACP protocol error responses depending on endpoint family.
- Authentication is permissive by default: `authenticateRequest` attaches claims when a Bearer token is present; strict protection is opt-in via `requireAuth`, `requireAuthIfEnabled`, or endpoint-specific scope checks.
- User scope checks use `resolveRequestUserId` and `isUserScopeAllowed`; authenticated users must not access another user's session or data.
- Redis is optional. If Redis connection fails, sessions fall back to in-memory storage.
- Static pages assume absolute asset paths such as `/styles/common.css` and `/scripts/auth-client.js`.
- Frontend state is stored defensively with `localStorage` and `sessionStorage` wrappers that swallow restricted-storage errors.
- Mobile UI uses Chinese copy, `zh-CN`, shared green health-brand tokens, compact card/list patterns, and bottom navigation.
- Cloudflare generated worker assets are not hand-authored; edit source static files or `scripts/build-cloudflare-worker.mjs`, then regenerate.
- Tests for compiled TypeScript services load files from `acp-gateway/dist`, so build must happen before test execution.
- Health knowledge matching includes Chinese synonyms, stop phrases, and domain-specific normalization. Avoid replacing this with naive keyword matching.
- Report parsing tests assert exact extracted values and "do not invent data" behavior for non-report PDFs and ambiguous report text.

## Critical Implementation Rules

### Language-Specific Rules

- Keep `acp-gateway` TypeScript strict-compatible. New backend code must pass `npm run build` inside `acp-gateway/`.
- Use CommonJS-compatible TypeScript patterns in `acp-gateway`; do not switch the gateway to ESM unless the full build/runtime path is updated.
- Keep route handlers thin. Put domain behavior in `acp-gateway/src/services`, route wiring in `acp-gateway/src/routes`, and ACP/session primitives in `acp-gateway/src/protocol`.
- Preserve Chinese domain text in health QA, report explanations, auth errors, and user-facing static pages unless the task explicitly asks for translation.
- Do not replace Chinese synonym, stop-phrase, or report parsing logic with naive substring matching.

### Framework-Specific Rules

- Express middleware order is load-bearing: Helmet/CORS/body parsing, then static serving, then auth attachment, then ACP protocol/session injection, then `/acp/*` routes.
- Do not require login globally before static pages; auth is permissive by default and strict only where `requireAuth`, `requireAuthIfEnabled`, or scope checks are used.
- User-scoped endpoints must use `resolveRequestUserId` and/or `isUserScopeAllowed` so authenticated users cannot access another user's data.
- Redis must remain optional; session behavior must still work with the existing in-memory fallback.
- Static pages use absolute asset paths like `/styles/common.css` and `/scripts/auth-client.js`; keep them compatible with both Express static serving and Cloudflare worker packaging.
- Browser auth logic belongs in `scripts/auth-client.js`; page scripts should consume `window.AcpAuth` instead of duplicating token parsing/storage logic.
- New static pages or shared assets must be added to `scripts/build-cloudflare-worker.mjs` when they need to work from the generated Cloudflare worker.
- WeChat miniprogram login passes `mp_token` through the web-view URL hash; keep H5 bootstrap token handling compatible with that flow.

### Testing Rules

- Run tests from `acp-gateway/`; `npm test` builds first and then runs Jest with `--runInBand`.
- Service tests load compiled files from `acp-gateway/dist`, so do not skip `npm run build` before tests.
- Add or update focused Jest tests when changing report parsing, health knowledge matching, recommendations, web search, pantry recipes, auth scope, or OpenCode agent behavior.
- Report parsing tests must assert exact extracted values and guard against invented indicators.
- Preserve edge coverage for mojibake PDFs, non-report PDFs, educational guidance pages, personal-history sections, historical-comparison sections, narrative conclusions, qualitative urine values, and severity grading.
- Health knowledge tests should cover Chinese synonyms, stop phrases, punctuation normalization, prefix/suffix stripping, and indirect colloquial questions.
- Keep PDF/report parsing fixtures under existing `acp-gateway/uploads/reports` conventions unless a task deliberately introduces a cleaner fixture path.
- Avoid broad snapshot tests for health/report logic; prefer explicit assertions for names, values, anomaly flags, severity, and suggestions.

### Code Quality & Style Rules

- Keep shared mobile UI tokens and layout primitives in `styles/common.css`; page-level CSS should extend them instead of redefining the design system.
- Static pages should keep `zh-CN`, mobile-first layout, shared bottom navigation patterns, and compact health-brand visual language.
- Do not hand-edit generated or runtime output files such as `cloudflare/worker.generated.mjs`, `acp-gateway/dist`, `.runtime-logs`, or report JSON uploads unless the task explicitly targets generated artifacts.
- Keep comments sparse and only for non-obvious parsing, matching, auth, or compatibility logic.
- Keep new implementation close to existing ownership boundaries: routes in `routes`, domain logic in `services`, protocol/session concerns in `protocol`, shared browser auth in `scripts/auth-client.js`.

### Development Workflow Rules

- Before backend verification, run commands from `acp-gateway/`: `npm run build` and, when behavior changes, `npm test`.
- When adding static pages/assets that must deploy on Cloudflare Worker, update `scripts/build-cloudflare-worker.mjs` and regenerate the worker.
- Preserve existing dirty worktree changes that are unrelated to the task; do not revert user edits.
- Keep BMAD artifacts under `_bmad-output/`; do not mix planning or implementation artifacts into source directories.
- For broad or ambiguous requirements, route through BMAD planning artifacts before implementation; for small scoped changes, `bmad-quick-dev` is acceptable.

### Critical Don't-Miss Rules

- Do not mix `ai-job-gitee` conventions into the main health assistant app.
- Do not make Redis, WeChat config, or production-only auth requirements mandatory for local development.
- Do not bypass user scope checks on authenticated data paths.
- Do not simplify health-report parsing or knowledge matching without preserving existing edge-case tests.
- Do not translate or rewrite Chinese medical/user-facing content unless asked; wording often carries domain meaning.
- Do not add a static route/page without checking both Express static serving and Cloudflare worker packaging.
- Do not move browser token storage/parsing out of `scripts/auth-client.js` into individual pages.
- Do not assume `backend/` is the active service for a main health assistant change without verifying the request and code path.

---

## Usage Guidelines

**For AI Agents:**

- Read this file before implementing code in the main `ahfu2` health assistant app.
- Follow all scope boundaries before reading or modifying files.
- Prefer the more restrictive rule when auth, user scope, report parsing, or health-domain text is involved.
- Update this file when a new project-level convention becomes stable.

**For Humans:**

- Keep this file lean and focused on rules agents would otherwise miss.
- Update it when the technology stack, deployment path, or ownership boundaries change.
- Create a separate context if BMAD starts managing `ai-job-gitee`.

Last Updated: 2026-06-29
