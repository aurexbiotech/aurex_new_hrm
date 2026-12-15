# AUREX operations platform

Next.js 16, React, NestJS, Prisma 7 and MySQL. The production target is Hostinger managed Node.js hosting with its included MySQL and cron services. Implemented workflows cover administration, directories, purchasing, receipts, inventory, audit and notifications. Later ERP phases remain listed in [phase status](docs/phase-status.md).

## Production

Follow [Hostinger deployment](docs/hostinger.md). Web and API controllers run in one Node.js 24 process; scheduled processing uses Hostinger cron. No VPS, PostgreSQL, external API or Cognito is required by this profile. Uploads are disabled until a real malware scanner is configured. The Documents page explains this restriction; upload requests return 409.

## Local development

Use Node.js 24, pnpm 11.25.0 and a running local MySQL 8.4 or MariaDB 11.4 server. The launcher connects to MySQL; it does not install a server. Run `pnpm install --frozen-lockfile`, `pnpm setup`, then edit the ignored `.env` with your database credentials. Test accounts need permission to create isolated test databases. Optional Docker services are in `compose.yaml`; set the two MySQL passwords before starting them.

Run `pnpm db:generate` and `pnpm dev`, then open http://127.0.0.1:3000. Development accounts are generated into `.data/dev-credentials.json`. Development runs separate web/API/worker processes; production uses the Hostinger profile.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm test:deploy
pnpm test:integration
pnpm build
pnpm test:web-start
pnpm test:built
pnpm test:hostinger
pnpm exec playwright install chromium
pnpm test:e2e
```

Tests use uniquely named loopback MySQL databases and synthetic data. Never point tests at production credentials. `test:hostinger` verifies production bootstrap, login, all workspace pages, in-process API and protected scheduled processing. See [verification](docs/verification.md).

## Repository

| Directory                              | Purpose                                                     |
| -------------------------------------- | ----------------------------------------------------------- |
| apps/web                               | UI, BFF, encrypted sessions and protected cron route        |
| apps/api                               | NestJS controllers, authorization and business transactions |
| apps/worker                            | Outbox, retries and bounded scheduled processing            |
| packages/db                            | MySQL Prisma client, migrations and administrator bootstrap |
| packages/contracts and packages/domain | Validation, permissions and runtime policy                  |
| deployment/hostinger.env.example       | Current production template                                 |
| deployment/archive/postgresql          | Historical architecture; incompatible with current schema   |

This rollout uses a fresh MySQL database. Existing local PostgreSQL data is retained untouched; it is not migrated automatically.
