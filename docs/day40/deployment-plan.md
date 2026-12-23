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

Created five ECS task definitions:

- `backend-api.json` — backend API.
- `carrier-mock.json` — carrier mock service.
- `carrier-tracking-worker.json` — background carrier tracking worker.
- `database-migration.json` — one-off database migration.
- `tracking-service.json` — tracking service.

Three immutable Git SHA-tagged container images are built:

- Backend image, reused by the worker and migration tasks.
- Tracking service image.
- Carrier mock image.

Each task definition specifies Fargate, CPU and memory allocations, container configuration, CloudWatch logging, IAM execution and task roles, and health checks where applicable. The migration task does not require an HTTP health check.

Production secrets are referenced through SSM Parameter Store by parameter name.

## 3. Environment Settings and Secrets

Documented local and production configuration in `docs/day40/environment-settings.md`.

Important production settings:

| Setting | Production configuration |
|---|---|
| FRONTEND_URL | Temporary ALB URL configured; OPEN — replace with actual CloudFront URL after frontend deployment |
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

## 5. CI Trigger and Deployment Pipeline

The GitHub Actions workflow is `.github/workflows/ci.yml`.

CI triggers:
- Push to any branch.
- Pull request events.

The `deployment-plan-check` job depends on successful `test-and-build`. It validates all five task definitions, the three Dockerfiles, immutable image tags, IAM role references, logging configuration, SSM secret references and workload health checks.

The AWS deployment job requires:
- Successful CI and deployment-plan validation.
- A push event to `main`.
- `AWS_DEPLOY_ENABLED == true`.
- GitHub OIDC authentication.

When enabled, the deployment job:

1. Validates AWS deployment variables and verifies the AWS identity.
2. Checks that the ECS cluster and four expected ECS services exist.
3. Builds and pushes three container images tagged with the Git commit SHA.
4. Registers all five task definitions using the newly pushed image references.
5. Runs the database migration as a one-off Fargate task and checks its exit code.
6. Stops the deployment if the migration fails.
7. Updates the backend, carrier mock, tracking service and carrier tracking worker ECS services, waiting for each to become stable. ECS deployment circuit-breaker rollback is enabled.

Required GitHub repository variables:
- `AWS_ROLE_ARN`
- `AWS_REGION`
- `AWS_ECS_CLUSTER`
- `AWS_ECS_SUBNETS` — comma-separated subnet IDs for the migration task.
- `AWS_MIGRATION_SECURITY_GROUP`
- `AWS_DEPLOY_ENABLED`

The GitHub OIDC deployment role must have the required least-privilege ECR push, ECS task-definition registration, ECS task execution and service-update permissions, and `iam:PassRole` permission for the approved ECS task roles.

The deployment job remains gated. Its implementation has been added and YAML syntax validated, but a live AWS deployment has not been performed as part of Day 40. Enable it only after the Day 41 infrastructure, ECS services, networking and OIDC permissions are provisioned and verified.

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
- Create and configure the GitHub OIDC deployment role and required repository variables before enabling the gated deployment workflow.

See `docs/day40/deployment-plan.md` and `docs/day40/ADR-001-cloud-platform.md`.

## 8. Deployment Plan Validation Evidence

Local validation completed:

- YAML syntax validated.
- All five ECS task-definition files checked.
- All three Dockerfiles checked.
- Required CPU, memory and IAM role references validated.
- Git SHA image tags validated.
- CloudWatch logging configuration validated.
- SSM secret references validated.
- Health checks validated for long-running workloads.
- Migration task correctly has no HTTP health check.
- Deployment job includes image build and push, task-definition registration, one-off migration and ECS service rollout steps.
- Deployment remains gated behind a push to `main` and `AWS_DEPLOY_ENABLED == true`.

The deployment workflow has not been exercised against live AWS resources. No AWS deployment was performed as part of this planning exercise.
