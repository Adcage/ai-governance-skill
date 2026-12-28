# Changelog

All notable changes to `ai-governance-skill` (`ai-project-governance`) will be documented in this file.

## [v0.2.2] - 2026-12-28

### Improvements & Fixes

- **Unified `/api` Route Prefix & Pass-Through Proxy Alignment**:
  - Updated `templates/base/.agent/engineering.md`, `templates/modules/multi-service-worker/.agent/server-rules.md`, `references/capabilities/backend.md`, and `templates/base/docs/runbooks/local-dev.md` to explicitly standardize backend HTTP/SSE business routes under the `/api` prefix (keeping `/healthz`, `/readyz`, and dev-only API docs at root).
  - Updated `SKILL.md` Step 2 and `references/capabilities/backend.md` so the AI defaults to `/api` and asks users whether versioned API prefixes (such as `/api/v1`) are needed (typically only for mobile apps, desktop clients, or multi-version public APIs).
  - Updated `templates/modules/frontend-web/.agent/frontend-rules.md`, `references/capabilities/frontend.md`, and `references/stack-presets.md` to clarify that dev proxies (e.g., Vite `server.proxy['/api']`) and production reverse proxies pass `/api` through verbatim without path rewriting, and that frontend HTTP clients keep `baseURL` empty (`''`) when generated OpenAPI paths already include `/api/...` to prevent `/api/api/...` double prefixes.

## [v0.2.1] - 2026-12-28

### Improvements & Fixes

- **Plain-Language User Questioning Rules (`SKILL.md` & `references/`)**:
  - Added explicit plain-language communication rules in `SKILL.md` Step 2 and Red Flags, requiring the AI to explain every option's practical impact clearly instead of repeating internal shorthand, rule IDs, or template directory names to users.
  - Replaced internal letter labels and opaque IDs (`模式 A` / `模式 A+B`, `方案 A` / `方案 B`, `Pack A~F`, `CAP-*-*`, `层 1/2`, `形态 A/B`, `参考示例 A/B`) across `SKILL.md`, `references/capabilities/*`, `references/rule-catalog.md`, `references/stack-presets.md`, `README.md`, `templates/base/docs/architecture.md`, and `templates/modules/frontend-web/design-demos/README.md` with clear, self-explanatory Chinese descriptions.
- **Anti-Regression Check in Self-Test (`self-test/verify-all.mjs`)**:
  - Added automated regex assertions ensuring internal letter labels and opaque capability IDs cannot regress into `SKILL.md`, `README.md`, `references/capabilities/*`, `references/rule-catalog.md`, or `references/stack-presets.md`.

## [v0.2.0] - 2026-12-28

### New Features

- **Stack-Agnostic Engineering Capability Catalog (`references/capabilities/`)**
  - Added domain-split capability catalogs (`README.md`, `backend.md`, `frontend.md`, `desktop-native.md`, `plugin-extension.md`, `cross-stack.md`) defining capability contracts, skip conditions, acceptance criteria, gate linkages, and model-driven selection criteria without hardcoding specific third-party libraries.
  - Added project-shape default recommendation profiles, including the default contract closed-loop trio for separated frontend-backend projects (`CAP-BE-01` runtime API docs + single-source schema, `CAP-FE-01` contract-driven API client codegen, `CAP-FE-02` unified HTTP/stream transport wrapper) plus backend dev hot-reload / optional runtime config reload (`CAP-BE-02`).
  - Expanded coverage for desktop/native apps (`CAP-DT-01~05`: IPC single channel, OS keyring, local path & recovery safety, window lifecycle, build cache cleanup), host plugins & browser extensions (`CAP-PL-01~03`: host-native reuse, compatibility adapter layer, isolated sandbox & clean lifecycle), frontend i18n (`CAP-FE-05`), database governance (`CAP-BE-06`), `doctor`/`smoke` checks (`CAP-OPS-02`), and multi-manifest version sync (`CAP-OPS-03`).
- **A / A+B Dual Delivery Modes in `SKILL.md` & Base Templates**
  - Updated `SKILL.md` to scan existing engineering capabilities in Step 1, propose 3–6 tailored missing capabilities in Step 2, and let users choose Mode A (blueprint-only in `docs/architecture.md` & `.agent/*`) or Mode A+B (blueprint + confirmed minimal runnable scaffolds).
  - Added `{{SLOT_ENGINEERING_CAPABILITIES}}` to `templates/base/docs/architecture.md` and `{{SLOT_EXTRA_ENDPOINTS}}` to `templates/base/docs/runbooks/local-dev.md`.
  - Marked `references/stack-presets.md` explicitly as non-mandatory reference examples and added backend hot-reload & runtime API docs reference patterns.

### Improvements & Fixes

- **TypeScript Declaration for Vite `/demo` Plugin**: Added `templates/modules/frontend-web/scripts/vite-design-demos-plugin.d.mts` so TypeScript Vite configs pass `tsc --noEmit` out of the box.
- **Rust Support in Base Static Gate**: Added `target` to default `ignoreDirs`, added `src-tauri/src` and `crates` to default `codeDirs` in `rules.config.mjs`, and extended `LOG001` in `check-rules.mjs` to catch bare Rust `println!`, `eprintln!`, `print!`, `eprint!`, and `dbg!` calls.
- **Self-Test Coverage**: Extended `self-test/verify-all.mjs` to assert `references/capabilities/` completeness, `vite-design-demos-plugin.d.mts` presence, new template slots zero-leftover, and Rust `target/` ignore + `LOG001` detection.

## [v0.1.0] - 2026-12-24

Initial public release of the **AI Project Governance Skill & Embedded Template Kit**.

### New Features

- **Interactive Skill Bootstrapper (`SKILL.md` + `references/`)**
  - Silent workspace detection followed by a 4-group interactive rule & module selection workflow (supports adapting to different tech stacks and developer preferences without forcing personal defaults).
  - Mandatory `AGENTS.md` baseline rule enforcing **real-time spec-code synchronization** and conflict resolution to prevent documentation drift.
  - Built-in `rule-catalog.md` (Core Baseline + Pack A–F) and `stack-presets.md` (Makefile / `package.json`, unified root `.env` loading, offline contract drift verification, and Docker Compose single-entrypoint presets).

- **Universal Base Governance Skeleton (`templates/base/`)**
  - Lean `AGENTS.md` routing entry, `.agent/code-map.md`, `.agent/engineering.md` (unified abstraction base, anti-rot full-migration discipline, universal full-stack logging rules, and worktree-safe hot-reload boundaries), `.agent-memory/MEMORY.md`, `configs/.env.example`, `.githooks/pre-commit`, `.editorconfig`, `.gitattributes`, and `.gitignore`.
  - Five-tier `docs/` lifecycle layout (`architecture.md`, `design/`, `features/backlog.md`, `plans/{active,completed,reports}/`, `runbooks/local-dev.md`).
  - Zero-dependency cross-platform static gate engine (`scripts/check-rules.mjs` + `scripts/rules.config.mjs`) supporting `ENV001`, `DOC001/002`, `COMMENT001`, `LOG001`, `FE001~003`, `ARCH001/002`, `DATA001`, `SEARCH001/002`, and `RULES001/002` (fingerprinted exception auto-cleanup).

- **Four Pluggable Architecture Modules (`templates/modules/`)**
  - `frontend-web`: 3-tier UI encapsulation rules, shared component registry, interaction safeguards, isolated `design-demos/` sandbox, and serve-only Vite `/demo` preview plugin (`scripts/vite-design-demos-plugin.mjs`).
  - `browser-testing`: Unified `/tests/browser/` Playwright harness (`cli.mjs`, `live`/`mocked` fixtures, role auth bootstrap, checkpoint screenshots & automatic failure diagnostics isolated in `.tmp/browser/<run-id>/`, ESM sub-app dependency fallback resolver) plus `BROWSER001/002` anti-scatter gates.
  - `multi-service-worker`: Control-plane vs. zero-port worker isolation (`ARCH001`) and host-agnostic core engine decoupling (`ARCH002`).
  - `heavy-business`: Single write-entrypoint registry (`.agent/workflow-rules.md`), business domain docs (`docs/business/`), `docs/database.md`, and `docs/user-guide/`.

- **End-to-End Sandbox Self-Test Suite (`self-test/verify-all.mjs`)**
  - Automated OS-temp sandbox verification covering zero leftover slots, all 13 static rule positive/negative checks, `BROWSER001/002`, `/demo` HTTP preview & traversal protection, and real headless browser click-through with checkpoint/failure forensics.
