# Deployment and operation notes

For the selected rollout (Hostinger web plus separately hosted API, worker and database), start with the [fresh deployment guide](../deployment/README.md) and its service-specific environment templates. The AWS target below describes infrastructure responsibilities; it does not mean those resources have been provisioned.

## Environment configuration

The selected single-VPS alternative is documented in [VPS deployment](../deployment/vps/README.md). Set `DEPLOYMENT_PROFILE=single-node`, `AUTH_MODE=password`, `STORAGE_MODE=local` and `QUEUE_MODE=database` for that deployment, using the generated secrets and persistent volumes. The Cognito/S3/SQS requirements below apply to the default AWS profile.

Start from `.env.example`. `DATABASE_URL`, `SESSION_KEY` and identity/storage/queue settings are server-only. Generate independent secrets per environment. Keep `.env`, `.data`, scanner files, credentials and database backups out of version control.

Production requires `AUTH_MODE=cognito`, `STORAGE_MODE=s3`, `QUEUE_MODE=sqs`, an HTTPS `APP_ORIGIN`, a Cognito issuer/client ID, quarantine/clean bucket names, SQS queue URL and a reachable ClamAV host. Set `API_HOST=0.0.0.0` inside the private API task. Set `API_URL` on the web task to the private API Service Connect endpoint. Optional Cognito confidential clients use `COGNITO_CLIENT_SECRET`; never expose it in browser configuration.

The browser gateway uses 15-minute local access sessions and at most one-hour Cognito access sessions. Refresh-token rotation and self-service password recovery are not implemented; expired sessions require a new identity-provider sign-in. Cognito users must be provisioned into the local user/organization/role map by an authorized administrator. Email matching alone does not grant access.

## AWS target wiring

- Public ALB/WAF/ACM routes only to private web tasks. The web service reaches private API tasks through Service Connect.
- API/worker reach private RDS through TLS and separately scoped database identities. The BFF database identity should access only the session tables; separate grants and credentials must be provisioned before production.
- API role can put quarantined files and sign clean downloads. Worker can read quarantine, write clean files, delete processed quarantine and process SQS. Restrict bucket policies and KMS access to these identities.
- SQS uses a redrive policy to a dead-letter queue, alarms and a visibility timeout appropriate to file scanning. The current worker handles sequential jobs; scale by task count after load tests.
- Outbox attempts stop after five failures. The admin Background jobs page can replay an exhausted unpublished/local event. Published SQS failures require the infrastructure DLQ replay runbook.

## Build and release

1. Freeze dependencies and record source revision, image digests and migration identifiers. Select tested container/scanner image digests for production; development image tags are not a production pinning policy.
2. Build both Docker targets and run them in staging. Docker image execution is not locally verified on this machine because Docker is absent.
3. Back up RDS and file stores. Run the migration task once with dedicated migration credentials. Never run the development seed in production.
4. Deploy compatible API, worker and web task versions. Run health, login, permission, receipt and file scan tests. Only then admit wider traffic.
5. Application rollback is permitted only when the schema remains compatible. Data restore requires preserving/reconciling transactions after the recovery point.

## Current operational limits

- Directory lists are paginated at 25 records. Purchasing selectors currently load the first directory page; larger datasets need searchable remote selectors before rollout.
- Purchase UI creates one line per order; the API accepts up to 50. Receipt UI supports all order lines.
- Stock displayed here is received on-hand quantity, not available-to-promise, valuation or a production stock report. Reservations, inspection disposition and expiry availability are still pending.
- API documentation currently exposes route discovery and bearer auth; full generated DTO/response contracts remain pending. Runtime input validation uses shared Zod schemas.
- Foundation authorization currently uses organization scope and action roles; territory assignment and external portal ownership policies belong to later work.
- No live AWS infrastructure, email sending, accounting export or AI calls have been enabled.

## Backup acceptance

Configure PostgreSQL point-in-time recovery and object recovery with tested retention. The architecture proposes RPO 1 hour and RTO 4 hours; these are not achieved simply by configuring the application. Restore both business data and documents in an isolated environment and record measured results before production acceptance.
