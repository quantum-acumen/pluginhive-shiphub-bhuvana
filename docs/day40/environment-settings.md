# ShipHub Environment Settings

This document compares local development configuration with the planned AWS production configuration.

| Setting | Local Development | AWS Production | Status / Notes |
|---|---|---|---|
| NODE_ENV | development | production | Defined |
| PORT (Backend API) | 3000 | 3000 | Defined |
| PORT (Tracking Service) | 3001 | 3001 | Defined |
| WORKER_METRICS_PORT | 9101 | 9101 | Defined |
| MONGO_URI | mongodb://mongodb:27017/shiphub | Managed MongoDB connection URI from Secrets Manager or SSM | OPEN: MongoDB provider |
| ORDER_MONGO_URI | mongodb://mongodb:27017/shiphub | Managed MongoDB connection URI from Secrets Manager or SSM | OPEN: MongoDB provider |
| PG_HOST | postgres | RDS PostgreSQL endpoint | OPEN: RDS instance |
| PG_PORT | 5432 | 5432 | Defined |
| PG_DATABASE | shiphub | shiphub | Defined |
| PG_USER | shiphub | shiphub | Defined |
| PG_PASSWORD | Local .env value | Secrets Manager or SSM parameter reference | Secret; never hardcode |
| S3_BUCKET_NAME | Local development bucket from .env | Production S3 bucket name | OPEN: bucket creation and naming |
| REDIS_URL | redis://redis:6379 | ElastiCache Redis endpoint | OPEN: cluster configuration |
| AWS_REGION | LocalStack region (ap-south-2) | Selected AWS deployment region | OPEN: confirm region |
| AWS_ACCESS_KEY_ID | LocalStack test credential | Not configured; use ECS task IAM role | No static AWS keys |
| AWS_SECRET_ACCESS_KEY | LocalStack test credential | Not configured; use ECS task IAM role | No static AWS keys |
| SQS_QUEUE_URL | LocalStack queue URL | Amazon SQS queue URL | OPEN: queue and DLQ |
| ORDER_TO_TRACKING_QUEUE_URL | LocalStack queue URL | Amazon SQS queue URL | OPEN: queue and DLQ |
| SQS_ENDPOINT | http://localstack:4566 | Not set; use AWS SQS endpoint | Defined |
| CARRIER_API_URL | http://carrier-api:4000 | Production carrier integration endpoint | OPEN: carrier integration |
| REALTIME_BACKEND_URL | http://backend:3000 | Internal backend API endpoint | OPEN: networking |
| REALTIME_INTERNAL_SECRET | Local .env value | Secrets Manager or SSM parameter reference | Secret; never hardcode |
| JWT_SECRET | Local .env value | Secrets Manager or SSM parameter reference | Secret; minimum 32 characters |
| CARRIER_WEBHOOK_SECRET | Local .env value | Secrets Manager or SSM parameter reference | Secret; never hardcode |
| VITE_API_URL | http://localhost:3000 | Public backend API URL through ALB/domain | OPEN: domain and TLS |
| Frontend hosting | Vite development server | S3 + CloudFront | Planned |
| Application logs | Docker logs | CloudWatch Logs | Planned |
| Application traces | Local Jaeger | AWS tracing solution | OPEN: X-Ray or ADOT |
| OpenSearch | Local Docker container | Optional managed search service | OPEN: production requirement |

## Secret Management

Production secrets are planned to use AWS Systems Manager Parameter Store (SecureString).

| Environment Variable | SSM Parameter Name |
|---|---|
| MONGO_URI (Backend API and carrier worker) | `/shiphub/prod/backend/MONGO_URI` |
| MONGO_URI (Tracking Service) | `/shiphub/prod/tracking/MONGO_URI` |
| ORDER_MONGO_URI | `/shiphub/prod/tracking/ORDER_MONGO_URI` |
| PG_PASSWORD | `/shiphub/prod/database/PG_PASSWORD` |
| JWT_SECRET | `/shiphub/prod/backend/JWT_SECRET` |
| CARRIER_WEBHOOK_SECRET | `/shiphub/prod/backend/CARRIER_WEBHOOK_SECRET` |
| REALTIME_INTERNAL_SECRET | `/shiphub/prod/backend/REALTIME_INTERNAL_SECRET` |
| S3_BUCKET_NAME | Local development bucket from .env | Production S3 bucket name | OPEN: bucket creation and naming |
| REDIS_URL | `/shiphub/prod/backend/REDIS_URL` |

- These are planned parameter names only. No AWS parameters or secret values have been created.
- ECS task definitions reference parameter names, never secret values.
- ECS execution roles must have permission to retrieve only the required parameters.
- Customer-managed KMS encryption requires the appropriate `kms:Decrypt` permission.
- AWS production workloads must use ECS task IAM roles.
- No AWS access keys or production secrets should be committed to the repository.

## Notes

- Local development values are illustrative and should match the project's local environment configuration.
- AWS endpoint values remain OPEN until infrastructure decisions are finalized.
- Frontend Vite variables are embedded during the build and must not contain secrets.
- The carrier mock API is intended for local testing; production carrier integration requires a separate decision.
