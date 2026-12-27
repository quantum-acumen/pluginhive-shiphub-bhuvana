# ShipHub Day 41 - Deployment and Teardown Runbook

## 1. Environment

- AWS Region: ap-south-1 (Mumbai)
- CloudFormation stack: ShipHub-Day41
- ECS cluster: shiphub-day41-cluster
- Deployment type: ECS Fargate
- Infrastructure definition: infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml

## 2. Deployment Sequence

1. Confirm AWS CLI identity and selected region.
2. Verify the AWS budget and alert configuration.
3. Validate the CloudFormation template.
4. Deploy the CloudFormation stack with named IAM capability.
5. Build the application container images for linux/amd64.
6. Push backend, tracking, and carrier-mock images to ECR.
7. Register the ECS task definitions.
8. Run the database migration task and verify exit code 0.
9. Create/update the ECS services.
10. Wait for ECS services to reach steady state.
11. Verify the ALB health and backend readiness endpoint.

## 3. Infrastructure Verification

The deployment included:

- ECS Fargate services for backend API, tracking, carrier mock,
  and carrier tracking worker.
- Application Load Balancer with readiness health checks.
- RDS PostgreSQL.
- MongoDB Atlas connectivity.
- SQS queues and dead-letter queues.
- ECR repositories with immutable image tags.
- SSM Parameter Store for application secrets.
- CloudWatch log groups with 30-day retention.
- IAM execution and task roles.
- Security groups restricting service communication.

## 4. Application Verification

Backend readiness returned HTTP 200.

The readiness response confirmed:

- MongoDB: connected
- PostgreSQL: connected
- Carrier tracking queue: connected
- Order tracking queue: connected

Internal service ports were not exposed through the public ALB.

## 5. Local Test Results

- Backend: 15 test suites passed, 152 tests passed.
- Carrier mock: 4 tests passed.
- End-to-end shipping workflow: 1 suite passed, 1 test passed.
- Frontend production build: passed.
- Frontend lint: passed.
- Docker Compose configuration validation: passed.

The end-to-end test verified the shipping workflow and correlation ID
continuity into the tracking event.

## 6. Monitoring

CloudWatch monitoring evidence was collected during deployment.

Recorded observations included:

- ECS CPU and memory utilization.
- ALB request count and target response time.
- SQS queue and dead-letter queue message counts.
- Backend readiness status.

The monitoring measurements are preserved in monitoring-summary.txt.

CloudWatch log groups were no longer available after teardown.
Consequently, a historical cross-service Logs Insights query could
not be reproduced after deletion.

Correlation ID implementation and local E2E test evidence are preserved
in correlation-id-evidence.txt.

## 7. Failure Diagnosis

Issue:
Backend and tracking services initially failed to connect to MongoDB Atlas.

Observed symptom:
MongooseServerSelectionError.

Root cause:
The MongoDB Atlas hostname stored in SSM Parameter Store was outdated.

Resolution:
Updated the MongoDB connection parameters in SSM to use the correct
Atlas cluster hostname.

Verification:
Backend logs confirmed MongoDB connectivity, tracking recovered,
and backend readiness returned HTTP 200.

Detailed evidence:
mongodb-failure-diagnosis.txt

## 8. Teardown

The CloudFormation stack was deleted after verification.

Stack:
ShipHub-Day41

Final stack status:
DELETE_COMPLETE

Deletion was confirmed on:
2026-12-21

Post-teardown checks confirmed:

- No ShipHub ECS cluster remained listed.
- No ShipHub ECS services remained listed.
- No ShipHub ALB remained listed.
- No ShipHub RDS database remained listed.
- No ShipHub ECR repositories remained listed.
- No Elastic IP addresses remained listed in the checked results.

Post-teardown verification confirmed zero NAT Gateways in ap-south-1.
No ShipHub ECR repositories or Elastic IP addresses appeared in the
checked results. These checks do not establish account-wide absence
of every possible hourly-billed AWS resource.

Cost Explorer access was subsequently enabled. Daily and hourly
billing queries succeeded. Hourly totals were reported as USD 0,
while daily service-level records included very small positive and
negative amounts. Actual gross deployment cost remains unverified.

## 9. Cost Record

Budget:
ShipHub-Day41-Budget

Monthly budget:
$10

Alert threshold:
80% actual spend

Hourly-billed resources during deployment included:
- Application Load Balancer
- RDS PostgreSQL
- ECS Fargate running tasks
- Public IPv4 addresses

Measured cost per hour:
Not verified. Cost Explorer hourly totals were USD 0 for the queried
period, but daily service-level adjustments mean these results do not
establish the actual gross deployment cost.

See aws-cost-note.txt.

## 10. Evidence Files

- alb-health.json
- aws-cost-note.txt
- aws-teardown-result.txt
- backend-readiness.txt
- cloudformation-stack.json
- ecs-services.json
- external-access-check.txt
- mongodb-failure-diagnosis.txt
- monitoring-summary.txt
- correlation-id-evidence.txt
- aws-daily-cost.json
- aws-hourly-cost.json

## 11. Final Notes

The deployment, application verification, local tests, and stack
teardown were completed.

Production CloudWatch cross-service correlation remains unverified
because the log groups were unavailable after teardown. Correlation
ID propagation is implemented and covered by the local end-to-end test.

Cost Explorer retrieval was verified, but exact gross hourly cost
remains unverified. Teardown checks confirmed no remaining ShipHub
resources in the checked services and zero NAT Gateways in ap-south-1;
account-wide absence of all hourly-billed resources is not claimed.

No credentials, passwords, or database connection strings are
included in this runbook.
