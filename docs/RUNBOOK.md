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

The AWS account ID is intentionally omitted from this runbook and must be masked in evidence. The observed region is `ap-south-1`. MongoDB Atlas is external to this AWS account. App readiness confirmed MongoDB connectivity on 2026-12-26, but it does not measure saturation. The Atlas Metrics screenshot showed a `Connections` chart option but no numerical connection values; its selected dates did not match the chart timestamp. CPU/IOPS charts were not shown, and Atlas documents that Free/Flex metrics views omit CPU while Disk IOPS is available on M10+ clusters. The screenshot did not expose the cluster tier name. See the [Day 43 runbook](../infra/aws/deploy/runbooks/day43/runbook.md) for details.

## Access prerequisites

- AWS CLI v2, `jq`, `curl`, and access to this repository.
- Authenticate through the approved AWS profile or SSO session. Do not put access keys in shell history. Confirm identity and region before changing anything:

```bash
set -euo pipefail
export AWS_REGION=ap-south-1
export ECS_CLUSTER=shiphub-day41-cluster
BASE_URL=$(aws elbv2 describe-load-balancers --names shiphub-day41-alb --region "$AWS_REGION" --query 'LoadBalancers[0].DNSName' --output text)
ALB_ARN=$(aws elbv2 describe-load-balancers --names shiphub-day41-alb --region "$AWS_REGION" --query 'LoadBalancers[0].LoadBalancerArn' --output text)
export LB_DIMENSION="${ALB_ARN#*:loadbalancer/}"
TARGET_GROUP_ARN=$(aws elbv2 describe-target-groups --names shiphub-day41-backend --region "$AWS_REGION" --query 'TargetGroups[0].TargetGroupArn' --output text)
export TARGET_GROUP_DIMENSION="${TARGET_GROUP_ARN##*:}"
if [ -z "$BASE_URL" ] || [ "$BASE_URL" = None ] || [ -z "$ALB_ARN" ] || [ "$ALB_ARN" = None ] || \
   [ -z "$TARGET_GROUP_ARN" ] || [ "$TARGET_GROUP_ARN" = None ] || \
   [ -z "$LB_DIMENSION" ] || [ "$LB_DIMENSION" = "$ALB_ARN" ] || \
   [ -z "$TARGET_GROUP_DIMENSION" ] || [ "$TARGET_GROUP_DIMENSION" = "$TARGET_GROUP_ARN" ]; then
  echo 'Could not extract CloudWatch dimensions from the ALB and target group ARNs.' >&2
  exit 1
fi
case "$LB_DIMENSION" in app/*) ;; *) echo 'ALB ARN did not contain the app/ metric dimension.' >&2; exit 1 ;; esac
case "$TARGET_GROUP_DIMENSION" in targetgroup/*) ;; *) echo 'Target-group ARN did not contain the targetgroup/ metric dimension.' >&2; exit 1 ;; esac
export BASE_URL ALB_ARN TARGET_GROUP_ARN
export START_TIME="$(date -u -d '10 minutes ago' '+%Y-%m-%dT%H:%M:%SZ')"
export END_TIME="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
ORDER_QUEUE_URL=$(aws sqs get-queue-url --queue-name shiphub-prod-order-to-tracking --region "$AWS_REGION" --query QueueUrl --output text)
ORDER_DLQ_URL=$(aws sqs get-queue-url --queue-name shiphub-prod-order-to-tracking-dlq --region "$AWS_REGION" --query QueueUrl --output text)
CARRIER_QUEUE_URL=$(aws sqs get-queue-url --queue-name shiphub-prod-carrier-tracking-events --region "$AWS_REGION" --query QueueUrl --output text)
CARRIER_DLQ_URL=$(aws sqs get-queue-url --queue-name shiphub-prod-carrier-tracking-dlq --region "$AWS_REGION" --query QueueUrl --output text)
ORDER_QUEUE_ARN=$(aws sqs get-queue-attributes --queue-url "$ORDER_QUEUE_URL" --attribute-names QueueArn --region "$AWS_REGION" --query 'Attributes.QueueArn' --output text)
ORDER_DLQ_ARN=$(aws sqs get-queue-attributes --queue-url "$ORDER_DLQ_URL" --attribute-names QueueArn --region "$AWS_REGION" --query 'Attributes.QueueArn' --output text)
CARRIER_QUEUE_ARN=$(aws sqs get-queue-attributes --queue-url "$CARRIER_QUEUE_URL" --attribute-names QueueArn --region "$AWS_REGION" --query 'Attributes.QueueArn' --output text)
CARRIER_DLQ_ARN=$(aws sqs get-queue-attributes --queue-url "$CARRIER_DLQ_URL" --attribute-names QueueArn --region "$AWS_REGION" --query 'Attributes.QueueArn' --output text)
export ORDER_QUEUE_URL ORDER_DLQ_URL CARRIER_QUEUE_URL CARRIER_DLQ_URL
export ORDER_QUEUE_ARN ORDER_DLQ_ARN CARRIER_QUEUE_ARN CARRIER_DLQ_ARN
describe_latest_stopped_task() {
  local service_name="$1"
  local task_arn
  task_arn=$(aws ecs list-tasks --cluster "$ECS_CLUSTER" --service-name "$service_name" --desired-status STOPPED --region "$AWS_REGION" --query 'taskArns[0]' --output text)
  if [ -z "$task_arn" ] || [ "$task_arn" = None ]; then
    echo "No stopped task is currently returned for $service_name."
    return 0
  fi
  aws ecs describe-tasks --cluster "$ECS_CLUSTER" --tasks "$task_arn" --region "$AWS_REGION" \
    --query 'tasks[].{Stopped:stoppedReason,Containers:containers[].{Name:name,Reason:reason,Exit:exitCode}}' --output json
}
aws sts get-caller-identity
aws configure list
```

The metric range is UTC from ten minutes before this setup to setup time. Rerun
this setup block immediately before metric investigation if more than ten
minutes have passed, so the CloudWatch query uses a fresh range. The ALB metric
dimension must look like `app/name/id`; the target-group dimension must look
like `targetgroup/name/id`. Stop if either ARN lookup returns `None` because
the stack is absent or the identity lacks permission.

- Read-only incident triage needs ECS describe/list, CloudWatch alarm/metric/log reads, ELB describe, SQS queue-attribute reads, RDS describe, and CloudFormation describe access. Approved native SQS redrive additionally needs `sqs:StartMessageMoveTask`, `sqs:ListMessageMoveTasks`, and `sqs:CancelMessageMoveTask` for the DLQ; the SQS-managed redrive also needs its documented source/destination queue and KMS permissions. Deployment additionally needs the exact CloudFormation service permissions, `iam:PassRole` for the template roles, ECR, ECS, S3, SSM, and Service Discovery actions described by the deployment role policy. The GitHub OIDC deployment role needs `cloudwatch:DescribeAlarms` on the two retained DLQ alarm ARNs for the import precheck. Alarm migration requires CloudFormation change-set import permissions. Do not grant `AdministratorAccess` as a workaround.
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

**What it means:** ECS reports fewer than one running backend task, or task telemetry is missing. **Who is affected:** all public APIs and seller workflows. **Expected behaviour:** never while the environment is in service; during an approved teardown, this alarm is expected. **First command:** `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api --region "$AWS_REGION" --query 'services[0].{Desired:desiredCount,Running:runningCount,Pending:pendingCount,TaskDefinition:taskDefinition,Events:events[0:5].message}' --output json`.

1. Run the first command and note desired, running, pending, deployment task definition, and recent service events.
2. Inspect the most recently returned stopped task and its container exit reason: `describe_latest_stopped_task shiphub-backend-api`.
3. Read recent backend logs: `aws logs tail /ecs/shiphub/backend-api --since 15m --region "$AWS_REGION"`.
4. If a rollout introduced the failure, compare the active task definition with the last known-good revision and follow **3. Roll back the application**. If no deployment caused it, correct the evidenced dependency/configuration issue first; only then restore desired count with `aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-backend-api --desired-count 1 --region "$AWS_REGION"`.
5. Wait and verify: `aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services shiphub-backend-api --region "$AWS_REGION"`; then check `curl -fsS "http://${BASE_URL}/health/ready"` and `aws elbv2 describe-target-health --target-group-arn "$TARGET_GROUP_ARN" --region "$AWS_REGION"`.

**Confirm recovery:** desired and running counts meet the approved value, readiness returns success, targets are healthy, and the alarm returns to `OK`. Do not run recovery commands during a planned teardown.

### <a id="shiphub-alarm-tracking-running-tasks-zero"></a>Tracking service has zero running tasks

**What it means:** no tracking API task is running, or task telemetry is missing. **Who is affected:** shipment tracking and order-event projections. **Expected behaviour:** never while serving traffic; expected during approved teardown. **First command:** `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-tracking-service --region "$AWS_REGION" --output json`.

1. Check desired/running/pending counts and service events with the first command.
2. Inspect the most recently returned stopped task and its container exit reason: `describe_latest_stopped_task shiphub-tracking-service`.
3. Read `aws logs tail /ecs/shiphub/tracking-service --since 15m --region "$AWS_REGION"` and inspect order queue depth using `aws sqs get-queue-attributes --queue-url "$ORDER_QUEUE_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`.
4. Fix the observed cause. If a bad deployment caused it, use the rollback recipe. Restore desired count to 1 only after the dependency is healthy: `aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-tracking-service --desired-count 1 --region "$AWS_REGION"`.
5. Run `aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services shiphub-tracking-service --region "$AWS_REGION"` and verify its private `/health/ready` endpoint from an approved in-VPC host or ECS execute-command session.

**Confirm recovery:** a task is running at desired count, private readiness reports connected dependencies, order queue age is falling, and the alarm returns to `OK`.

### <a id="shiphub-alarm-carrier-mock-running-tasks-zero"></a>Carrier mock has zero running tasks

**What it means:** the carrier mock service has no running task or its task metric is missing. **Who is affected:** rate shopping and carrier integration workflows. **Expected behaviour:** at least one task while the environment is active; zero during approved teardown. **First command:** `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-carrier-mock --region "$AWS_REGION" --output json`.

1. Check service counts/events, then inspect the latest stopped task and container exit reason with `describe_latest_stopped_task shiphub-carrier-mock`.
2. Read `aws logs tail /ecs/shiphub/carrier-mock --since 15m --region "$AWS_REGION"`; check backend dependency errors and task health.
3. Correct the failure shown by events/logs. For a bad revision, follow the rollback recipe. Otherwise restore one task with `aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-carrier-mock --desired-count 1 --region "$AWS_REGION"`.
4. Run `aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services shiphub-carrier-mock --region "$AWS_REGION"` and verify carrier health from an approved in-VPC host or ECS execute-command session.

**Confirm recovery:** desired/running counts meet the approved value, the carrier health endpoint succeeds, a backend rate request has no carrier dependency error, and the alarm returns to `OK`.

### <a id="shiphub-alarm-carrier-worker-running-tasks-zero"></a>Carrier tracking worker has zero running tasks

**What it means:** no carrier event worker is running or its task metric is missing. **Who is affected:** customers waiting for carrier updates to appear in tracking. **Expected behaviour:** at least one worker while service is active; zero during approved teardown. **First command:** `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-carrier-tracking-worker --region "$AWS_REGION" --output json`.

1. Check service events and counts; inspect the latest stopped task and container exit reason with `describe_latest_stopped_task shiphub-carrier-tracking-worker`.
2. Read `aws logs tail /ecs/shiphub/carrier-tracking-worker --since 15m --region "$AWS_REGION"` and check carrier queue and DLQ attributes using the commands in the carrier queue/DLQ sections below.
3. Correct the evidenced dependency or task-definition problem. If the current revision caused the failure, follow the rollback recipe. Otherwise restore one worker with `aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-carrier-tracking-worker --desired-count 1 --region "$AWS_REGION"`.
4. Wait with `aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services shiphub-carrier-tracking-worker --region "$AWS_REGION"` and confirm a controlled test event is processed end-to-end.

**Confirm recovery:** worker is stable, carrier queue age trends down, the test event appears in the tracking projection, and the alarm returns to `OK`.

### <a id="shiphub-alarm-carrier-tracking-dlq-not-empty"></a>Carrier tracking DLQ is not empty

**What it means:** one or more carrier events exceeded their receive limit and moved to the DLQ. **Who is affected:** the shipments represented by those events. **Expected behaviour:** zero visible messages. **First command:** `aws sqs get-queue-attributes --queue-url "$CARRIER_DLQ_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`.

1. Record visible/in-flight/delayed counts and inspect worker logs: `aws logs tail /ecs/shiphub/carrier-tracking-worker --since 60m --region "$AWS_REGION"`. Correlate event IDs, payload/schema, receive failures, and dependency errors without deleting messages.
2. Check the active worker and destination queue capacity with `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-carrier-tracking-worker --region "$AWS_REGION" --output table` and `aws sqs get-queue-attributes --queue-url "$CARRIER_QUEUE_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`.
3. Fix the consumer or payload problem and prove the worker is healthy before replay. Obtain incident-owner approval; native redrive replays the DLQ backlog to its source queue and does not provide a per-message count limit. Do not purge, redrive an unexplained backlog, or run a second redrive while one is active.
4. For an approved full-backlog redrive, inspect the command with the incident owner, then start at a conservative rate: `aws sqs start-message-move-task --source-arn "$CARRIER_DLQ_ARN" --destination-arn "$CARRIER_QUEUE_ARN" --max-number-of-messages-per-second 5 --region "$AWS_REGION"`. Monitor with `aws sqs list-message-move-tasks --source-arn "$CARRIER_DLQ_ARN" --max-results 1 --region "$AWS_REGION"`; if the consumer or destination becomes unhealthy, copy the running task’s `TaskHandle` from that result into `MOVE_TASK_HANDLE` and run `aws sqs cancel-message-move-task --task-handle "$MOVE_TASK_HANDLE" --region "$AWS_REGION"`. Cancellation does not undo messages already moved.
5. If only selected messages are approved, do not use native bulk redrive; preserve the DLQ and perform an explicitly reviewed, audited per-message recovery procedure with the message owner.

**Confirm recovery:** root cause is fixed, the approved messages are processed once according to application idempotency rules, source queue age is below threshold, DLQ visible count is zero or remaining messages have a documented disposition, and the alarm is `OK` when no visible messages remain.

### <a id="shiphub-alarm-order-tracking-dlq-not-empty"></a>Order tracking DLQ is not empty

**What it means:** order events exceeded their receive limit and moved to the DLQ. **Who is affected:** shipment projections and customer tracking for those orders. **Expected behaviour:** zero visible messages. **First command:** `aws sqs get-queue-attributes --queue-url "$ORDER_DLQ_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`.

1. Record counts and inspect `aws logs tail /ecs/shiphub/tracking-service --since 60m --region "$AWS_REGION"`; correlate event/order IDs, schema errors, and dependency failures. Do not delete or purge messages.
2. Verify tracking consumer health with `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-tracking-service --region "$AWS_REGION" --output table`; verify destination load with `aws sqs get-queue-attributes --queue-url "$ORDER_QUEUE_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`.
3. Correct and verify the consumer or data problem. Obtain incident-owner approval because native redrive replays the whole eligible DLQ backlog; it cannot select a message count. Never redrive unexplained messages.
4. For an approved full-backlog replay, start slowly: `aws sqs start-message-move-task --source-arn "$ORDER_DLQ_ARN" --destination-arn "$ORDER_QUEUE_ARN" --max-number-of-messages-per-second 5 --region "$AWS_REGION"`. Monitor with `aws sqs list-message-move-tasks --source-arn "$ORDER_DLQ_ARN" --max-results 1 --region "$AWS_REGION"`. If the destination or consumer becomes unhealthy, copy the running task’s `TaskHandle` into `MOVE_TASK_HANDLE` and run `aws sqs cancel-message-move-task --task-handle "$MOVE_TASK_HANDLE" --region "$AWS_REGION"`; already moved messages stay moved.
5. For selective recovery, retain the DLQ and use a separately reviewed per-message process; do not invoke native bulk redrive.

**Confirm recovery:** replayed events are processed according to idempotency rules, source queue age is below threshold, DLQ visible count is zero or remaining messages have a documented disposition, and the alarm returns to `OK` when the DLQ is empty.

### <a id="shiphub-alarm-order-tracking-message-age"></a>Order tracking message age is high

**What it means:** the oldest order event has waited at least 300 seconds for processing. **Who is affected:** customers waiting for shipment status updates. **Expected behaviour:** age below 300 seconds; the alarm needs two consecutive 60-second breaching periods. **First command:** `aws sqs get-queue-attributes --queue-url "$ORDER_QUEUE_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`.

1. Record queue depth and age metrics: `aws cloudwatch get-metric-statistics --namespace AWS/SQS --metric-name ApproximateAgeOfOldestMessage --dimensions Name=QueueName,Value=shiphub-prod-order-to-tracking --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Maximum --region "$AWS_REGION"`.
2. Check tracking service desired/running tasks with `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-tracking-service --region "$AWS_REGION" --output table`, then inspect tracking logs for errors.
3. Fix the consumer/dependency problem. If the active queue is backed up, restore healthy consumer capacity and monitor; do not redrive a DLQ until its own recovery steps and approval are satisfied.
4. Recheck queue counts and age after the consumer resumes.

**Confirm recovery:** queue age stays below 300 seconds for two complete evaluation periods, depth is stable or falling, and the alarm is `OK`.

### <a id="shiphub-alarm-carrier-tracking-message-age"></a>Carrier tracking message age is high

**What it means:** the oldest carrier event waited at least 300 seconds. **Who is affected:** customers waiting for fresh carrier status. **Expected behaviour:** age below 300 seconds; two consecutive 60-second breaching periods trigger the alarm. **First command:** `aws sqs get-queue-attributes --queue-url "$CARRIER_QUEUE_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible ApproximateNumberOfMessagesDelayed --region "$AWS_REGION"`.

1. Read age datapoints: `aws cloudwatch get-metric-statistics --namespace AWS/SQS --metric-name ApproximateAgeOfOldestMessage --dimensions Name=QueueName,Value=shiphub-prod-carrier-tracking-events --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Maximum --region "$AWS_REGION"`.
2. Check worker desired/running tasks with `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-carrier-tracking-worker --region "$AWS_REGION" --output table`; inspect worker logs and tracking-service health.
3. Fix the evidenced consumer or dependency failure and watch the queue drain. Treat a non-empty DLQ under its own procedure; do not purge it.
4. Repeat the queue attribute and age checks after service recovery.

**Confirm recovery:** age remains below 300 seconds for two complete periods, queue depth trends down, controlled tracking events process, and the alarm returns to `OK`.

### <a id="shiphub-alarm-backend-target-5xx"></a>Backend target 5XX responses

**What it means:** the backend target returned at least five 5XX responses in each of two 60-second periods. **Who is affected:** API users and seller workflows. **Expected behaviour:** zero target 5XX responses; isolated client/network errors should be distinguished from sustained target failures. **First command:** `aws cloudwatch get-metric-statistics --namespace AWS/ApplicationELB --metric-name HTTPCode_Target_5XX_Count --dimensions Name=LoadBalancer,Value="$LB_DIMENSION" Name=TargetGroup,Value="$TARGET_GROUP_DIMENSION" --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Sum --region "$AWS_REGION"`.

1. Run the first command, then compare ALB-generated errors separately: `aws cloudwatch get-metric-statistics --namespace AWS/ApplicationELB --metric-name HTTPCode_ELB_5XX_Count --dimensions Name=LoadBalancer,Value="$LB_DIMENSION" --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Sum --region "$AWS_REGION"`.
2. Check targets with `aws elbv2 describe-target-health --target-group-arn "$TARGET_GROUP_ARN" --region "$AWS_REGION"` and read backend logs with `aws logs tail /ecs/shiphub/backend-api --since 15m --region "$AWS_REGION"`. Match UTC time windows and correlation IDs. An ALB-generated 502 and a target-generated 5XX are distinct; if reset cause evidence is absent, record it as unresolved rather than guessing.
3. Check service events/counts with `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api --region "$AWS_REGION" --output json`. Correct the proven target, dependency, or deployment fault. If the failing deployment is implicated, follow the rollback recipe.
4. Recheck both metrics and run `curl -fsS "http://${BASE_URL}/health/ready"` after remediation.

**Confirm recovery:** target and ALB 5XX counts remain below the alarm threshold for two complete periods, readiness passes, representative API requests succeed, and the alarm returns to `OK`.

### <a id="shiphub-alarm-backend-unhealthy-targets"></a>Backend target is unhealthy

**What it means:** at least one backend target is unhealthy for two consecutive 60-second periods. **Who is affected:** API availability and redundancy. **Expected behaviour:** zero unhealthy targets while service is active. **First command:** `aws elbv2 describe-target-health --target-group-arn "$TARGET_GROUP_ARN" --region "$AWS_REGION"`.

1. Record each target’s state/reason and check ECS desired/running counts with `aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api --region "$AWS_REGION" --output table`.
2. Compare the target health reason with the configured health-check path/port and inspect backend logs: `aws logs tail /ecs/shiphub/backend-api --since 15m --region "$AWS_REGION"`.
3. Correct the proven port/path, dependency, or task startup issue. If caused by a new task definition, use the rollback recipe; do not deregister targets manually to hide the alarm.
4. Verify readiness with `curl -fsS "http://${BASE_URL}/health/ready"` and query target health again.

**Confirm recovery:** every registered target is healthy for two complete periods, readiness passes, and the alarm returns to `OK`.

### <a id="shiphub-alarm-backend-cpu-high"></a>Backend CPU is high

**What it means:** backend average CPU is at least 85% for three consecutive 60-second periods. **Who is affected:** API latency and request throughput. **Expected behaviour:** below 85% outside a planned load test. **First command:** `aws ecs describe-services --cluster shiphub-day41-cluster --services shiphub-backend-api --region ap-south-1`.

1. Check desired/running counts, recent deployment events, and task definition with the first command.
2. Query CPU and memory over the initialized time range: `aws cloudwatch get-metric-statistics --namespace AWS/ECS --metric-name CPUUtilization --dimensions Name=ClusterName,Value="$ECS_CLUSTER" Name=ServiceName,Value=shiphub-backend-api --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Average Maximum --region "$AWS_REGION"`; repeat for `MemoryUtilization`.
3. Compare request latency/5XX, recent traces, database and queue health. Reduce load or scale only under the approved capacity plan; do not change task sizing based on one sample. If a rollout correlates with the rise, follow the rollback recipe.
4. After the cause is addressed, repeat CPU and readiness checks.

**Confirm recovery:** CPU stays below 85% for three complete periods, target health and readiness pass, and API latency/errors are within the tested operating range.

### <a id="shiphub-alarm-postgres-cpu-high"></a>PostgreSQL CPU is high

**What it means:** PostgreSQL average CPU is at least 85% for three consecutive 60-second periods. **Who is affected:** order writes/reads, shipment workflows, and dashboards. **Expected behaviour:** below 85% in normal operation. **First command:** `aws cloudwatch get-metric-statistics --namespace AWS/RDS --metric-name CPUUtilization --dimensions Name=DBInstanceIdentifier,Value=shiphub-day41-postgres --start-time "$START_TIME" --end-time "$END_TIME" --period 60 --statistics Average Maximum --region "$AWS_REGION"`.

1. Run the first command and check instance status: `aws rds describe-db-instances --db-instance-identifier shiphub-day41-postgres --region "$AWS_REGION" --query 'DBInstances[0].{Status:DBInstanceStatus,Class:DBInstanceClass,MultiAZ:MultiAZ}' --output table`.
2. Inspect connections, freeable memory, and read/write latency with this runnable loop, using the same bounded period for each metric:

   ```bash
   for metric in DatabaseConnections FreeableMemory ReadLatency WriteLatency; do
     aws cloudwatch get-metric-statistics --namespace AWS/RDS --metric-name "$metric" \
       --dimensions Name=DBInstanceIdentifier,Value=shiphub-day41-postgres \
       --start-time "$START_TIME" --end-time "$END_TIME" --period 60 \
       --statistics Average Maximum --region "$AWS_REGION"
   done
   ```
3. Correlate slow-query evidence and backend logs. Reduce expensive workload or use the approved database capacity plan; do not reboot or resize based on a single metric. MongoDB Atlas saturation is not covered by this RDS alarm and must be checked separately in Atlas.
4. After the cause is corrected, recheck the metrics and backend readiness.

**Confirm recovery:** PostgreSQL is `available`, CPU is below 85% for three complete periods, database-dependent readiness succeeds, and the alarm returns to `OK`.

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

Purpose: rotate `CARRIER_WEBHOOK_SECRET`, which is read by both `shiphub-backend-api` (validates carrier webhooks) and `shiphub-carrier-mock` (sends them). ECS injects an SSM `SecureString` when a task starts, so changing SSM alone does not update running tasks.

Prerequisites: an approved isolated ShipHub environment with both services at desired/running 1/1; AWS CLI, `jq`, Python 3, and `k6`; the exact SSM parameter path already referenced by both active task definitions; a maintenance window; and the prior secret available in the approved secret manager for rollback. Confirm the AWS identity and save the current task-definition ARNs and SSM parameter version without retrieving or printing the secret. Pause all carrier webhook sends until both services have finished rolling, because old and new tasks must not exchange webhook requests during the cutover. Do not rotate the shared `/shiphub/prod/backend/CARRIER_WEBHOOK_SECRET` without explicit change approval. For an isolated rehearsal, use an isolated stack and the test parameter path already configured in both task definitions.

The environment was torn down earlier on 2026-12-26 and redeployed later to configure alarm email, then torn down again. The rotation recipe was not executed against the shared parameter or live services. The Day 44 assignment requires a complete written recipe; it does not require rehearsing secret rotation. Use an approved isolated parameter and environment for any future exercise.

```bash
set -euo pipefail
export AWS_REGION=ap-south-1
export ECS_CLUSTER=shiphub-day41-cluster
# Use the same parameter path shown in both active task definitions. The
# recorded shared deployment uses this production-labelled path; do not run
# against it without explicit change approval.
SECRET_PARAMETER=/shiphub/prod/backend/CARRIER_WEBHOOK_SECRET
SERVICES=(shiphub-backend-api shiphub-carrier-mock)

aws sts get-caller-identity --region "$AWS_REGION"
aws ecs describe-services --cluster "$ECS_CLUSTER" --services "${SERVICES[@]}" --region "$AWS_REGION" \
  --query 'services[].{Service:serviceName,Desired:desiredCount,Running:runningCount,TaskDefinition:taskDefinition}' --output table
```

Before writing the parameter, confirm both active task definitions reference the same `SECRET_PARAMETER`. Record the task-definition ARNs from the service output. Record the parameter version without asking AWS to decrypt or display its value:

```bash
aws ssm get-parameter --name "$SECRET_PARAMETER" --region "$AWS_REGION" \
  --query 'Parameter.{Name:Name,Type:Type,Version:Version}' --output json
```

Generate the new value in the approved password manager, then enter it at the hidden prompt below. The temporary payload file is created with owner-only permissions, is removed by the exit trap, and the AWS response prints only the parameter name and version.

```bash
read -r -s -p 'New webhook secret: ' NEW_SECRET; printf '\n'
test -n "$NEW_SECRET"
export NEW_SECRET
secret_file=$(mktemp)
chmod 600 "$secret_file"
trap 'rm -f "$secret_file"; unset NEW_SECRET CARRIER_WEBHOOK_SECRET' EXIT
python3 - "$secret_file" "$SECRET_PARAMETER" <<'PY'
import json, os, sys
with open(sys.argv[1], 'w') as f:
    json.dump({'Name': sys.argv[2], 'Type': 'SecureString', 'Overwrite': True,
               'Value': os.environ['NEW_SECRET']}, f)
PY
aws ssm put-parameter --cli-input-json "file://$secret_file" --region "$AWS_REGION" \
  --query '{Name:Name,Version:Version}' --output json
```

With webhook traffic still paused, force both services to replace their tasks. New tasks fetch the current SecureString version at startup. Keep both update calls together, then wait for both deployments to settle:

```bash
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-backend-api \
  --force-new-deployment --region "$AWS_REGION" --query 'service.{Name:serviceName,TaskDefinition:taskDefinition}' --output json
aws ecs update-service --cluster "$ECS_CLUSTER" --service shiphub-carrier-mock \
  --force-new-deployment --region "$AWS_REGION" --query 'service.{Name:serviceName,TaskDefinition:taskDefinition}' --output json
aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services "${SERVICES[@]}" --region "$AWS_REGION"
aws ecs describe-services --cluster "$ECS_CLUSTER" --services "${SERVICES[@]}" --region "$AWS_REGION" \
  --query 'services[].{Service:serviceName,Desired:desiredCount,Running:runningCount,Pending:pendingCount,TaskDefinition:taskDefinition}' --output table
```

Verify the backend readiness endpoint and target health, then exercise one authenticated webhook with the `smoke` profile. Run k6 from the directory containing `webhook.js` and `fixtures.json`; pass the secret through the process environment, not a command-line argument. A successful run must show accepted HTTP 202 responses and zero webhook failures.

```bash
export BASE_URL="http://${BASE_URL}"
export CARRIER_WEBHOOK_SECRET="$NEW_SECRET"
curl -fsS "$BASE_URL/health/ready"
aws elbv2 describe-target-health --target-group-arn "$TARGET_GROUP_ARN" --region "$AWS_REGION" \
  --query 'TargetHealthDescriptions[].TargetHealth.State' --output table
(cd infra/aws/deploy/load/day43 && PROFILE=smoke CORRELATION_ID=day44-secret-rotation k6 run webhook.js)
```

If the deployment verifier is part of the approved change, run it after the webhook smoke check with its dedicated verification seller credentials already configured securely; use `SHIPHUB_BASE_URL="$BASE_URL" npm run verify:deploy` from `shiphub-backend`. Never place seller credentials or the webhook secret in shell history, runbook output, or tickets. Resume webhook traffic only after the new secret succeeds and both services are stable.

Expected duration: 10–20 minutes, including the two ECS rolling deployments, readiness/target checks, and the 30-second k6 smoke profile; allow extra time for the optional full deployment verifier. Expected alarms: **none** during a healthy rolling update. The zero-task alarms for backend and carrier mock should stay OK because at least one task remains running; the backend unhealthy-target alarm should stay OK. If tasks fail to fetch the parameter or pass health checks, `ShipHub-Backend-RunningTasks-Zero` or `ShipHub-Carrier-Mock-RunningTasks-Zero` can fire after a 60-second period, and `ShipHub-Backend-Unhealthy-Targets` can fire after two 60-second periods. `ShipHub-Backend-Target-5XX` requires at least five target 5XX responses in each of two periods; a webhook secret mismatch returns HTTP 401, so it is a failed request but does not by itself satisfy that 5XX alarm. Sustained backend CPU at or above 85% for three periods can also trigger `ShipHub-Backend-CPU-High`. Check the alarm states before resuming traffic.

Rollback: keep webhook traffic paused; restore the prior secret from the approved secret manager to the same SSM parameter without printing it; force new deployments of both services again; wait for stability; rerun readiness, target-health, and authenticated webhook checks; then resume traffic. Rolling back task definitions alone is insufficient because they reference the same SSM parameter path and newly started tasks would still fetch its current value. Record only the parameter version, task-definition ARNs, test result, and alarm transitions.

SNS status: the 2026-12-26 redeployment supplied `AlarmNotificationEmail`; its CloudFormation-managed subscription was confirmed before teardown, while one duplicate remained pending. The 2026-12-27 deployment also supplied the address, but its subscription confirmation state was not captured before the topic was deleted during final teardown. No endpoint is currently subscribed to a live ShipHub topic. The AWS Budgets’ email subscribers are separate from this SNS alarm topic. For a future deployment, enter the approved address locally, export it for the deployment script, run the stack deployment, and confirm the subscription from that mailbox:

```bash
read -r -p 'Approved operations email: ' ALARM_NOTIFICATION_EMAIL
export ALARM_NOTIFICATION_EMAIL
bash infra/aws/deploy/cloudformation/day41/deploy-stack.sh
unset ALARM_NOTIFICATION_EMAIL
```

The template creates an `email` subscription when `AlarmNotificationEmail` is non-empty. In the AWS email, open **Confirm subscription**. Until the recipient confirms, SNS reports `PendingConfirmation` and will not deliver alarm notifications. Verify the subscription in **SNS → Topics → `shiphub-day44-operations` → Subscriptions** after deployment. On 2026-12-26 the CloudFormation-managed subscription was confirmed; a manually created duplicate remained pending. Both entries were removed when the topic was deleted during final teardown. Do not add the email address to Git or evidence; mask it in screenshots. The CLI can read the known subscription attributes after `sns:GetSubscriptionAttributes` is granted; `sns:ListTopics` remains denied.

### 5. Tear down the environment

Purpose: stop hourly compute and remove the test stack while preserving queue messages, ECR images, the labels bucket, and both AWS Budgets. The user authorized this teardown. Before deleting the database, make and verify a final manual snapshot. Never continue past a failed snapshot or a non-available snapshot.

```bash
aws cloudformation describe-stack-resources --stack-name ShipHub-Day41 --region "$AWS_REGION" --query 'StackResources[].{Logical:LogicalResourceId,Type:ResourceType,Physical:PhysicalResourceId,Status:ResourceStatus}' --output table
aws ecs describe-services --cluster "$ECS_CLUSTER" --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region "$AWS_REGION" --query 'services[].{Name:serviceName,Desired:desiredCount,Running:runningCount}' --output table
aws rds describe-db-instances --db-instance-identifier shiphub-day41-postgres --region "$AWS_REGION" --query 'DBInstances[0].{Status:DBInstanceStatus,DeletionProtection:DeletionProtection,Class:DBInstanceClass}' --output table
```

With the services at zero and queues protected by `DeletionPolicy: Retain`, create the snapshot, wait for it to become available, and only then delete the retained DB instance. The snapshot name must be unique.

```bash
SNAPSHOT_ID="shiphub-day41-snapshot-shiphubdatabase-$(date -u +%Y%m%dT%H%M%S)"
aws rds create-db-snapshot --db-instance-identifier shiphub-day41-postgres --db-snapshot-identifier "$SNAPSHOT_ID" --region "$AWS_REGION"
aws rds wait db-snapshot-available --db-snapshot-identifier "$SNAPSHOT_ID" --region "$AWS_REGION"
aws rds describe-db-snapshots --db-snapshot-identifier "$SNAPSHOT_ID" --region "$AWS_REGION" --query 'DBSnapshots[0].{Status:Status,Encrypted:Encrypted,Size:AllocatedStorage}' --output table
aws rds delete-db-instance --db-instance-identifier shiphub-day41-postgres --skip-final-snapshot --delete-automated-backups --region "$AWS_REGION"
aws rds wait db-instance-deleted --db-instance-identifier shiphub-day41-postgres --region "$AWS_REGION"
aws cloudformation delete-stack --stack-name ShipHub-Day41 --region "$AWS_REGION"
aws cloudformation wait stack-delete-complete --stack-name ShipHub-Day41 --region "$AWS_REGION"
```

Then verify that the RDS instance, ALB, ECS cluster/services, and allocated public IPv4 addresses are absent. Check that both budgets remain, and that retained order queues and ECR repositories remain. If stack deletion fails, inspect stack events and remove only the specifically reported dependency; do not purge queues or delete the retained snapshot. Expected duration: 10–30 minutes plus snapshot creation. Expected alarms: service/target alarms may transition while services stop. Recovery: use the snapshot and retained images/queues under an approved restore plan.

**Day43 teardown completed on 2026-12-25.** The encrypted RDS snapshot became available; the RDS instance, stack, ALB, ECS cluster/services, and stack SNS topic were deleted.

**Later redeployment and Day44 teardown completed on 2026-12-26.** The first later deployment was removed after snapshot `shiphub-day44-final-20261226` became available. A subsequent deployment reused the existing `shiphub.local` namespace and Cloud Map services; CloudFormation reported `IMPORT_COMPLETE`. Its CloudFormation-managed SNS email subscription was confirmed before teardown; one manually created duplicate was pending. Snapshot `shiphub-day41-snapshot-shiphubdatabase-day44-final-20261226` became available, encrypted, and 20 GiB. RDS and the stack were deleted, then the two retained DLQ alarms were removed. Direct checks returned no RDS instance, ALB, ECS cluster, ShipHub alarm, active EC2 instance, VPC endpoint, NAT gateway, or allocated public IPv4 address in `ap-south-1`. The topic and both subscriptions were removed by teardown. The main order queue, DLQ (126 visible messages), ECR repositories, both budgets, labels bucket, and snapshots remain; no messages were purged. See the [Day 43 runbook](../infra/aws/deploy/runbooks/day43/runbook.md), [Day44 teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt), and [`CLEANUP-REVIEW.md`](CLEANUP-REVIEW.md).

**Later CI rollback and cleanup completed on 2026-12-26.** A subsequent GitHub Actions deployment passed the alarm inventory and then rolled back because `172.31.49.0/24` already existed in the VPC. The failed stack did not own the separate `shiphub-day41-postgres` instance. A 20 GiB encrypted recovery snapshot was verified available before deletion protection was disabled and that DB instance was removed. The failed stack and two retained DLQ alarms were also removed. The template now uses `172.31.50.0/24` for `DatabasePrivateSubnetB`; the corrected template was subsequently deployed successfully before the final teardown. The environment remains torn down. See the [latest teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).

**Earlier failed Day44 deployment cleanup completed on 2026-12-26.** CloudFormation failed to create the backend target 5XX and unhealthy-target alarms because the GitHub OIDC deployment role lacked `elasticloadbalancing:DescribeTargetGroupAttributes`. RDS rollback first failed because the database was not yet `available`. After it became available, an encrypted manual snapshot was created and confirmed available. Retrying stack deletion completed, and the subsequent RDS lookup returned `DBInstanceNotFound`. At that point, the stack and database were down; the permission was later added before the successful deployment documented below. See the [latest teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).

**Final Day44 deployment and teardown completed on 2026-12-27.** CloudFormation reached `IMPORT_COMPLETE`. Before teardown, snapshot `shiphub-day41-snapshot-shiphubdatabase-final-20261227` became available, encrypted, and 20 GiB. Four ECS services and one tracking Cloud Map instance initially blocked deletion; services were scaled to zero and deleted, and the registration disappeared. A retry completed stack deletion. Final checks found no stack, RDS instance, ALB, active ECS service/task, EC2 instance, VPC endpoint, NAT gateway, public IPv4 address, ShipHub DLQ alarm, or stack SNS topic. The encrypted snapshot and retained queues, ECR repositories, budgets, labels bucket, and older snapshots remain. See [final Day44 teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).

## Validation and rehearsal record

- CloudFormation deployment completed with all twelve CloudWatch alarms owned by the stack, each with both ALARM and OK actions pointing to `ShipHubAlarmTopic`. The dashboard update returned no validation messages. The initial deployment had no email subscription; the later redeployment supplied `AlarmNotificationEmail` and its stack-managed subscription was confirmed before final teardown. No end-to-end alarm email test is recorded; the topic was deleted with the stack.
- Zero-task detection was exercised on the backend. ECS reached zero at 08:37:08 UTC; the alarm entered ALARM at 08:38:16.744 UTC, then after restoration to 1/1 at 08:39:12 UTC it returned to OK at 08:40:16.742 UTC. Detection took about 69 seconds after ECS reached zero. This is one backend alarm-path test, not a test of all alarms.
- Rollback rehearsal passed: backend task definition 40 → 39 → 40; both revisions passed ALB readiness. Start 08:48:58 UTC, revision 39 stable 08:51:32 UTC, revision 40 restored 08:54:07 UTC.
- Day43 teardown completed on 2026-12-25. The latest Day44 deployment was torn down on 2026-12-26 after an encrypted 20 GiB snapshot was verified. RDS, stack, ALB, ECS cluster, ShipHub alarms, SNS topic, and subscriptions are gone. Order queues, ECR repositories, budgets, and snapshots remain. Current command-level results are in [Day44 teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).
- Day 44 Task 6 self-guided operator simulation (2026-12-27): this was a clearly labeled self-review, not an independent peer review. Using only this runbook, I tabletop-traced the backend zero-task, backend 5XX, order DLQ, and teardown procedures. The first pass exposed the target-group ARN suffix losing its required `targetgroup/` prefix, no documented queue ARN setup for redrive, and terse alarm entries without numbered recovery/fix checks. The metric time variables were already present; this update made their setup fail-fast and explicit, added a freshness instruction, and added a test that definitions precede metric use. The runbook now checks both metric ARN formats, adds the missing redrive permissions, and documents slow, approved full-backlog redrive plus cancellation limits. Because AWS was already torn down, I did not claim these live AWS incident commands were executed in this simulation. Independent peer review was not performed.
- Day44 local validation on 2026-12-26: `npm run docs:validate` passed (12 alarms, 12 mapped sections, five recipes) and `npm run docs:test` passed 7/7. Backend unit/integration passed 16/16 suites and 156/156 tests; E2E passed 1/1; carrier mock tests passed 4/4. Backend lint passed with four existing warnings; frontend lint and production build passed. The seller-password migration passed twice against an isolated local database. Docker Compose readiness returned `ready` with MongoDB, PostgreSQL, and both LocalStack queues connected; carrier `/health` returned healthy. The E2E test’s temporary S3 bucket was deleted. These local results are recorded in [Day44 local validation evidence](../infra/aws/deploy/runbooks/day44/evidence/local-validation.txt). A later AWS deployment reached CloudFormation `IMPORT_COMPLETE` and was torn down; current stack, RDS, ALB, ECS, and retained-snapshot evidence is in [final Day44 teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt). This does not claim a live-application smoke test on that final deployment.
- Historical state before the 2026-12-25 teardown: the order DLQ contained 124 visible messages and its main queue had 2 in-flight messages, so both order queues and all ECR repositories were retained. After the final encrypted RDS snapshot became available, the DB instance and stack were deleted and the two retained imported DLQ alarms were removed as orphaned resources. The stack was later redeployed; these details do not describe the current AWS state. See [`CLEANUP-REVIEW.md`](CLEANUP-REVIEW.md) for historical inventory and remaining storage/request costs.

