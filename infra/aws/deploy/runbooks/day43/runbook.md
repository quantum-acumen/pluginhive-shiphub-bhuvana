
## Day-43 Performance Targets

| Metric | Rates endpoint | Carrier webhook |
|---|---:|---:|
| p95 latency | < 500 ms | < 500 ms |
| p99 latency | < 1000 ms | < 1000 ms |
| Error rate | < 1% | < 1% |

### Expected traffic assumptions

| Profile | Requests/second |
|---|---:|
| Smoke | 1 |
| Load | 5 |
| Stress | 10 |
| Spike | 15 |

These are provisional test assumptions, not measured production traffic.

## Execution status – 24 December 2026

This section records current execution evidence. Historical Day 42 results and
local smoke output are not treated as current AWS load-test evidence.

### Day 42 pre-load verification

| Check | Command or evidence | Result |
|---|---|---|
| AWS identity | `aws sts get-caller-identity --region ap-south-1` | PASS. Account `736252382700`; IAM user `shiphub-sqs-app`. |
| ECS service state | `aws ecs describe-services --cluster shiphub-day41-cluster --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region ap-south-1` | PASS, read-only. All four services ACTIVE, desired/running 1/1, with one PRIMARY deployment. |
| Backend liveness | `curl -i http://shiphub-day41-alb-718167611.ap-south-1.elb.amazonaws.com/health/live` | PASS, HTTP 200 at 2026-12-24 12:11:15 UTC. |
| Backend readiness | `curl -i http://shiphub-day41-alb-718167611.ap-south-1.elb.amazonaws.com/health/ready` | PASS, HTTP 200 at 2026-12-24 12:11:04 UTC. MongoDB, PostgreSQL, carrier tracking queue, and order tracking queue reported connected. |
| Required deployment verifier | `cd shiphub-backend && npm run verify:deploy` | PASS on 2026-12-24 after deploying backend task definition revision 35 with `S3_BUCKET_NAME` and aligning metric freshness checks to CloudWatch's one-minute period timestamps. The complete shipment journey, correlated logs/traces, and all four fresh CloudWatch metrics passed. |
| Current application metrics | `aws cloudwatch list-metrics --namespace ShipHub/ApplicationMetrics --region ap-south-1` | PARTIAL PASS. Fifteen application metrics were listed. Four selected metrics returned 30 one-minute datapoints in the latest 30 minutes: carrier mock requests were 2 per minute, queue depth was 0, and orders-created/tracking-events-processed were 0. This was not a load-test window. |
| Current X-Ray summaries | `aws xray get-trace-summaries --region ap-south-1` for the latest 15 minutes | PARTIAL PASS. 450 trace summaries were returned with 0 marked as errors and 0 faults. The slowest summary was 20.04 seconds. These were not correlated with a controlled load test, so they do not establish a bottleneck. |
| Tracking readiness | `npm run verify:deploy` private ECS probe to `http://tracking-service.shiphub.local:3001/health/ready` | PASS, HTTP 200. `trackingMongo`, `orderProjectionMongo`, and `orderTrackingQueue` were connected. Latest probe task `70f5a5325712406da190449012f7ec71` exited 0 and is STOPPED. |
| Representative authenticated business request | Deployment verifier shipment workflow | PASS. Latest order `ORD-55d159b4-ef81-48e8-8481-9dbf208f1cf5`, shipment `6b2d3894edd556e57af72f76`, and manifest `MAN-92D5F78E-4E1` completed through live delivery projection. |

The stack is `ShipHub-Day41` (`UPDATE_COMPLETE`) and has an internet-facing
ALB. CloudFormation outputs describe PostgreSQL, both SQS queues, and the
labels bucket as production resources. The discovered load-test target is
therefore treated as production. The webhook load run above sent synthetic
traffic to it; stress results have not been captured in this runbook. The
verification journey also wrote synthetic seller, order, shipment, and
manifest records to the production-labelled stack.

The Day 42 backend task definition includes
`S3_BUCKET_NAME=shiphub-prod-labels-<AWS_ACCOUNT_ID>`, matching the
CloudFormation output `ProductionLabelsBucketName`. ECS revision 35 is stable
and the verifier confirms the setting before creating a synthetic seller or
order.

### Load-test and performance status

#### Initial AWS webhook load observation

The first AWS webhook load run used the `load` profile (5 requests/second for
2 minutes) with 20 prepared shipments. k6 completed 600 requests, reported
20.16% failed requests (121 of 600), p95 18.24 ms, and p99 61.03 ms. It did
not meet the error-rate target, so these latency values are an observation,
not a passing baseline. The run output did not include response-status counts,
so it does not prove that every failure was a 429.

The backend route had a fixed limit of 120 requests per 60 seconds, below the
test's 300 requests per minute. The route now reads
`CARRIER_WEBHOOK_RATE_LIMIT` and defaults to 600 per minute, providing 2x
headroom over the 5 requests/second load profile. The Day 42 task-definition
example sets this value explicitly. The change must be deployed before a
post-fix AWS run can be claimed. The k6 script now emits response-status
counts so future failures can be attributed precisely.

The deployment verifier also now saves its generated seller credentials in a
local ignored file with mode 0600 and reuses that seller on subsequent runs.
The first registration attempt can still be blocked by the existing API rate
limit; after that limit clears, retrying uses the same saved account.

| Requirement | Status | Evidence / blocker |
|---|---|---|
| AWS load-generator task and network | PARTIAL | AWS Fargate task `a094360a6b0d4be9895d4214cb675faf` ran the webhook `load` profile in `ap-south-1`. |
| Baseline and post-fix tests | BLOCKED | The webhook run completed 600 requests but failed its error-rate threshold. The limiter configuration change is not yet shown deployed, and no valid post-fix run is recorded. |
| CloudWatch infrastructure measurements | BLOCKED | No complete, verified test window with infrastructure saturation measurements is recorded. |
| Traces and evidence-backed bottleneck | BLOCKED | No correlated test traces. No bottleneck or application fix is claimed without measurements. |
| Stress capacity and cost decision | BLOCKED | Must follow baseline comparison and safe target approval. |
| Temporary resource cleanup | PARTIAL | The Fargate task stopped after the test. The temporary `shiphub-day43-load-runner:1` task definition remains registered. |

No load-test or performance changes have been deployed. The missing label
bucket setting was deployed and the Day 42 verification now passes. Day 43
performance conclusions remain incomplete until the limiter change is
deployed, Day 42 verification passes, and matched baseline/post-fix and stress
measurements are captured.
