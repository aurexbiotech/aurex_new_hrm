# Single-VPS deployment

One Linux VPS runs Caddy HTTPS, Next.js, NestJS, PostgreSQL, the worker and ClamAV. The explicitly selected `single-node` profile uses production email/password authentication, persistent local file volumes and a PostgreSQL outbox queue. Cognito, S3 and SQS are not required for this profile. This is not a highly available deployment; off-server backups and restore verification remain necessary.

## Prepare and start

Use Linux with Docker Engine, Docker Compose v2 or newer and at least 8 GB RAM for the app, database and scanner together. [ClamAV](https://docs.clamav.net/manual/Installing/Docker.html) needs substantial memory during signature reloads. Point an approved custom domain/subdomain to the VPS IP, then let [Caddy](https://caddyserver.com/docs/running) obtain HTTPS. Only 80/443 should be public; restrict SSH to administrator access. Compose does not publish database, API or scanner ports.

Check out the tested repository revision. Generate independent private secrets once with Node.js 24:

```sh
node scripts/prepare-vps.mjs YOUR_APP_DOMAIN YOUR_ADMIN_EMAIL
```

The dependency-free generator can also run in a temporary container:

```sh
docker run --rm -v "$PWD:/app" -w /app node:24-bookworm-slim node scripts/prepare-vps.mjs YOUR_APP_DOMAIN YOUR_ADMIN_EMAIL
```

The output `.data/vps/.env` contains separate database passwords, session/token keys and a strong initial administrator password. Existing files are never overwritten. Transfer it privately if generated locally; never commit it or paste its values into chat.

From the repository root:

```sh
docker compose --env-file .data/vps/.env -f deployment/vps/compose.yaml config --quiet
docker compose --env-file .data/vps/.env -f deployment/vps/compose.yaml build --pull
docker compose --env-file .data/vps/.env -f deployment/vps/compose.yaml up -d --wait --wait-timeout 600
docker compose --env-file .data/vps/.env -f deployment/vps/compose.yaml ps -a
```

Bootstrap applies committed migrations, grants separately scoped API/web/worker database permissions, and creates one organization, four role definitions and one administrator. It never inserts demonstration users/business records and never resets existing accounts. Read the initial administrator credentials privately from `.data/vps/.env`. Additional account passwords must contain at least 14 characters; the old six-digit development password is not used in production. Self-service password recovery and MFA are not implemented.

API and worker share the document volume. The web database identity can access session records but not business tables. Worker health requires a recent successful polling loop. File downloads remain blocked until the real scanner reports clean; scanner failures never mark files clean.

## Acceptance before business use

1. Verify database, API, worker, web and scanner are healthy and both initialization jobs exited successfully.
2. Verify valid HTTPS, `/` to `/login`, liveness `/api/health` and readiness `/api/health/ready`.
3. Sign in as administrator and open every navigation page. Verify an allowed write and an auditor's denied write.
4. Create a record and verify its audit entry and worker notification. Test independent approval with separate accounts.
5. Upload a harmless PDF, wait for a real clean scan and download it. Confirm the scanner rejects a controlled test signature and the app blocks its download.
6. Back up and restore a disposable copy of the database and document volume.

`pnpm test:vps` tests production login, session cookies, bootstrap idempotence, scoped database permissions, worker processing and all 14 authenticated pages in an isolated local database. It does not replace real container, certificate or scanner acceptance. Linux hosting must build its own images; do not upload Windows build output.

## Update and recovery

Back up the database and document volume before updates. Keep the private environment file unchanged and deploy a recorded Git revision. Never run `docker compose down -v`: that removes persistent volumes. After building an update, recreate bootstrap to apply migrations and grants before starting updated services:

```sh
docker compose --env-file .data/vps/.env -f deployment/vps/compose.yaml up --no-deps --force-recreate --exit-code-from bootstrap bootstrap
docker compose --env-file .data/vps/.env -f deployment/vps/compose.yaml up -d --wait --wait-timeout 600
```

Verify bootstrap succeeded before the second command. Migrations must remain compatible with the running release or require scheduled maintenance. Use `pg_dump -Fc` with the owner identity, back up document storage off the VPS, protect backup access and record a restore test. Off-server backups are not configured by this compose file. Record pulled image digests after acceptance; tags are not immutable release records.

Inspect errors with `docker compose --env-file .data/vps/.env -f deployment/vps/compose.yaml logs --tail 100 SERVICE`. Liveness does not prove complete readiness or business-workflow acceptance.
