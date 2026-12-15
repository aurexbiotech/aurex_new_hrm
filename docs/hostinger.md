# Hostinger managed deployment

Target: https://original-hotpink-cattle-38.hostingersite.com. Use the existing Business plan; no VPS purchase is required.

## Build settings

| Setting         | Value                                          |
| --------------- | ---------------------------------------------- |
| Repository      | aurexbiotech/aurex_new_hrm                     |
| Branch          | main after acceptance                          |
| Framework       | Next.js                                        |
| Node            | 24.x                                           |
| Root            | .                                              |
| Package manager | pnpm                                           |
| Build command   | pnpm run build (API build-script field: build) |
| Output          | dist/hostinger                                 |
| Entry           | server.js                                      |
| Start           | pnpm start                                     |

The root build generates Prisma, compiles API and scheduled worker modules, builds Next.js with Webpack, packages standalone/static output, then applies MySQL migrations and bootstraps the administrator. Production variables must exist before building. A migration/bootstrap failure aborts deployment. Build and runtime share the per-application Hostinger database user; do not reuse it for other applications.

Next.js invokes the compiled NestJS handler in process without another listening port. Browser calls use same-origin BFF routes and opaque Secure/HttpOnly sessions. JWTs remain on the server. Active account roles/token version are checked on every authenticated API request.

## Environment and database

Populate [the current template](../deployment/hostinger.env.example) in hPanel. Generate independent session/JWT/cron secrets and never commit real values. Replace the obsolete external API/Cognito/PostgreSQL variable set with this complete profile. No API_URL or Cognito configuration is used.

Connect to MySQL at **127.0.0.1:3306** from the app. Hostinger's srv*.hstgr.io address is only for authorized remote connections. URL-encode the database password. Use a separate verification database for live acceptance mutations.

BOOTSTRAP_ADMIN_PASSWORD needs at least 14 characters. Bootstrap creates the organization, roles and first administrator if absent; repeating it does not reset an existing password. Production never runs the development seed. Store the administrator password privately.

DATA_DIR must be an absolute private path outside public_html. Keep UPLOADS_ENABLED=false until a reachable real scanner exists. Disabled uploads return 409; downloads remain authorization controlled.

## Scheduled jobs

After deploying, add one Hostinger custom cron job every minute (UTC):

```text
/opt/alt/alt-nodejs24/root/bin/node /home/u667323722/domains/original-hotpink-cattle-38.hostingersite.com/hbuilds/current/nodejs/cron.js original-hotpink-cattle-38.hostingersite.com
```

cron.js loads hbuilds/config/.env and POSTs /api/cron with CRON_SECRET. No secret appears in the cron command/output. Each invocation processes at most 20 events or 30 seconds; a database lease prevents overlap. Failures retain retries/backoff; expired sessions are removed. Confirm actual cron output in hPanel; a saved entry alone is not proof of execution.

## Verification and operations

Check /api/health and /api/health/ready. Readiness must report configuration, database and API as ok. Sign in and load every implemented workspace page; verify CSS/JS and authenticated reads. Exercise purchasing/stock mutations on the verification database. A successful build alone does not establish readiness.

Inspect Hostinger build/runtime logs for errors. Keep database backups in hPanel and test restoring to a separate database before real business use. Notifications can take approximately one minute. This profile does not configure outbound email. Later roadmap modules and malware scanning remain scope limits.

Rollback needs a compatible previous build and, for incompatible changes, a database backup; changing Git does not reverse migrations. Archived PostgreSQL/VPS instructions must not be applied to the MySQL deployment.
