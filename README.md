# AUREX operations platform

Implementation of the approved Next.js / NestJS / PostgreSQL architecture. This repository contains a working local foundation and the first business workflows, not a completed ERP or an AWS deployment.

## Run locally

On this workstation, `./scripts/start-local.ps1` reuses the Node 24 runtime recorded during setup, so you do not need to replace the system-wide Node installation. Dependencies are already installed. For a fresh checkout, use the setup commands below first.

Use **Node.js 24** and **pnpm 11.25.0**. The system Node installation on this workstation is version 22; switch to Node 24 before running the commands below. Development and verification in this chat use the Codex-bundled Node 24 runtime.

```powershell
pnpm install --frozen-lockfile
pnpm run setup
pnpm db:generate
pnpm dev
```

Open **http://127.0.0.1:3000**. Sign-in details for four generated development accounts are stored in **`.data/dev-credentials.json`**. Passwords are randomly generated and never committed. Use the administrator to create records, then the separate operations manager to approve them. The operator and auditor demonstrate restricted access.

The launcher starts a loopback-only portable PostgreSQL **17** server if an existing server is not available, applies migrations, seeds development accounts, then starts the API, worker and web app. Docker is optional for local development. Production uses a deployed PostgreSQL service with separately scoped runtime identities. Stop the launcher with Ctrl+C.

API health: `http://127.0.0.1:4000/api/v1/health/ready`. Development API documentation: `http://127.0.0.1:4000/docs`. The browser calls the Next.js BFF; it never receives the upstream access token.

## Working features

- Local password sign-in, encrypted server sessions, sign-out and server-side roles/organization scoping.
- Configurable Cognito authorization-code/PKCE adapter; live Cognito acceptance is still pending.
- Administrator account creation, role assignment and deactivation; active account state is checked on every API request.
- Departments, employees, locations, customers/distributors, vendors and products: create, edit, list, search and optimistic version checks.
- Vendor draft/submission/independent approval/rejection, with self-review denied.
- Purchase order creation and independent approval; partial/full receipts; serial/batch validation; stock ledger and receipt traceability.
- Atomic idempotency, append-only audit events, transactional outbox, notifications, exhausted-job visibility and controlled replay.
- Private file upload, MIME validation, quarantine, ClamAV scan integration and owner-only download after a clean result.

## Scanner setup

No antivirus scanner is installed on this workstation. Until ClamAV is available, uploads remain blocked and eventually enter the exhausted-job queue. This is intentional; the app never substitutes a fake clean result. With Docker installed, `docker compose up -d scanner` starts the development scanner. Wait for definitions to load, then retry exhausted scan jobs under Background jobs.

To use the optional PostgreSQL container, add `POSTGRES_PASSWORD` to `.env` using the password from the generated local `DATABASE_URL`, then run `docker compose up -d postgres`. Never run portable PostgreSQL and the container on the same port simultaneously.

## Validate

```powershell
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
pnpm test:web-start
pnpm test:built
pnpm exec playwright install chromium
pnpm test:e2e
```

Integration checks create an isolated `aurex_test_<timestamp>` database and use synthetic records. Browser tests use separate ports 3010/4010 and their own database, and compiled-service checks use a third isolated database. They exercise cross-organization isolation, review permissions, duplicate requests, concurrent receipts, database constraints, audit immutability and file quarantine. The scanner is injected only in the isolated test suite; normal application execution always calls ClamAV. See [verified checks](docs/verification.md) for results and limits.

## Repository

| Path                 | Purpose                                                                   |
| -------------------- | ------------------------------------------------------------------------- |
| `apps/web`           | Next.js interface, authentication callback, BFF and encrypted sessions    |
| `apps/api`           | NestJS API, permissions, validated commands and business transactions     |
| `apps/worker`        | Transactional outbox dispatcher, scan jobs, notifications and SQS adapter |
| `packages/contracts` | Shared Zod contracts and permission catalog                               |
| `packages/domain`    | Credential/session primitives and runtime safety policy                   |
| `packages/db`        | Prisma 7 client, PostgreSQL schema, migrations and development seed       |
| `tests`              | Unit, isolated integration and browser acceptance tests                   |
| `docs`               | Phase status, operating instructions and development decisions            |

## Continue phase by phase

See [phase status](docs/phase-status.md) for implemented versus outstanding requirements. Complete the remaining Phase 1 cloud/scanner acceptance and Phase 2 document relationships/import controls, then finish Phase 3 stock reservations, transfers, returns, counts and barcode printing before starting sales/finance. Later phases are not represented by fabricated dashboards or placeholder transaction APIs.

## Deployment boundary

The selected complete rollout is now the [single-VPS deployment](deployment/vps/README.md): PostgreSQL, web, API, worker, ClamAV and HTTPS, with production password authentication. This profile requires `DEPLOYMENT_PROFILE=single-node`; development authentication remains forbidden in production. Provisioning and live VPS acceptance are required before claiming the full service is deployed.

For a fresh rollout with **Hostinger web and separately hosted API, worker and PostgreSQL**, follow the [deployment sequence and environment templates](deployment/README.md). Validate each service with `pnpm check:deploy web|api|worker`, use `pnpm db:deploy` for production migrations, and use `pnpm start:api` / `pnpm start:worker` for compiled backend processes.

For Hostinger's web process, use the [Hostinger runtime settings](docs/hostinger.md). `pnpm run build` now also produces `dist/hostinger`, with `server.js` and the browser assets included. `pnpm start` starts the web process only. Select Node.js 24.x in the hosting panel; source metadata does not override a saved Node.js 22 choice.

The Dockerfile defines `services` and `web` targets. The services image runs either API, worker or the migration job through its task command. The web target uses the Next.js standalone build. GitHub Actions defines validation and image-build gates; it does not provision resources or deploy anything.

The default AWS production profile rejects development authentication, local files and the database-only queue. Required runtime configuration is described in [deployment notes](docs/deployment.md). AWS infrastructure, database role grants, live identity provisioning, staging acceptance and restore tests are required for that profile. The single-VPS profile has its own deployment and acceptance steps. Do not use development accounts or data in production.
