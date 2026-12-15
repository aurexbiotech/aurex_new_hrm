# Fresh deployment: Hostinger web and separate backend services

The selected complete deployment is now the [single-VPS profile](vps/README.md). This page remains the alternative for Hostinger managed web hosting with separately provisioned AWS services.

## Repository layout

```text
apps/web/                 Next.js website and browser API gateway
apps/api/                 NestJS business API
apps/worker/              Outbox, SQS and file scan processing
packages/contracts/       Shared validation and permissions
packages/domain/          Shared authentication/runtime primitives
packages/db/prisma/       PostgreSQL schema and versioned migrations
deployment/env/           Production configuration templates, no live secrets
scripts/                  Local launchers, packaging and deployment checks
tests/                    Unit, integration, browser and deployment checks
docs/                     Architecture, operating notes and implementation status
dist/hostinger/           Generated web deployment; never edit or commit
```

Keep the pnpm workspace at the repository root. Moving `apps/web` out of it breaks shared package resolution. `.env`, `.data`, generated output and filled-in `deployment/env/*.env` stay out of Git; filled-in deployment environment files are also excluded from Docker builds.

## 1. Prepare external services

Provision PostgreSQL, API hosting, a continuously running worker host, Cognito, S3 quarantine and clean buckets, SQS and a reachable ClamAV service. Use the same database/schema and identity configuration across services, with separately scoped database credentials. Configure AWS workload identities or the hosting provider's supported credential mechanism for S3/SQS; bucket names alone do not grant access. See [production operation notes](../docs/deployment.md) for the required permissions and remaining acceptance work.

Hostinger's single web process serves Next.js only. `pnpm run build` compiles the API and worker but does not start them or provision a database. The local `aurex@gmail.com` account belongs to development and is not created in production. Production uses Cognito and requires organization/user/role provisioning by an administrator.

## 2. Configure each service

Use Node.js 24.x and pnpm 11.25.0. Start from the matching files in `env/`: `web.env.example`, `api.env.example`, `worker.env.example`, and `migration.env.example`. Copy these to the corresponding `.env` names for private preflight use, replace every `REPLACE_*` value, then enter the actual values in each hosting provider's secret/environment settings. Do not upload this workstation's development `.env`.

Generate `SESSION_KEY` as 32 cryptographically random bytes encoded as 64 hexadecimal characters. Keep it stable across web instances and restarts. Rotating it invalidates existing sessions. Register the exact Cognito callback URL:

```text
https://original-hotpink-cattle-38.hostingersite.com/api/auth/callback
```

Validate private environment files without printing their values:

```sh
node --env-file=deployment/env/web.env scripts/check-deployment.mjs web
node --env-file=deployment/env/api.env scripts/check-deployment.mjs api
node --env-file=deployment/env/worker.env scripts/check-deployment.mjs worker
```

Alternatively, with variables already injected by your platform, run `pnpm check:deploy web` (or `api`/`worker`). These checks validate configuration structure; they do not prove that external services are reachable or authorized.

## 3. Install, verify and build one source revision

```sh
pnpm install --frozen-lockfile
pnpm db:generate
pnpm typecheck
pnpm test
pnpm test:deploy
pnpm run build
pnpm test:web-start
```

The build uses Webpack and produces `dist/hostinger/standalone/server.js`, `dist/hostinger/static`, `apps/api/dist/main.js`, and `apps/worker/dist/main.js`. Keep each backend's workspace dependency files with it; uploading only `main.js` is insufficient. Prefer the Dockerfile `services` target on a container host, which retains the workspace. Use `node apps/api/dist/main.js` for the API and `node apps/worker/dist/main.js` for the worker. The equivalent root scripts are `pnpm start:api` and `pnpm start:worker`. On a source-based Node host, set repository root `./`, install workspace dependencies and use the same build command.

`compose.yaml` is optional local infrastructure, not the production deployment. The Dockerfile's `web` target is available for alternate hosting; Hostinger builds its own Linux web artifact. Do not upload Windows build folders to Linux.

## 4. Migrate the external database once

Back up the database before changes. Run this from the installed build workspace or the `services` image using the dedicated migration credentials:

```sh
node --env-file=deployment/env/migration.env scripts/deploy-database.mjs
```

With platform-provided `NODE_ENV=production` and `DATABASE_URL`, use `pnpm db:deploy`. This command runs committed migrations without starting a local database or inserting development accounts. `pnpm db:migrate`, `pnpm db:seed`, `pnpm setup`, and `pnpm dev` are workstation/development commands.

## 5. Start API and worker, then deploy the Hostinger web app

Check the API's `/api/v1/health/live` and `/api/v1/health/ready`, confirm worker startup and cloud/scanner connectivity, then point the web service's `API_URL` at the deployed API's base URL (do not append `/api/v1`). The browser communicates through the web gateway; its session database must also be reachable from Hostinger.

| Hostinger field    | Value                                       |
| ------------------ | ------------------------------------------- |
| Branch             | `main`                                      |
| Repository root    | `./`                                        |
| Framework          | `Next.js`                                   |
| Node.js            | `24.x`                                      |
| Package manager    | `pnpm`                                      |
| Build command      | `pnpm run build` (script selector: `build`) |
| Output directory   | `dist/hostinger`                            |
| Entry if requested | `server.js`                                 |
| Start if requested | `pnpm start`                                |

Save the web template's real environment values in Hostinger and redeploy. Changing repository metadata does not replace saved Hostinger settings. For an explicit generic Node deployment, use `Other` with the same root/build/output and `server.js` entry. See [Hostinger details](../docs/hostinger.md).

## 6. Accept the deployment

Verify web `/api/health`, `/login`, CSS/JavaScript, Cognito sign-in, dashboard/API reads, permission controls, and a complete upload/scan/download workflow. Liveness alone is not full project acceptance. Record the Git revision and migration version. If every web route returns 503 after publishing, inspect Hostinger **Runtime logs** and `hbuilds/current/nodejs/stderr.log`; build logs alone cannot identify a live startup failure. Keep the previous compatible release and database backup available for recovery.

Web `/api/health/ready` checks configuration, the session table and upstream API readiness. A 503 from that endpoint with a 200 from `/api/health` means the web process is running but full application dependencies are not ready. An unfinished configuration displays an administrator contact message on `/login` rather than offering a sign-in action that leads to an error response. Provision the actual services; do not replace missing providers with example URLs or production development accounts.
