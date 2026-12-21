# ShipHub Day 40 – IAM Permissions Plan

## 1. IAM Role Separation

Every ECS task uses two separate IAM roles.

### Execution Role

Used by ECS infrastructure.

Responsibilities:
- Pull container images from Amazon ECR.
- Retrieve secrets from AWS Systems Manager Parameter Store
  or AWS Secrets Manager.
- Write container logs to CloudWatch Logs.

Permissions must be restricted to the required ECR repositories,
secret parameters, KMS keys (if applicable), and log groups.

### Task Role

Used by application code inside the container.

Each task receives a separate task role with only the permissions
required by that service.

## 2. Application Task Role Permissions

| Task | AWS Service | Required Actions | Resource Scope |
|---|---|---|---|
| Backend API | SQS | sqs:SendMessage, sqs:GetQueueAttributes | Configured backend queues |
| Backend API | S3 | s3:PutObject, s3:GetObject | ShipHub PDF bucket |
| Carrier Tracking Worker | SQS | sqs:ReceiveMessage, sqs:DeleteMessage, sqs:GetQueueAttributes | Carrier tracking queue |
| Carrier Tracking Worker | SQS | sqs:SendMessage | Order tracking queue |
| Tracking Service | SQS | sqs:ReceiveMessage, sqs:DeleteMessage, sqs:GetQueueAttributes | Order tracking queue |
| Database Migration | None identified | No application AWS permissions identified | Not applicable |

All resource ARNs must be restricted to the actual queue and bucket
resources selected for production.

## 3. Secret Retrieval

The ECS execution role retrieves task-definition secrets.

Application task roles must not receive permission to retrieve
all application secrets unless their code explicitly requires it.

Secret values must never be committed to Git.

## 4. Credential Management

- Production ECS tasks use IAM task roles.
- No static AWS access keys are configured in production.
- LocalStack credentials are only for local development and testing.
- When SQS_ENDPOINT is absent, AWS SDK clients use the default
  AWS credential provider chain.

## 5. Open Decisions

| Decision | Recommendation | Owner | Target Date |
|---|---|---|---|
| Production SQS queue ARNs | Restrict each task role to its required queues | Project owner | 2026-12-19 |
| Production S3 bucket ARN | Restrict backend access to the ShipHub PDF bucket | Project owner | 2026-12-19 |
| Execution role policies | Use scoped ECR, secret retrieval and CloudWatch permissions | Project owner | 2026-12-19 |
| Customer-managed KMS key | Use least-privilege decrypt permissions if a customer-managed key is selected | Project owner | 2026-12-19 |

No AWS IAM roles or policies are created as part of Day 40.
