# ADR 0001: transactional modular foundation

Status: implemented locally. Business rules and cloud acceptance remain separately tracked in the phase status document.

## Decision

Use pnpm workspaces with Next.js 16 / React 19, NestJS 11, TypeScript 5.9, Prisma 7, and PostgreSQL 17 on Node 24. Web, API and worker are separate processes. Core business writes stay in one relational database transaction. Share validation contracts and reviewed domain helpers rather than exposing ORM records directly to the browser.

The Nest application uses explicit `@Inject` declarations so its dependency graph works in the esbuild/tsx toolchain without relying on emitted constructor metadata. Prisma generates TypeScript imports with `.ts` extensions, which the web bundler can resolve consistently. Service builds bundle workspace packages but keep runtime dependencies external.

## Integrity and access

Mutating requests carry an idempotency key scoped to organization and actor. A transaction-level advisory lock serializes duplicate keys; response, business write, audit and outbox event commit together. Database constraints and independent approval checks back the application validation. Audit records reject updates and deletion.

Identity tokens are checked in the API and then mapped to an active local account and permissions. The browser has only an opaque HttpOnly cookie. Tokens are encrypted in the server-side session store. Origin checks protect state-changing BFF routes. Development identity is refused in production.

Background work uses PostgreSQL outbox delivery locally and an SQS adapter for production. Both paths deduplicate processed event IDs. Files remain quarantined until a real scanner approves them. Scanner unavailability causes retries and ultimately an exhausted job, never a clean result.

## Consequences and pending acceptance

The local portable database removes a Docker dependency from development; its npm wrapper is not a production database distribution. Production uses managed PostgreSQL and isolated IAM/database identities. Live Cognito, S3, SQS, ClamAV, container execution, infrastructure provisioning and disaster recovery still require staging acceptance. Their absence is reflected in phase status rather than hidden behind mock production integrations.
