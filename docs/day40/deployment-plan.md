# ShipHub AWS Deployment Plan

## Deployment Trigger

- Deployment runs only after the CI test-and-build job succeeds.
- Automatic deployment is restricted to pushes to the main branch.
- Pull requests run validation only.
- GitHub Actions authenticates to AWS using OIDC.
- No long-lived AWS access keys are stored in GitHub.

## Image Build and Publishing

- Build the backend image from shiphub-backend/.
- Build the tracking image from shiphub-tracking/.
- Tag both images using the Git commit SHA.
- Push images to their respective Amazon ECR repositories.
- Do not use the latest tag.
- Build each image once and reuse it for all related tasks.

## Database Migration

- Register the database migration task definition using the same backend image SHA.
- Run the migration task once before updating application services.
- Wait for the migration task to stop.
- Continue only if its exit code is zero.
- Stop deployment if migration fails.

## ECS Service Deployment

Update these ECS services:

1. Backend API
2. Carrier tracking worker
3. Tracking service

Wait for the services to reach a stable state and pass health checks.

## Rollback

- Enable the ECS deployment circuit breaker with rollback.
- If new tasks fail to become healthy, ECS should roll back to the previous stable deployment.
- Migration rollback is not automatic; database changes must remain backward-compatible or have a separately reviewed rollback procedure.

## Security

- Use GitHub OIDC for AWS authentication.
- Use separate ECS task roles for each workload.
- Use an ECS execution role for image pulls, secret retrieval, and CloudWatch logging.
- Store production secrets in Secrets Manager or SSM Parameter Store.
- Never commit AWS credentials or secret values.

## Open Decisions

| Decision | Recommendation | Owner | Target Date | Status |
|---|---|---|---|---|
| AWS account and region | Confirm the deployment account and select ap-south-2 if appropriate | Project owner (to confirm) | 2026-12-19 | OPEN |
| GitHub OIDC IAM role ARN | Create a restricted GitHub OIDC deployment role | Project owner (to confirm) | 2026-12-19 | OPEN |
| ECR repository names | Use shiphub-backend and shiphub-tracking | Project owner (to confirm) | 2026-12-19 | OPEN |
| ECS cluster and service names | Use a shiphub production cluster and clearly named services | Project owner (to confirm) | 2026-12-19 | OPEN |
| ECS execution role ARN | Use a dedicated execution role with scoped ECR, secrets and logging permissions | Project owner (to confirm) | 2026-12-19 | OPEN |
| ECS task role ARNs | Use separate least-privilege roles documented in iam-permissions.md | Project owner (to confirm) | 2026-12-19 | OPEN |
| Database migration networking | Run migration tasks in private subnets with database access | Project owner (to confirm) | 2026-12-19 | OPEN |
| ALB and domain configuration | Use an Application Load Balancer with HTTPS and a confirmed domain | Project owner (to confirm) | 2026-12-19 | OPEN |
| CloudWatch log retention | Retain application and migration logs for 30 days initially | Project owner (to confirm) | 2026-12-19 | OPEN |
| MongoDB hosting | Evaluate a managed MongoDB-compatible provider | Project owner (to confirm) | 2026-12-19 | OPEN |
| Production carrier API | Confirm the real carrier integration endpoint and credentials | Project owner (to confirm) | 2026-12-19 | OPEN |
| Application metrics routing | Evaluate ADOT or CloudWatch Embedded Metric Format | Project owner (to confirm) | 2026-12-19 | OPEN |
| Trace backend | Evaluate AWS X-Ray with ADOT | Project owner (to confirm) | 2026-12-19 | OPEN |

All owners and dates above are proposed placeholders requiring confirmation.

## Telemetry Routing Plan

### Container Logs

Send container stdout and stderr to CloudWatch Logs using the ECS awslogs driver.

Create one log group per workload:

| Workload | CloudWatch Log Group | Retention |
|---|---|---|
| Backend API | /ecs/shiphub/backend-api | 30 days |
| Carrier tracking worker | /ecs/shiphub/carrier-tracking-worker | 30 days |
| Tracking service | /ecs/shiphub/tracking-service | 30 days |
| Database migration | /ecs/shiphub/database-migration | 30 days |

Log groups must exist before tasks start. The ECS execution role needs
permission to create log streams and write log events.

### AWS Metrics

Use standard ECS CloudWatch service metrics:

- CPUUtilization
- MemoryUtilization
- RunningTaskCount
- DesiredTaskCount

Standard ECS service metrics are available without an additional
CloudWatch custom-metrics charge. Enhanced monitoring and custom
metrics may incur additional costs.

### Application Metrics

ShipHub already exposes Prometheus metrics through its application
and worker metrics endpoints.

Proposed options:
- Evaluate ADOT collection and CloudWatch integration.
- Alternatively, use CloudWatch Embedded Metric Format.

Decision: OPEN. Confirm the collection and routing approach before deployment.

### Distributed Traces

ShipHub currently uses OpenTelemetry instrumentation with a local
Jaeger endpoint.

Recommendation: evaluate AWS Distro for OpenTelemetry (ADOT)
with AWS X-Ray as the production trace backend.

Decision: OPEN. Confirm exporter configuration and associated costs.

No AWS telemetry resources are created as part of Day 40.

## GitHub Actions Deployment Gate

The AWS deployment job is protected by these conditions:

- CI and deployment-plan validation must succeed.
- The workflow event must be a push.
- The target branch must be main.
- The repository variable AWS_DEPLOY_ENABLED must equal true.

Required GitHub repository variables:

| Variable | Purpose | Status |
|---|---|---|
| AWS_DEPLOY_ENABLED | Explicit deployment safety switch | false until AWS setup |
| AWS_ROLE_ARN | IAM role assumed through GitHub OIDC | OPEN |
| AWS_REGION | AWS deployment region | OPEN |

The deployment job uses GitHub OIDC and does not require stored AWS access keys.

The current job only validates configuration, authenticates, and verifies AWS identity. Image publishing, migration execution, and ECS service rollout remain pending AWS infrastructure configuration.
