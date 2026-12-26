# ShipHub operations runbook

This runbook covers the deployed ShipHub test environment in `ap-south-1`. It is written for an on-call engineer who can use the AWS CLI and the repository. Values below are identifiers, not credentials. Never paste passwords, token values, or SSM `SecureString` values into a terminal transcript or ticket.

## Architecture and dependencies

The public Application Load Balancer routes HTTP traffic to the `shiphub-backend-api` ECS Fargate service. The backend serves GraphQL and REST on port 3000 and depends on MongoDB Atlas, PostgreSQL (`shiphub-day41-postgres`), Redis, S3 labels, and SQS. It publishes order events to `shiphub-prod-order-to-tracking`. `shiphub-tracking-service` listens privately on port 3001, consumes that queue, stores tracking projections in MongoDB, and publishes tracking events. `shiphub-carrier-mock` listens privately on port 4000. `shiphub-carrier-tracking-worker` consumes `shiphub-prod-carrier-tracking-events` and calls the tracking service. Both queues have a DLQ.

| Component | ECS service / resource | Port | Health / check |
|---|---|---:|---|
| Backend API | `shiphub-backend-api` | 3000 | `GET /health/live`, `GET /health/ready` through the ALB |
| Tracking API | `shiphub-tracking-service` | 3001 | `GET /health/live`, `GET /health/ready` from inside the VPC |
| Carrier mock | `shiphub-carrier-mock` | 4000 | `GET /health` from inside the VPC |
| Carrier worker | `shiphub-carrier-tracking-worker` | — | ECS task health and queue metrics; no HTTP listener |
| PostgreSQL | `shiphub-day41-postgres` | 5432 | RDS status, CPU, connections, free memory, and latency |
| SQS | `shiphub-prod-order-to-tracking`, `shiphub-prod-carrier-tracking-events` | — | visible/in-flight count, oldest age, and DLQ |

The AWS account ID is intentionally omitted from this runbook and must be masked in evidence. The observed region is `ap-south-1`. MongoDB Atlas is external to this AWS account; its CPU/IOPS metrics were not available to this runbook validation session.

## Access prerequisites

- AWS CLI v2, `jq`, `curl`, and access to this repository.
- Authenticate through the approved AWS profile or SSO session. Do not put access keys in shell history. Confirm identity and region before changing anything:

```bash
export AWS_REGION=ap-south-1
export ECS_CLUSTER=shiphub-day41-cluster
export BASE_URL=$(aws elbv2 describe-load-balancers --names shiphub-day41-alb --region "$AWS_REGION" --query 'LoadBalancers[0].DNSName' --output text)
export ALB_ARN=$(aws elbv2 describe-load-balancers --names shiphub-day41-alb --region "$AWS_REGION" --query 'LoadBalancers[0].LoadBalancerArn' --output text)
export LB_DIMENSION=${ALB_ARN#*/loadbalancer/}
export TARGET_GROUP_ARN=$(aws elbv2 describe-target-groups --names shiphub-day41-backend --region "$AWS_REGION" --query 'TargetGroups[0].TargetGroupArn' --output text)
export TARGET_GROUP_DIMENSION=${TARGET_GROUP_ARN#*/targetgroup/}
export ORDER_QUEUE_URL=$(aws sqs get-queue-url --queue-name shiphub-prod-order-to-tracking --region "$AWS_REGION" --query QueueUrl --output text)
export ORDER_DLQ_URL=$(aws sqs get-queue-url --queue-name shiphub-prod-order-to-tracking-dlq --region "$AWS_REGION" --query QueueUrl --output text)
export CARRIER_QUEUE_URL=$(aws sqs get-queue-url --queue-name shiphub-prod-carrier-tracking-events --region "$AWS_REGION" --query QueueUrl --output text)
export CARRIER_DLQ_URL=$(aws sqs get-queue-url --queue-name shiphub-prod-carrier-tracking-dlq --region "$AWS_REGION" --query QueueUrl --output text)
aws sts get-caller-identity
aws configure list
```

- Read-only incident triage needs ECS describe/list, CloudWatch alarm/metric/log reads, ELB describe, SQS queue-attribute reads, RDS describe, and CloudFormation describe access. Deployment additionally needs the exact CloudFormation service permissions, `iam:PassRole` for the template roles, ECR, ECS, S3, SSM, and Service Discovery actions described by the deployment role policy. Alarm migration requires CloudFormation change-set import permissions. Do not grant `AdministratorAccess` as a workaround.
- For SNS confirmation, an operator needs access to the configured mailbox. The email endpoint is intentionally not stored in this runbook.
- `aws logs tail` does not expose SSM secret values. Never use `ssm get-parameter --with-decryption` in an incident transcript.

## First five minutes

1. Confirm account, region, and alarm state:

```bash
aws sts get-caller-identity
aws cloudwatch describe-alarms --region "$AWS_REGION" --alarm-name-prefix ShipHub- --query 'MetricAlarms[].{Name:AlarmName,State:StateValue,Reason:StateReason,Updated:StateUpdatedTimestamp}' --output table
```

2. Identify the affected service and compare desired/running tasks:

```bash
aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region "$AWS_REGION" --query 'services[].{Name:serviceName,Status:status,Desired:desiredCount,Running:runningCount,Pending:pendingCount,TaskDefinition:taskDefinition,Events:events[0:3].message}' --output table
```

3. Check target health and the public API readiness route:

```bash
aws elbv2 describe-target-health --target-group-arn "$TARGET_GROUP_ARN" --region "$AWS_REGION" --query 'TargetHealthDescriptions[].{Target:Target.Id,Port:Target.Port,State:TargetHealth.State,Reason:TargetHealth.Reason}' --output table
curl -fsS "http://${BASE_URL}/health/ready"
```

4. Inspect recent logs without printing configuration secrets:

```bash
aws logs tail /ecs/shiphub/backend-api --since 10m --region "$AWS_REGION" --format short
aws logs tail /ecs/shiphub/tracking-service --since 10m --region "$AWS_REGION" --format short
aws logs tail /ecs/shiphub/carrier-mock --since 10m --region "$AWS_REGION" --format short
aws logs tail /ecs/shiphub/carrier-tracking-worker --since 10m --region "$AWS_REGION" --format short
```

5. Check the last deployments, database and queues. Escalate if a task is crash-looping, the database is unavailable, a DLQ is growing, or customer traffic is failing; preserve timestamps, task IDs, trace IDs, and alarm state history.

```bash
aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region "$AWS_REGION" --query 'services[].{Name:serviceName,Deployments:deployments[].{Status:status,TaskDefinition:taskDefinition,Desired:desiredCount,Running:runningCount,Created:createdAt}}' --output table
aws ecs list-tasks --cluster "$ECS_CLUSTER" --service-name shiphub-backend-api --region "$AWS_REGION" --desired-status RUNNING
aws rds describe-db-instances --db-instance-identifier shiphub-day41-postgres --region "$AWS_REGION" --query 'DBInstances[0].{Status:DBInstanceStatus,Class:DBInstanceClass,MultiAZ:MultiAZ,Public:PubliclyAccessible}' --output table
aws sqs get-queue-attributes --queue-url "$ORDER_QUEUE_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"
aws sqs get-queue-attributes --queue-url "$ORDER_DLQ_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"
```

## Dashboard

Dashboard definition: [`shiphub-day44-dashboard.json`](../infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json). The eight widgets cover ALB traffic/5XX/latency, ECS CPU, ECS memory, healthy and desired/running tasks, business metrics, active queues and DLQs, recent service error logs, and alarm state. Metric thresholds are the alarm thresholds below; they are operational tripwires, not claims of a proven SLO. The dashboard is based on one region and small synthetic runs.

| Widget | Metric | Observed normal / reference | Worry when | Investigation command |
|---|---|---|---|---|
| Front Door | ALB requests, ALB/target 5XX, target response p50/p90/p99 | Authenticated 20 req/s run: p50 11.23 ms, p95 375.54 ms, p99 724.4 ms; 0 errors | Target 5XX >= 5/min for 2 minutes, or rising latency/errors | `aws cloudwatch get-metric-statistics --namespace AWS/ApplicationELB --metric-name HTTPCode_Target_5XX_Count --dimensions Name=LoadBalancer,Value="$LB_DIMENSION" Name=TargetGroup,Value="$TARGET_GROUP_DIMENSION" --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Sum --region "$AWS_REGION"` |
| ECS CPU | `AWS/ECS CPUUtilization` per service | At 20 req/s: backend 63.06%, tracking 6.44%, carrier mock 41.40%, worker 3.35% average | Backend >= 85% for 3 minutes | `aws cloudwatch get-metric-statistics --namespace AWS/ECS --metric-name CPUUtilization --dimensions Name=ClusterName,Value="$ECS_CLUSTER" Name=ServiceName,Value=shiphub-backend-api --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Average Maximum --region "$AWS_REGION"` |
| ECS memory | `AWS/ECS MemoryUtilization` per service | At 20 req/s: backend 23.73%, tracking 13.53%, carrier mock 14.16%, worker 12.5% | Investigate sustained growth or pressure toward task limit; no memory alarm is configured | `aws cloudwatch get-metric-statistics --namespace AWS/ECS --metric-name MemoryUtilization --dimensions Name=ClusterName,Value="$ECS_CLUSTER" Name=ServiceName,Value=shiphub-backend-api --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Average Maximum --region "$AWS_REGION"` |
| Tasks and targets | Container Insights running/desired tasks and ALB healthy hosts | Each service desired=1/running=1 at last verified deployment | Any critical service running count < 1, or unhealthy backend target >= 1 for 2 minutes | `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region "$AWS_REGION"` |
| Business metrics | orders, tracking events, carrier requests, errors, labels | Reference values vary by test window; counters should advance during corresponding activity | Errors rise without matching successful business work | `aws cloudwatch list-metrics --namespace ShipHub/ApplicationMetrics --region "$AWS_REGION"` |
| SQS and DLQs | visible, in-flight, oldest-message age | Active work queues were empty in the authenticated 20 req/s run; order DLQ had 80 visible and oldest 1,191 s | Any DLQ visible message, or active oldest-message age >= 300 s | `aws sqs get-queue-attributes --queue-url "$ORDER_DLQ_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"` |
| Service errors | CloudWatch Logs Insights over four service log groups | No numeric normal value established; use event rate and correlation IDs | A new burst of exceptions, 5XX, or dependency failures | `aws logs tail /ecs/shiphub/backend-api --since 10m --region "$AWS_REGION"` |
| Alarm status | all ShipHub operational alarms | Expected `OK` when healthy | Any `ALARM` or `INSUFFICIENT_DATA` that persists | `aws cloudwatch describe-alarms --region "$AWS_REGION" --alarm-name-prefix ShipHub- --output table` |

Reference values are actual historical Day 43 measurements recorded in [`Day 43 runbook`](../infra/aws/deploy/runbooks/day43/runbook.md), not a production baseline. ECS CPU, memory, RDS metrics, and queue values are one-minute CloudWatch samples; Atlas saturation was unavailable.

## Alarm inventory

Alarm definitions are in [`shiphub-day41.yaml`](../infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml). All definitions route both ALARM and OK transitions to `ShipHubAlarmTopic`. The topic’s email subscription is optional in IaC until an operations address is supplied and confirmed. `TreatMissingData: breaching` is used for zero-task alarms so missing task telemetry cannot conceal a service outage; other alarms use `notBreaching` to avoid alerting solely because a metric stream is absent.

| Alarm | Metric | Threshold / evaluation | Runbook section | ALARM and OK action |
|---|---|---|---|---|
| `ShipHub-Backend-RunningTasks-Zero` | ECS/ContainerInsights `RunningTaskCount` | <1, 1 of 1 x 60 s; missing breaching | [Backend zero tasks](#shiphub-alarm-backend-running-tasks-zero) | `ShipHubAlarmTopic` / same |
| `ShipHub-Tracking-RunningTasks-Zero` | ECS/ContainerInsights `RunningTaskCount` | <1, 1 of 1 x 60 s; missing breaching | [Tracking zero tasks](#shiphub-alarm-tracking-running-tasks-zero) | same / same |
| `ShipHub-Carrier-Mock-RunningTasks-Zero` | ECS/ContainerInsights `RunningTaskCount` | <1, 1 of 1 x 60 s; missing breaching | [Carrier mock zero tasks](#shiphub-alarm-carrier-mock-running-tasks-zero) | same / same |
| `ShipHub-Carrier-Worker-RunningTasks-Zero` | ECS/ContainerInsights `RunningTaskCount` | <1, 1 of 1 x 60 s; missing breaching | [Carrier worker zero tasks](#shiphub-alarm-carrier-worker-running-tasks-zero) | same / same |
| `ShipHub-Carrier-Tracking-DLQ-NotEmpty` | SQS visible messages | >=1, 1 of 1 x 60 s | [Carrier DLQ](#shiphub-alarm-carrier-tracking-dlq-not-empty) | same / same |
| `ShipHub-Order-Tracking-DLQ-NotEmpty` | SQS visible messages | >=1, 1 of 1 x 60 s | [Order DLQ](#shiphub-alarm-order-tracking-dlq-not-empty) | same / same |
| `ShipHub-Order-Tracking-Message-Age` | SQS oldest message age | >=300 s, 2 of 2 x 60 s | [Order queue age](#shiphub-alarm-order-tracking-message-age) | same / same |
| `ShipHub-Carrier-Tracking-Message-Age` | SQS oldest message age | >=300 s, 2 of 2 x 60 s | [Carrier queue age](#shiphub-alarm-carrier-tracking-message-age) | same / same |
| `ShipHub-Backend-Target-5XX` | ALB target 5XX sum | >=5, 2 of 2 x 60 s | [Backend target 5XX](#shiphub-alarm-backend-target-5xx) | same / same |
| `ShipHub-Backend-Unhealthy-Targets` | ALB unhealthy hosts | >=1, 2 of 2 x 60 s | [Unhealthy targets](#shiphub-alarm-backend-unhealthy-targets) | same / same |
| `ShipHub-Backend-CPU-High` | ECS backend CPU average | >=85%, 3 of 3 x 60 s | [Backend CPU](#shiphub-alarm-backend-cpu-high) | same / same |
| `ShipHub-Postgres-CPU-High` | RDS CPU average | >=85%, 3 of 3 x 60 s | [PostgreSQL CPU](#shiphub-alarm-postgres-cpu-high) | same / same |

The two DLQ alarms existed as manually created alarms and were imported into `ShipHub-Day41` under their existing names, avoiding duplicates. On 2026-12-25 the CloudFormation update completed successfully (`UPDATE_COMPLETE` at 08:32:55 UTC). It created the SNS topic `shiphub-day44-operations`, added the other ten alarms, and set both `AlarmActions` and `OKActions` on all twelve alarms to that topic. The Day44 dashboard definition was also applied to `ShipHub-Day42`; CloudWatch returned no dashboard validation messages. The Day23 ($5/month) and Day41 ($10/month) budgets were preserved; each still has an actual-spend notification at 80% with its existing email subscriber. No alarm-topic email parameter was supplied, so email delivery was not configured or tested. The topic was removed during teardown.

The initial deployed alarm states included `ShipHub-Order-Tracking-DLQ-NotEmpty=ALARM` and `ShipHub-Carrier-Tracking-DLQ-NotEmpty=OK`. The order DLQ alarm remains a real backlog signal and needs investigation; do not clear or suppress it to make the alarm inventory appear healthy.

The approved zero-task check tested `ShipHub-Backend-RunningTasks-Zero`. Test began at 08:36:50 UTC; ECS reported desired=0/running=0 at 08:37:08 UTC. CloudWatch recorded the zero-valued datapoint for 08:37 UTC and changed the alarm from OK to ALARM at 08:38:16.744 UTC (about 69 seconds after ECS reached zero). The backend was restored to desired=1/running=1 at 08:39:12 UTC, and the alarm returned to OK at 08:40:16.742 UTC (about 65 seconds after restoration). The test generated a real brief backend interruption. ECS finished at desired=1/running=1/pending=0. This validates alarm state transitions, not email delivery or every alarm’s trigger path.

## Alarm response procedures

### <a id="shiphub-alarm-backend-running-tasks-zero"></a>Backend has zero running tasks

What it means: backend task telemetry is zero or missing. Who is hurt: every public API and seller workflow. Expected: never during normal operation. Start with the exact alarm command, then compare ECS events and recent logs. Do not scale repeatedly before reading service events.

1. `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api --region "$AWS_REGION" --query 'services[0].{Desired:desiredCount,Running:runningCount,Pending:pendingCount,TaskDefinition:taskDefinition,Events:events[0:5].message}' --output json`
2. `aws ecs list-tasks --cluster "$ECS_CLUSTER" --service-name shiphub-backend-api --desired-status STOPPED --region "$AWS_REGION"`
3. `aws logs tail /ecs/shiphub/backend-api --since 15m --region "$AWS_REGION"`
4. If a deployment is the cause, use the rollback recipe below after confirming the last known-good task definition.

Fixed when the service is stable at its intended desired count, readiness passes, target health is healthy, and the alarm returns to OK.

### <a id="shiphub-alarm-tracking-running-tasks-zero"></a>Tracking service has zero running tasks

What it means: tracking API tasks are absent or task telemetry is missing. Who is hurt: shipment tracking and order-tracking projections. Expected: never. Start with `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-tracking-service --region "$AWS_REGION" --output json`; inspect `aws logs tail /ecs/shiphub/tracking-service --since 15m --region "$AWS_REGION"`; then check `aws sqs get-queue-attributes --queue-url "$ORDER_QUEUE_URL" --attribute-names All --region "$AWS_REGION"`. Fixed when tracking is running, `/health/ready` reports connected dependencies from the VPC, the queue drains, and the alarm is OK.

### <a id="shiphub-alarm-carrier-mock-running-tasks-zero"></a>Carrier mock has zero running tasks

What it means: the internal carrier test endpoint is unavailable. Who is hurt: rate shopping and carrier integration tests. Expected: never while the deployment is active. Run `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-carrier-mock --region "$AWS_REGION" --output json` and `aws logs tail /ecs/shiphub/carrier-mock --since 15m --region "$AWS_REGION"`. Fixed when its task is healthy and a backend rate request completes without carrier dependency errors.

### <a id="shiphub-alarm-carrier-worker-running-tasks-zero"></a>Carrier tracking worker has zero running tasks

What it means: webhook tracking events are not being processed. Who is hurt: shipment status freshness. Expected: never during normal service. Run `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-carrier-tracking-worker --region "$AWS_REGION" --output json`, inspect worker logs, then inspect carrier queue and DLQ attributes. Fixed when a worker is running, queue age falls, and a known test event reaches the tracking projection.

### <a id="shiphub-alarm-carrier-tracking-dlq-not-empty"></a>Carrier tracking DLQ is not empty

What it means: carrier messages exhausted retries. Who is hurt: affected shipment updates. Expected: no visible DLQ messages. Start with `aws sqs get-queue-attributes --queue-url "$CARRIER_DLQ_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`; inspect worker logs and original event identifiers; find the downstream or payload failure before replay. Do not purge the DLQ. Fixed when root cause is corrected, messages are safely redriven or individually resolved, and count is zero.

### <a id="shiphub-alarm-order-tracking-dlq-not-empty"></a>Order tracking DLQ is not empty

What it means: order events failed repeated processing. Who is hurt: shipment projections and customer tracking. Expected: no visible DLQ messages. Run `aws sqs get-queue-attributes --queue-url "$ORDER_DLQ_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`; inspect tracking logs and payload/correlation IDs. Preserve messages until the failing dependency or schema is understood. Fixed when safe redrive succeeds and the DLQ count reaches zero.

### <a id="shiphub-alarm-order-tracking-message-age"></a>Order tracking message age is high

What it means: the oldest order event has waited at least five minutes. Who is hurt: customers waiting for fresh shipment status. Expected: age below 300 seconds. Run `aws sqs get-queue-attributes --queue-url "$ORDER_QUEUE_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`; compare tracking worker desired/running tasks and inspect tracking logs. Fixed when worker capacity is healthy and age remains below five minutes for two evaluation periods.

### <a id="shiphub-alarm-carrier-tracking-message-age"></a>Carrier tracking message age is high

What it means: carrier events are delayed at least five minutes. Who is hurt: shipment status freshness. Expected: age below 300 seconds. Check `aws sqs get-queue-attributes --queue-url "$CARRIER_QUEUE_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`; compare worker tasks and downstream tracking readiness. Fixed when oldest age remains below five minutes for two periods and the event backlog is falling.

### <a id="shiphub-alarm-backend-target-5xx"></a>Backend target 5XX responses

What it means: the ALB target emitted at least five 5XX responses per minute for two minutes. Who is hurt: API users. Expected: zero or rare isolated errors. Capture separate ALB and target 5XX metrics and correlate timestamps with backend logs and traces. `aws cloudwatch get-metric-statistics --namespace AWS/ApplicationELB --metric-name HTTPCode_Target_5XX_Count --dimensions Name=LoadBalancer,Value="$LB_DIMENSION" Name=TargetGroup,Value="$TARGET_GROUP_DIMENSION" --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Sum --region "$AWS_REGION"`. Also inspect `HTTPCode_ELB_5XX_Count`; an ALB-generated 502 and a target 5XX have different causes. Fixed when both counts return to zero and readiness/real requests succeed.

### <a id="shiphub-alarm-backend-unhealthy-targets"></a>Backend target is unhealthy

What it means: at least one registered backend target is unhealthy for two periods. Who is hurt: API availability and capacity. Expected: zero unhealthy targets. Run `aws elbv2 describe-target-health --target-group-arn "$TARGET_GROUP_ARN" --region "$AWS_REGION"`; compare target port and health-check path with `/health/live`, then inspect backend logs and ECS task health. Fixed when all targets are healthy for two periods and the API readiness endpoint passes.

### <a id="shiphub-alarm-backend-cpu-high"></a>Backend CPU is high

What it means: average backend CPU is at least 85% for three minutes. Who is hurt: API latency and request throughput. Expected: below the threshold. Check ECS CPU/memory, target latency, recent traces, and database/queue dependencies before changing task size. Run the `AWS/ECS CPUUtilization` command in the dashboard table. Fixed when CPU is below threshold for three periods and request errors and latency are acceptable.

### <a id="shiphub-alarm-postgres-cpu-high"></a>PostgreSQL CPU is high

What it means: RDS CPU averages at least 85% for three minutes. Who is hurt: order, shipment, and dashboard operations. Expected: below the threshold. Run `aws cloudwatch get-metric-statistics --namespace AWS/RDS --metric-name CPUUtilization --dimensions Name=DBInstanceIdentifier,Value=shiphub-day41-postgres --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Average Maximum --region "$AWS_REGION"`; inspect DB connections, freeable memory, read/write latency, and slow query evidence before a tier change. Fixed when CPU is below threshold for three periods and database health and application readiness pass.

## Operational recipes

### 1. Start the environment

Purpose: bring the existing test stack’s ECS services back to their recorded desired counts. Prerequisites: authenticated deploy-capable AWS identity and an approved maintenance window. Start from a stopped service only after checking the stack and task definition.

```bash
aws cloudformation describe-stacks --stack-name ShipHub-Day41 --region "$AWS_REGION" --query 'Stacks[0].StackStatus' --output text
aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region "$AWS_REGION" --query 'services[].{Name:serviceName,Desired:desiredCount,Running:runningCount,TaskDefinition:taskDefinition}' --output table
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-backend-api --desired-count 1 --region "$AWS_REGION"
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-tracking-service --desired-count 1 --region "$AWS_REGION"
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-carrier-mock --desired-count 1 --region "$AWS_REGION"
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-carrier-tracking-worker --desired-count 1 --region "$AWS_REGION"
aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region "$AWS_REGION"
```

Expected: all four services stable, desired=1 and running=1. Verify backend readiness and all alarm states. Estimated duration: 3–10 minutes. Expected alarms: service zero-task alarms may be ALARM while tasks start, then return OK. Recovery: if a service will not stabilize, stop repeating updates; inspect service events and use rollback.

### 2. Deploy the application

Purpose: deploy reviewed source using the repository’s existing GitHub Actions workflow. Prerequisites: reviewed changes, passing CI, approved OIDC role and CloudFormation permissions. The deploy workflow reuses the retained ECR repositories, builds immutable SHA images, updates CloudFormation, registers task definitions, runs the database migration, and updates services. The stack creates the `shiphub-day44-operations` SNS topic; use the `AlarmTopicArn` stack output to inspect it. Review the change set and alarm import operations in the workflow output. Once the workflow has registered the task definitions, the service update portion can be run explicitly as follows:

```bash
: "${BACKEND_TD:?Use the backend task-definition ARN printed by the register step}"
: "${TRACKING_TD:?Use the tracking task-definition ARN printed by the register step}"
: "${CARRIER_TD:?Use the carrier task-definition ARN printed by the register step}"
: "${WORKER_TD:?Use the worker task-definition ARN printed by the register step}"
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-backend-api --task-definition "$BACKEND_TD" --region "$AWS_REGION"
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-tracking-service --task-definition "$TRACKING_TD" --region "$AWS_REGION"
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-carrier-mock --task-definition "$CARRIER_TD" --region "$AWS_REGION"
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-carrier-tracking-worker --task-definition "$WORKER_TD" --region "$AWS_REGION"
aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region "$AWS_REGION"
curl -fsS "http://${BASE_URL}/health/ready"
```

Expected: CloudFormation update complete, services stable, health/readiness passing, alarms have both actions, and the existing `ShipHub-Day42` dashboard is updated. Estimated duration: 5–15 minutes. Expected alarms: task-count alarms can transition during rollout; 5XX/unhealthy-target alarms can fire if rollout fails. Recovery: stop rollout and use the rollback recipe. This repository does not run deployment from pull-request CI.

### 3. Roll back the application

Purpose: restore a known-good registered task definition after a bad application rollout. Prerequisites: identify the exact previous revision from service history, check migration compatibility, and get incident lead approval. Example command (replace `REVISION` with the inspected known-good integer; never guess it):

```bash
aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api --region "$AWS_REGION" --query 'services[0].{TaskDefinition:taskDefinition,Events:events[0:5].message}' --output json
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-backend-api --task-definition "shiphub-backend-api:REVISION" --region "$AWS_REGION"
aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services shiphub-backend-api --region "$AWS_REGION"
```

Repeat for other affected services only after verifying their own prior revisions. Verify health, readiness, queue drain, target health, and alarm recovery. Expected duration: 3–10 minutes. Expected alarms: zero-task and target alarms may fire during replacement. Recovery: reapply the last known-good revision; do not roll back a database migration unless its documented down migration is safe. **AWS rollback rehearsal passed on 2026-12-25:** backend revision 40 was changed to revision 39 at 08:48:58 UTC; revision 39 stabilized at 08:51:32 UTC and `/health/ready` returned `ready` with MongoDB, PostgreSQL, and both queues connected. Revision 40 was restored at 08:54:07 UTC and `/health/ready` passed again. The ALB target stayed healthy; the old target drained under the configured 300-second deregistration delay. The rollback did not alter the other three services or database schema.

### 4. Rotate one secret

Purpose: rotate a credential only in an isolated, approved environment. Candidate parameter name: `/shiphub/prod/backend/CARRIER_WEBHOOK_SECRET` (SSM SecureString). This parameter is shared production configuration; it was inspected by name only and was not rotated. Do not run the write below against the shared production parameter without explicit authorization, coordinated consumer updates, and a rollback value stored in the approved secret manager.

For an isolated test parameter, keep the new value out of shell history and command output. This example prepares both the backend and carrier-mock task definitions to reference the isolated parameter; it does not change the shared `/shiphub/prod/...` parameter:

```bash
set -euo pipefail
read -r -s -p 'New test webhook secret: ' NEW_SECRET; printf '\n'
export NEW_SECRET
SECRET_PARAMETER=/shiphub/test/backend/CARRIER_WEBHOOK_SECRET
secret_file=$(mktemp)
backend_file=$(mktemp)
carrier_file=$(mktemp)
trap 'rm -f "$secret_file" "$backend_file" "$carrier_file"; unset NEW_SECRET' EXIT
python3 - "$secret_file" "$SECRET_PARAMETER" <<'PY'
import json, os, sys
with open(sys.argv[1], 'w') as f:
    json.dump({'Name': sys.argv[2], 'Type': 'SecureString', 'Overwrite': True, 'Value': os.environ['NEW_SECRET']}, f)
PY
aws ssm put-parameter --cli-input-json "file://$secret_file" --region "$AWS_REGION" --query '{Name:Name,Version:Version}' --output json
for family in shiphub-backend-api shiphub-carrier-mock; do
  if [ "$family" = shiphub-backend-api ]; then task_file="$backend_file"; service=shiphub-backend-api; else task_file="$carrier_file"; service=shiphub-carrier-mock; fi
  aws ecs describe-task-definition --task-definition "$family" --region "$AWS_REGION" --query taskDefinition --output json > "$task_file"
  jq --arg secret "$SECRET_PARAMETER" 'del(.taskDefinitionArn,.revision,.status,.requiresAttributes,.compatibilities,.registeredAt,.registeredBy) | (.containerDefinitions[].secrets[] | select(.name == "CARRIER_WEBHOOK_SECRET").valueFrom) = $secret' "$task_file" > "$task_file.next"
  mv "$task_file.next" "$task_file"
  task_arn=$(aws ecs register-task-definition --cli-input-json "file://$task_file" --region "$AWS_REGION" --query 'taskDefinition.taskDefinitionArn' --output text)
  aws ecs update-service --cluster "$ECS_CLUSTER" --service "$service" --task-definition "$task_arn" --region "$AWS_REGION"
done
aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services shiphub-backend-api shiphub-carrier-mock --region "$AWS_REGION"
curl -fsS "http://${BASE_URL}/health/ready"
test -n "${VERIFY_SELLER_EMAIL:-}" && test -n "${VERIFY_SELLER_PASSWORD:-}"
cd shiphub-backend && npm run verify:deploy
```

The verification command needs the project’s dedicated verification seller credentials configured through its supported environment variables; do not place those values in the command history. Expected duration: 10–20 minutes. Expected: the two services stabilize, readiness passes, and the deployment verification completes its shipment journey. Expected alarms: none if coordinated; service or target errors may fire if consumers disagree. Recovery: return both services to their recorded prior task-definition ARNs and restore the previous test parameter version through an approved secure path. Actual shared-secret rotation: **BLOCKED / not performed**.

### 5. Tear down the environment

Purpose: stop hourly compute and remove the test stack while preserving queue messages, ECR images, the labels bucket, and both AWS Budgets. The user authorized this teardown. Before deleting the database, make and verify a final manual snapshot. Never continue past a failed snapshot or a non-available snapshot.

```bash
aws cloudformation describe-stack-resources --stack-name ShipHub-Day41 --region "$AWS_REGION" --query 'StackResources[].{Logical:LogicalResourceId,Type:ResourceType,Physical:PhysicalResourceId,Status:ResourceStatus}' --output table
aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region "$AWS_REGION" --query 'services[].{Name:serviceName,Desired:desiredCount,Running:runningCount}' --output table
aws rds describe-db-instances --db-instance-identifier shiphub-day41-postgres --region "$AWS_REGION" --query 'DBInstances[0].{Status:DBInstanceStatus,DeletionProtection:DeletionProtection,Class:DBInstanceClass}' --output table
```

With the services at zero and queues protected by `DeletionPolicy: Retain`, create the snapshot, wait for it to become available, and only then delete the retained DB instance. The snapshot name must be unique.

```bash
SNAPSHOT_ID=shiphub-day41-final-20261225
aws rds create-db-snapshot --db-instance-identifier shiphub-day41-postgres --db-snapshot-identifier "$SNAPSHOT_ID" --region "$AWS_REGION"
aws rds wait db-snapshot-available --db-snapshot-identifier "$SNAPSHOT_ID" --region "$AWS_REGION"
aws rds describe-db-snapshots --db-snapshot-identifier "$SNAPSHOT_ID" --region "$AWS_REGION" --query 'DBSnapshots[0].{Status:Status,Encrypted:Encrypted,Size:AllocatedStorage}' --output table
aws rds delete-db-instance --db-instance-identifier shiphub-day41-postgres --skip-final-snapshot --region "$AWS_REGION"
aws rds wait db-instance-deleted --db-instance-identifier shiphub-day41-postgres --region "$AWS_REGION"
aws cloudformation delete-stack --stack-name ShipHub-Day41 --region "$AWS_REGION"
aws cloudformation wait stack-delete-complete --stack-name ShipHub-Day41 --region "$AWS_REGION"
```

Then verify that the RDS instance, ALB, ECS cluster/services, and allocated public IPv4 addresses are absent. Check that both budgets remain, and that retained order queues and ECR repositories remain. If stack deletion fails, inspect stack events and remove only the specifically reported dependency; do not purge queues or delete the retained snapshot. Expected duration: 10–30 minutes plus snapshot creation. Expected alarms: service/target alarms may transition while services stop. Recovery: use the snapshot and retained images/queues under an approved restore plan. **Teardown completed on 2026-12-25:** the encrypted RDS snapshot is available; the RDS instance, stack, ALB, ECS cluster/services, and stack SNS topic are deleted. Final checks found no active ShipHub EC2 instance, NAT gateway, VPC endpoint, public IPv4 address, or alarm. Both budgets remain. Retained queues, ECR repositories, snapshot, shared S3 bucket, and log storage may incur storage/request charges. See [`CLEANUP-REVIEW.md`](CLEANUP-REVIEW.md) for evidence.

## Validation and rehearsal record

- CloudFormation deployment completed with all twelve CloudWatch alarms owned by the stack, each with both ALARM and OK actions pointing to `ShipHubAlarmTopic`. The dashboard update returned no validation messages. The alarm topic has no email subscription from this deployment because no `AlarmNotificationEmail` value was supplied; mailbox delivery remains unverified.
- Zero-task detection was exercised on the backend. ECS reached zero at 08:37:08 UTC; the alarm entered ALARM at 08:38:16.744 UTC, then after restoration to 1/1 at 08:39:12 UTC it returned to OK at 08:40:16.742 UTC. Detection took about 69 seconds after ECS reached zero. This is one backend alarm-path test, not a test of all alarms.
- Rollback rehearsal passed: backend task definition 40 → 39 → 40; both revisions passed ALB readiness. Start 08:48:58 UTC, revision 39 stable 08:51:32 UTC, revision 40 restored 08:54:07 UTC.
- Teardown completed: the dashboard, stack, ALB, RDS instance, ECS cluster/services, and stack SNS topic are removed. The encrypted RDS snapshot is available. Queues and ECR repositories were intentionally retained, and both AWS Budgets remain. See [`CLEANUP-REVIEW.md`](CLEANUP-REVIEW.md) for final inventory evidence.
- Peer test instructions: ask a peer to use only “First five minutes” to triage a non-production simulated tracking-service outage. Record the peer’s permission, time, hesitations, missing commands, and changes here. No peer was available in this session, so peer validation is **BLOCKED** and no feedback is claimed.
- Local validation after these changes: `npm run docs:validate` passed and `npm run docs:test` passed 7/7. Backend unit/integration tests passed 16/16 suites and 156/156 tests against temporary local MongoDB/PostgreSQL instances, which were stopped and removed afterward. The E2E suite passed using LocalStack, the local PostgreSQL service, and a temporary MongoDB instance; the E2E bucket and queues were removed, including leftovers from an initial setup failure. The CI migration and idempotency check passed and its temporary database was dropped. Backend lint passed with four existing warnings. Frontend lint/build passed; carrier mock tests passed 4/4. GitHub Actions itself was not run from this session.
- The order DLQ contained 124 visible messages and its main queue had 2 in-flight messages before teardown, so both order queues and all ECR repositories were retained. After the final encrypted RDS snapshot became available, the DB instance and stack were deleted. The two retained imported DLQ alarms were removed as orphaned resources. See [`CLEANUP-REVIEW.md`](CLEANUP-REVIEW.md) for final inventory and remaining storage/request costs.

