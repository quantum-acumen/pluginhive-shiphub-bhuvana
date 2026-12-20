# ShipHub AWS Deployment Plan

## Overview

Prepared the AWS deployment plan for ShipHub using Amazon ECS with AWS Fargate. This includes workload mapping, task definitions, environment configuration, IAM permissions, deployment strategy, cost estimates, and CI deployment validation.

## 1. Cloud Platform Decision and Cost Estimate

**Selected platform:** Amazon ECS with AWS Fargate
**Region:** ap-south-1 (Mumbai)

Three continuously running workloads:

- Backend API: 0.25 vCPU, 0.5 GB RAM
- Carrier tracking worker: 0.25 vCPU, 0.5 GB RAM
- Tracking service: 0.25 vCPU, 0.5 GB RAM

Estimated Fargate compute cost:

| Period | Estimated cost |
|---|---:|
| 8-hour class day | $0.31 |
| 30-day month | $28.02 |

These figures cover Fargate compute only. ALB, RDS, MongoDB, Redis, SQS, storage, networking, CloudWatch and data transfer are excluded.

See `docs/day40/ADR-001-cloud-platform.md`.

## 2. ECS Task Definition Evidence

Created four task definitions:

- `backend-api.json`
- `carrier-tracking-worker.json`
- `tracking-service.json`
- `database-migration.json`

Example backend API configuration:

- Fargate, 256 CPU units and 512 MB memory.
- Immutable Git SHA image tag.
- PostgreSQL RDS connection configuration.
- SQS queue configuration.
- Frontend URL and admin email.
- Production secrets retrieved through SSM Parameter Store.
- Container health check.
- CloudWatch Logs integration.

Each workload has a separate task definition and IAM task role.

## 3. Environment Settings and Secrets

Documented local and production configuration in `docs/day40/environment-settings.md`.

Important production settings:

| Setting | Production configuration |
|---|---|
| FRONTEND_URL | Production CloudFront URL |
| ADMIN_EMAIL | Production admin email |
| ADMIN_PASSWORD_HASH | SSM SecureString |
| MONGO_URI | Managed MongoDB connection |
| PG_HOST | RDS PostgreSQL endpoint |
| PG_PASSWORD | SSM SecureString |
| JWT_SECRET | SSM SecureString |
| CARRIER_WEBHOOK_SECRET | SSM SecureString |
| REALTIME_INTERNAL_SECRET | SSM SecureString |
| OTEL_EXPORTER_OTLP_ENDPOINT | Optional configured collector |
| OPENSEARCH_URL | Optional; free-text search unavailable if unset |
| REDIS_URL | Optional; caching disabled if unset |

Production secrets are referenced by parameter name, not stored in task-definition values or source code.

## 4. Reviewer Feedback Addressed

**Carrier tracking worker**
- Added `ORDER_TO_TRACKING_QUEUE_URL` to the worker task definition.
- Documented `sqs:SendMessage` permission on the order-tracking queue in `iam-permissions.md`.

**Backend configuration**
- Added `FRONTEND_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH`.
- Added `FRONTEND_URL` to the production configuration guard.
- Removed localhost fallbacks for optional OpenTelemetry and OpenSearch configuration.
- Made Redis caching optional.

**Database migration**
- Added the combined `migrate:all` command.
- Applies `database/schema.sql` before ensuring the seller password column exists.
- Updated the ECS migration task definition to use `migrate:all`.
- Documented migration execution and success verification in the deployment plan.

**Docker ignore**
- Restored `.env.*` exclusion.
- Explicitly allowed `!.env.example`.
- Prevents production environment files from entering the tracking image.

## 5. CI Trigger and Deployment Gate

The GitHub Actions workflow is `.github/workflows/ci.yml`.

CI triggers:
- Push to any branch.
- Pull request events.

The `deployment-plan-check` job depends on successful `test-and-build`.

The AWS deployment job requires:
- Successful CI and deployment-plan validation.
- Push event to `main`.
- `AWS_DEPLOY_ENABLED == true`.
- GitHub OIDC authentication.

No long-lived AWS access keys are stored in GitHub.

The current deployment job validates configuration and AWS identity. Actual image publishing, migration execution and ECS rollout remain pending infrastructure configuration.

## 6. Telemetry Plan

- Container stdout and stderr: CloudWatch Logs.
- Infrastructure metrics: ECS CloudWatch metrics.
- Application metrics: evaluate ADOT or CloudWatch Embedded Metric Format.
- Distributed tracing: evaluate ADOT with AWS X-Ray.
- Initial log retention: 30 days.

Application metrics routing and production trace destination remain open decisions.

## 7. Open Decisions

- Managed MongoDB provider and production connection configuration.
- Production domain and HTTPS/TLS certificate.
- Complete AWS cost validation using the AWS Pricing Calculator.
- Production carrier API integration and credentials.
- Application metrics collection and routing.
- Production trace backend.
- Final GitHub OIDC role and AWS deployment configuration.

See `docs/day40/deployment-plan.md` and `docs/day40/ADR-001-cloud-platform.md`.

## 8. Deployment Plan Validation Evidence

Local validation completed:

- All four ECS task-definition JSON files validated.
- No `latest` image tags found.
- All four expected task-definition files exist.
- Required CPU, memory and IAM role references validated.
- Git SHA image tags validated.
- CloudWatch logging configuration validated.
- SSM secret references validated.
- Health checks validated for long-running workloads.
- Migration task correctly has no HTTP health check.

Result:

`All ECS configuration checks passed.`

No AWS resources were deployed as part of this planning exercise.