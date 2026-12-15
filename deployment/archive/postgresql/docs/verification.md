# Local verification

## Single-VPS preparation: 15 December 2026

The selected production-password profile passed 14 unit checks, five deployment checks, all 20 integration scenarios, all seven browser scenarios, the full build and four standalone startup paths. The isolated `pnpm test:vps` check additionally verified production password sign-in, secure/HttpOnly cookies, bootstrap idempotence, all 14 authenticated pages, worker notification processing and separate web/worker database permissions. Its uniquely named fixture database and runtime roles are removed afterward. The production Compose file passed standalone Docker Compose configuration validation; browser tests use their own `.next-e2e` directory without stopping the shared preview.

Still pending: provisioned VPS, actual container execution, public DNS/TLS, real ClamAV acceptance, live backup/restore and production workload verification. The results below record the earlier foundation checks, not a completed live deployment.

## Foundation checks

Verified on 14 December 2026 with Node.js 24.24.0 and PostgreSQL 17. The dependency versions are recorded in `pnpm-lock.yaml`.

| Check                                                                          | Result                                                                |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Workspace and root TypeScript checks                                           | Passed                                                                |
| Domain/security unit checks                                                    | 7 passed                                                              |
| PostgreSQL/API integration scenarios                                           | 20 passed                                                             |
| Chromium browser acceptance scenarios                                          | 7 passed                                                              |
| Next.js production compilation and server route generation                     | Passed                                                                |
| API and worker production bundle builds                                        | Passed                                                                |
| Compiled API/worker startup, login, database write and notification processing | Passed in an isolated database                                        |
| Desktop and 390-pixel mobile layout                                            | Screenshots inspected; mobile fits the viewport and provides sign-out |

The API suite covers anonymous and forbidden access, organization boundaries, idempotent concurrent writes, stale updates, self-review denial, order approval, concurrent receipt quantity limits, database constraints, audit immutability, quarantine/download ownership, scanner failure, event deduplication, disabled users, administrator controls, exhausted-job replay and scanner protocol outcomes.

Browser acceptance uses a separate `aurex_browser_<timestamp>` database and ports 3010/4010. API integration and compiled-service smoke tests also use unique test databases. Synthetic test databases are retained locally for diagnosis and are not deployment data. Normal development uses ports 3000/4000.

Not verified here: Docker image execution (Docker is absent), GitHub-hosted CI execution, live Cognito/S3/SQS, a real ClamAV daemon, AWS environment provisioning, production database grants, load targets, recovery objectives, full security review and business UAT. These remain explicit acceptance work rather than assumed capabilities.
