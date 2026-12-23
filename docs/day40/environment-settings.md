# ShipHub Environment Settings

This document compares local development configuration with the planned AWS production configuration.

| Setting | Local Development | AWS Production | Status / Notes |
|---|---|---|---|
| NODE_ENV | development | production | Defined |
| PORT (Backend API) | 3000 | 3000 | Defined |
| PORT (Tracking Service) | 3001 | 3001 | Defined |
| WORKER_METRICS_PORT | 9101 | 9101 | Defined |
| FRONTEND_URL | http://localhost:5173 | http://shiphub-day41-alb-1905457173.ap-south-1.elb.amazonaws.com (temporary) | OPEN — replace with CloudFront URL after frontend deployment |
| ADMIN_EMAIL | Local admin email | Production admin email | Required |
| ADMIN_PASSWORD_HASH | Local bcrypt hash | SSM SecureString | Secret; never hardcode |
| MONGO_URI | mongodb://mongodb:27017/shiphub | Managed MongoDB connection URI | Secret; provider configuration required |
| ORDER_MONGO_URI | mongodb://mongodb:27017/shiphub | Managed MongoDB connection URI | Secret; tracking service |
| PG_HOST | postgres | RDS PostgreSQL endpoint | Defined by infrastructure |
| PG_PORT | 5432 | 5432 | Defined |
| PG_DATABASE | shiphub | shiphub | Defined |
| PG_USER | shiphub | shiphub | Defined |
| PG_PASSWORD | Local .env value | SSM SecureString | Secret; never hardcode |
| S3_BUCKET_NAME | Local development bucket | Open | Open: production S3 bucket name and provisioning are not yet confirmed |
| REDIS_URL | redis://redis:6379 | Not configured | Optional; caching disabled if unset |
| AWS_REGION | LocalStack region | ap-south-1 | Defined |
| AWS_ACCESS_KEY_ID | LocalStack test credential | Not configured; use ECS task IAM role | No static AWS keys |
| AWS_SECRET_ACCESS_KEY | LocalStack test credential | Not configured; use ECS task IAM role | No static AWS keys |
| SQS_QUEUE_URL | LocalStack queue URL | Amazon SQS queue URL | Defined by infrastructure |
| ORDER_TO_TRACKING_QUEUE_URL | LocalStack queue URL | Amazon SQS queue URL | Defined by infrastructure |
| SQS_ENDPOINT | http://localstack:4566 | Not set; use AWS SQS endpoint | Defined |
| CARRIER_API_URL | http://carrier-api:4000 | Production carrier integration endpoint | Open: production carrier integration |
| REALTIME_BACKEND_URL | http://backend:3000 | Internal backend API endpoint | Defined by deployment networking |
| REALTIME_INTERNAL_SECRET | Local .env value | SSM SecureString | Secret; never hardcode |
| JWT_SECRET | Local .env value | SSM SecureString | Secret; minimum 32 characters |
| CARRIER_WEBHOOK_SECRET | Local .env value | SSM SecureString | Secret; never hardcode |
| VITE_API_URL | http://localhost:3000 | Public backend API URL through ALB/domain | Open: domain and TLS |
| OTEL_EXPORTER_OTLP_ENDPOINT | Local Jaeger endpoint | Optional configured collector endpoint | Tracing disabled if unset |
| OPENSEARCH_URL | Local OpenSearch URL | Not configured | Optional; free-text search returns HTTP 503 if unset |
| Frontend hosting | Vite development server | S3 + CloudFront | Planned |
| Application logs | Docker logs | CloudWatch Logs | Planned |
| Application traces | Local Jaeger | Optional AWS tracing collector | Open: tracing solution |

## Secret Management

Production secrets are planned to use AWS Systems Manager Parameter Store (SecureString).

| Environment Variable | SSM Parameter Name |
|---|---|
| MONGO_URI (Backend API and carrier worker) | `/shiphub/prod/backend/MONGO_URI` |
| MONGO_URI (Tracking Service) | `/shiphub/prod/tracking/MONGO_URI` |
| ORDER_MONGO_URI | `/shiphub/prod/tracking/ORDER_MONGO_URI` |
| PG_PASSWORD | `/shiphub/prod/database/PG_PASSWORD` |
| JWT_SECRET | `/shiphub/prod/backend/JWT_SECRET` |
| ADMIN_PASSWORD_HASH | `/shiphub/prod/backend/ADMIN_PASSWORD_HASH` |
| CARRIER_WEBHOOK_SECRET | `/shiphub/prod/backend/CARRIER_WEBHOOK_SECRET` |
| REALTIME_INTERNAL_SECRET | `/shiphub/prod/backend/REALTIME_INTERNAL_SECRET` |

- These are planned parameter names. Secret values must never be committed to the repository.
- ECS task definitions reference parameter names, never secret values.
- ECS execution roles must have permission to retrieve only the parameters required by their tasks.
- Customer-managed KMS encryption requires the appropriate `kms:Decrypt` permission.
- AWS production workloads must use ECS task IAM roles.
- `ADMIN_EMAIL` and `FRONTEND_URL` are non-secret environment settings.
- Redis caching and OpenSearch free-text search are optional and do not prevent backend startup when unconfigured.

## Notes

- Local development values are illustrative and should match the project's local environment.
- AWS deployment region is Mumbai (`ap-south-1`).
- Frontend Vite variables are embedded during the build and must not contain secrets.
- The carrier mock API is intended for testing; production carrier integration remains a separate decision.
- OpenTelemetry tracing is enabled only when `OTEL_EXPORTER_OTLP_ENDPOINT` is configured.