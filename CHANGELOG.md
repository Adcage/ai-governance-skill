# Changelog

All notable changes to `ai-governance-skill` (`ai-project-governance`) will be documented in this file.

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
