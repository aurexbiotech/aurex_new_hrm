# Verification: MySQL and Hostinger profile

15 December 2026. This record concerns implemented workflows, not all future ERP phases.

Verified locally on Node.js 24.24.0 with MariaDB 11.4.14:

- All three MySQL migrations applied, including organization constraints, quantity checks and append-only audit triggers.
- All 20 integration scenarios passed: authentication, permissions, organization boundaries, concurrent idempotency, review rules, concurrent receipts, stock constraints, quarantine, scanner failure, event deduplication and account revocation.
- Full Next.js Webpack build, compiled NestJS API and worker, and standalone packaging passed.
- Compiled API startup, password sign-in, database write and worker notification processing passed.

GitHub CI for commit 146a23b passed on MySQL 8.4, including all checks, production-mode acceptance, browser tests and both Docker image builds. Live verification on the separate Hostinger verification database passed login, all 14 pages, 15 API reads, 10 assets, account roles/revocation, directory writes, optimistic updates, idempotency, independent vendor and purchasing approvals, serial receipts, inventory, protected cron processing, upload blocking and sign-out. Runtime logs showed no errors. Earlier PostgreSQL results are archived and are not claimed as MySQL results.

Uploads remain disabled in the managed-hosting profile without a real scanner. Docker execution, real antivirus acceptance, backup restoration, sustained load targets and business UAT are not established by these checks. No outbound email service or later roadmap modules are included.

Additional checks passed: all 14 unit tests, six deployment checks, all seven Chromium browser scenarios, production Hostinger-profile bootstrap/login/all 14 pages/cron/session revocation/upload gating, and all four standalone startup paths. Dependency audit: no known vulnerabilities. The standalone package includes complete production service dependencies because Next.js tracing alone misses dynamically loaded NestJS dependencies.
