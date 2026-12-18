# ADR-001: ShipHub Cloud Deployment Platform

**Decision:** Amazon ECS with AWS Fargate

## 1. Context

ShipHub is a containerized shipping management application consisting of:
- React + Vite frontend
- Node.js backend API
- Carrier tracking worker
- Tracking service with an embedded order event worker
- MongoDB and PostgreSQL databases
- Redis cache
- SQS messaging
- S3 object storage
- OpenTelemetry instrumentation and application metrics

The application currently runs locally using Docker Compose.

The objective is to deploy it to AWS without managing container servers or Kubernetes infrastructure.

## 2. Platform Comparison

| Area | ECS Fargate | EKS |
|---|---|---|
| Container orchestration | AWS ECS | Kubernetes |
| Server management | AWS managed | Managed control plane; worker nodes or Fargate |
| Configuration | ECS task definitions | Kubernetes manifests |
| Learning curve | Lower | Higher |
| Operational overhead | Lower | Higher |
| Scaling | ECS service auto scaling | Kubernetes horizontal scaling |
| Best suited for | AWS-native container workloads | Kubernetes-based platforms |

## 3. Decision

Choose Amazon ECS with AWS Fargate.

Reasons:
1. ShipHub already uses Docker containers.
2. Fargate eliminates EC2 instance management.
3. ECS integrates with IAM, ECR, CloudWatch, SQS and other AWS services.
4. Kubernetes is not currently required by the application.
5. ECS reduces operational complexity for this project.

## 4. Target Architecture

| Component | AWS service | Deployment |
|---|---|---|
| Frontend | S3 + CloudFront | Static hosting |
| Backend API | ECS Fargate | Long-running service |
| Carrier tracking worker | ECS Fargate | Long-running worker |
| Tracking service | ECS Fargate | Long-running service |
| PostgreSQL | Amazon RDS | Managed database |
| MongoDB | Managed MongoDB provider | Provider OPEN |
| Redis | Amazon ElastiCache | Managed cache |
| Messaging | Amazon SQS | Managed queues |
| Object storage | Amazon S3 | Managed storage |
| Container registry | Amazon ECR | Container images |
| Ingress | Application Load Balancer | HTTPS routing |
| Logs | CloudWatch Logs | Centralized logging |
| Metrics | Amazon CloudWatch | Infrastructure metrics |
| Application traces | OPEN | Evaluate AWS X-Ray / ADOT |

The tracking service currently runs its order event worker in the same process. It will remain part of that ECS service initially.

The carrier mock API is intended for development and testing. Production carrier integrations require a separate deployment decision.

## 5. ECS Workload Mapping

| Workload | Image | Container port | Health check |
|---|---|---:|---|
| Backend API | Backend image | 3000 | /health/live |
| Carrier tracking worker | Backend image | 9101 | /health/live (implemented and verified) |
| Tracking service | Tracking image | 3001 | /health/live |
| Database migration | Backend image | None | One-off task; process exit status |

The worker and migration reuse the backend image with different commands.

Each workload will have its own task definition. Images will be tagged with the Git commit SHA, never `latest`.

## 6. IAM Security

Every ECS task uses two separate IAM roles.

### Execution role
Used by ECS to:
- Pull images from ECR.
- Send container logs to CloudWatch.
- Retrieve task-definition secrets from the approved secret store.

### Task role
Used by application code.

Separate least-privilege task roles will be created for:
- Backend API: send SQS messages and access required S3 objects.
- Carrier tracking worker: receive, delete and inspect its SQS queue.
- Tracking service: receive, delete and inspect its order-event SQS queue.
- Migration: no AWS permissions unless a verified requirement arises.

No long-lived AWS access keys will be stored in application configuration.

## 7. Cost Estimate

### Pricing assumptions

- Provisional region: ap-south-2 (Asia Pacific – Hyderabad).
- Operating system: Linux.
- Architecture: x86.
- Pricing model: On-Demand.
- Currency: USD.
- Class day: 8 running hours.
- Month: 30 days (720 running hours).
- Three continuously running application workloads.
- Migration task excluded because it runs only during deployment.
- Default 20 GB ephemeral storage per task; no additional storage assumed.

### Fargate regional rates

| Resource | Rate |
|---|---:|
| vCPU | $0.04256 per vCPU-hour |
| Memory | $0.00466 per GB-hour |

### Workload sizing

| Workload | vCPU | Memory |
|---|---:|---:|
| Backend API | 0.25 | 0.5 GB |
| Carrier tracking worker | 0.25 | 0.5 GB |
| Tracking service | 0.25 | 0.5 GB |
| Total | 0.75 | 1.5 GB |

### Cost calculation

Hourly cost per workload:

(0.25 x $0.04256) + (0.5 x $0.00466) = $0.01297

Combined hourly cost:

3 x $0.01297 = $0.03891

| Period | Calculation | Estimated compute cost |
|---|---|---:|
| 8-hour class day | $0.03891 x 8 | $0.31 |
| 30-day month | $0.03891 x 720 | $28.02 |

These are estimates for Fargate compute only, not the complete ShipHub hosting bill.

### Additional costs not included

- Application Load Balancer
- RDS PostgreSQL
- Managed MongoDB
- ElastiCache Redis
- SQS requests
- S3 storage and requests
- ECR image storage
- CloudWatch log ingestion and retention
- Networking, NAT gateway and public IPv4
- Data transfer and CloudFront

These costs remain OPEN until the region, usage and architecture are finalized.

The regional rates are indicative and must be reconfirmed using the AWS Pricing Calculator before deployment.

No AWS resources are created as part of this planning exercise.

## 8. Security and Configuration Principles

- Secrets will be stored in AWS Systems Manager Parameter Store or AWS Secrets Manager.
- Task definitions will reference secret names/ARNs, never secret values.
- Production tasks must reject missing database addresses and localhost defaults.
- Frontend VITE_API_URL must point to the production API at build time.
- GitHub Actions will authenticate to AWS using OIDC.
- No AWS access keys will be stored in GitHub repository secrets.
- Container images will be built once and tagged with the commit SHA.

## 9. Deployment Strategy

1. Run existing CI checks.
2. Deploy only after CI succeeds on main.
3. Authenticate to AWS using GitHub OIDC.
4. Build and push versioned images to ECR.
5. Run the database migration as a one-off ECS task.
6. Update ECS services with the new task definitions.
7. Wait for service stability and health checks.
8. Roll back an unhealthy ECS deployment using the ECS deployment circuit breaker.

## 10. Change Criteria

Reconsider EKS if:
- Kubernetes-specific functionality becomes necessary.
- Multiple services require Kubernetes-native orchestration.
- Platform portability becomes a firm requirement.
- Operational needs justify Kubernetes complexity.

Reconsider workload separation if:
- Tracking and event processing require independent scaling.
- Worker processing needs different resource allocations.
- API and worker deployment schedules need to differ.

## 11. Open Decisions

| Decision | Recommendation | Owner | Target Date | Status |
|---|---|---|---|---|
| AWS deployment region | Confirm ap-south-2 or another suitable region | Project owner (to confirm) | 2026-12-19 | OPEN |
| MongoDB hosting provider | Evaluate a managed MongoDB-compatible provider | Project owner (to confirm) | 2026-12-19 | OPEN |
| Production domain and TLS | Use HTTPS through an Application Load Balancer | Project owner (to confirm) | 2026-12-19 | OPEN |
| Fargate CPU/memory sizing | Start with documented sizing and validate through load testing | Project owner (to confirm) | 2026-12-19 | OPEN |
| Exact regional cost | Validate the complete architecture in AWS Pricing Calculator | Project owner (to confirm) | 2026-12-19 | OPEN |
| SQS queue names and DLQs | Confirm production queue names and dead-letter queue configuration | Project owner (to confirm) | 2026-12-19 | OPEN |
| Application trace destination | Evaluate AWS X-Ray with ADOT | Project owner (to confirm) | 2026-12-19 | OPEN |
| CloudWatch log retention | Use 30-day retention initially | Project owner (to confirm) | 2026-12-19 | OPEN |

Owners and dates are proposed placeholders requiring confirmation.
