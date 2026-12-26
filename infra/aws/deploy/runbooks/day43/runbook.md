
## Trainer review corrections – 26 December 2026

### HTTP 502 investigation

The available load-test evidence confirms that the affected responses were
ALB-generated: the matched 10 req/s task `99f54dd1e255415a9f5db01f971b5911`
has one `HTTPCode_ELB_5XX_Count` and no target 5XX datapoint in its request
window. Its correlated X-Ray trace was recovered, but it does not contain the
ALB-to-target connection outcome. A separate 21 req/s run
(`b81c1b8c745e4556b7359850d353d0c6`) likewise had one ELB 5XX and no target
5XX datapoint. These facts identify the ALB as the 502 responder; they do not
identify why the ALB could not return a successful target response.

The old load balancer's access logs were not retained, and the backend log
stream for the matched 10 req/s event is no longer present. The supplied log
excerpt for earlier 502s ended before their timestamps. The retained trace
does not show a target-side error that establishes a reset, refused
connection, timeout, task shutdown, deregistration race, or network
interruption. The exact connection/reset cause is therefore **unresolved**;
no application or infrastructure defect has been established and no fix is
claimed. To classify a future occurrence, enable and retain ALB access logs
with `elb_status_code`, `target_status_code`, `error_reason`, target address,
and request/trace correlation fields, and collect timestamp-aligned ECS task
state/service events plus backend startup/shutdown logs. Preserve the full
request trace and enough log retention to join the request timestamp to the
target lifecycle. The current IAM identity could not read ALB attributes, so
the current access-log setting was not independently verified in this review.

The test history does not show a verified fix. A later 15 req/s run and the
21 req/s run also returned one ALB-generated 502 each. Other later samples had
none: the current 10 and 20 req/s runs had zero errors, and the 22 and 25
req/s runs had no HTTP errors. This is intermittent behavior in the observed
samples, not proof that the cause was fixed. The 25 req/s run did drop seven
k6 iterations, which is separate from HTTP 502 responses.

### MongoDB Atlas monitoring limitations

The Day 43 captures include application-side MongoDB span durations, including
a 2,602 ms `findOne orders` span in the slow 25 req/s trace. A live readiness
check on 2026-12-26 at 12:12:10 UTC returned `mongo: connected`. This confirms
the deployed application could reach MongoDB at that time. Neither query
latency nor a successful connection measures Atlas host utilization or
connection-limit utilization. The AWS collector queried
ECS, PostgreSQL/RDS, and SQS only; no Atlas monitoring export or Atlas API
measurement was present in the preserved evidence. PostgreSQL connection
counts in the saturation tables are not MongoDB connection measurements.

An Atlas Metrics page screenshot was then reviewed. The page was accessible,
but it did not provide usable Day 43 measurements: `Opcounters` was the only
open chart, `Connections` was listed but not opened, and no CPU or IOPS values
were shown. The displayed range was Dec 25, 11:36 a.m.–12:39 p.m., while the
chart still showed a Dec 26 point. Therefore the screenshot does not establish
that the Day 43 historical range was applied. The page offered a Flex cluster
upgrade. Atlas documents that Free and Flex cluster Metrics views expose only
Connections, Logical Size, Network, and Opcounters; CPU charts are not
included, and Disk IOPS is available only on M10+ clusters. See [Free cluster
limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/),
[Flex limitations](https://www.mongodb.com/docs/atlas/reference/flex-limitations/),
and [available metrics](https://www.mongodb.com/docs/atlas/review-available-metrics/).
The screenshot does not show the cluster tier name, so the tier is not
independently identified here. No cluster upgrade was performed. Connection
utilization could still be measured from the visible `Connections` chart, but
that chart was not opened and no values were captured.

| Metric | Availability | Evidence | Limitation |
|---|---|---|---|
| MongoDB Atlas CPU | Unavailable on the Free/Flex metrics view shown | No CPU chart or datapoints appeared in the screenshot. Atlas documents CPU charts for dedicated tiers, not the Free/Flex Metrics view. | CPU saturation cannot be verified at the tier shown; do not infer either saturation or headroom. |
| MongoDB Atlas IOPS | Unavailable on the tier shown | No IOPS chart or datapoints appeared in the screenshot. Atlas documents Disk IOPS for M10+ clusters. | Disk I/O saturation cannot be verified at the tier shown. |
| MongoDB Atlas connection utilization | Not measured; chart available | The `Connections` option was visible but not opened; no connection counts or pool utilization were captured. App readiness returned `mongo: connected` at 2026-12-26 12:12:10 UTC. | App connectivity is confirmed at that time, but connection saturation and headroom versus the Atlas limit remain unknown until the chart is captured. |

The 25 req/s trace supports a finding that MongoDB order lookup was the
largest observed latency component in that trace. It does not establish Atlas
CPU, IOPS, or connection saturation, nor an Atlas hardware or tier ceiling.
Capacity conclusions below are limited to the measured request path, ECS,
PostgreSQL, and queues; Atlas resource saturation remains unverified.

### AWS environment teardown – teardown and later redeployment

The Day 43 environment teardown **completed on 2026-12-25**, as recorded in
[`docs/CLEANUP-REVIEW.md`](../../../../../docs/CLEANUP-REVIEW.md). That evidence
records an available encrypted final RDS snapshot, deletion of the RDS
instance and `ShipHub-Day41` stack, removal of the ALB and ECS cluster/services,
and post-delete checks showing no ShipHub ECS cluster, RDS instance, load
balancer, active EC2 instance, available NAT Gateway, VPC endpoint, public
IPv4 address, or ShipHub alarm. The order queues/DLQ, ECR repositories, shared
labels bucket, snapshot, and both budgets were intentionally preserved.

A later redeployment is confirmed by read-only AWS inventory in
`ap-south-1` on 2026-12-26 at 12:01:42 UTC. A new `ShipHub-Day41` stack was
created at 09:29 UTC and was `IMPORT_COMPLETE` in that inventory; the ALB was
created at 09:30 UTC and RDS at 09:33 UTC. The four ECS services were active at
desired/running 1/1. The live stack contains the shared cluster, ALB and target group, RDS,
queues/DLQs, network and Cloud Map resources, and the Day44 alarms and
`shiphub-day44-operations` SNS topic. The separate `ShipHub-Day42` dashboard
is present. The AWS state confirms redeployment after teardown; the stack
name remains `ShipHub-Day41`, so AWS resource naming alone does not identify
the deployment as a Day44 workflow run.

Two public IPv4 addresses are attached to ALB-managed network interfaces; no
running NAT Gateway was returned. Both AWS Budgets
(`ShipHub-Day23-AWS-Budget` and `ShipHub-Day41-Budget`), their actual-spend
80% notifications, and email subscriber configurations remain present. The
IAM identity denied `ec2:DescribeInstances` and
`elasticloadbalancing:DescribeLoadBalancerAttributes`, so EC2 instance
absence and the current ALB access-log setting could not be rechecked.
After the teardown, the user granted the two EC2 read permissions; the
follow-up `DescribeInstances` and `DescribeVpcEndpoints` checks both returned
empty lists at 2026-12-26 13:52 UTC.

The Day43 teardown completed on 2026-12-25. After the later deployment, a
post-test teardown was started on 2026-12-26: all four ECS services were
scaled to zero and deleted, and the `ShipHub-Day42` dashboard was deleted.
Verification found no ECS services or running tasks and no dashboard. The
order DLQ still held 126 visible messages at inventory; both order queues
remain protected and were not purged. ECR repositories, snapshots, shared
labels bucket, and both Budgets were preserved.

The post-Day44 teardown **completed on 2026-12-26** after the active IAM user
received `rds:CreateDBSnapshot`. Snapshot `shiphub-day44-final-20261226`
reached `available` and AWS reported it as encrypted and 20 GiB. The PostgreSQL
instance was deleted after snapshot verification; the `ShipHub-Day41` stack
then reached `DELETE_COMPLETE`. The ALB, ECS cluster and stack resources were
removed, and the two retained DLQ alarms were deleted. Final checks found no
ECS clusters, RDS instances, load balancers, dashboards, ShipHub alarms,
running NAT Gateways, allocated public IPv4 addresses, EC2 instances, or VPC
endpoints. The direct EC2 inventory checks returned empty lists at 13:52 UTC.
The main order queue remains empty; its DLQ retains 126 visible messages. Both
queues, all three ECR repositories, both budgets, and the final snapshot
remain. See the dated
[`Day44 teardown evidence`](../day44/evidence/aws-teardown-verification.txt)
and [`docs/CLEANUP-REVIEW.md`](../../../../../docs/CLEANUP-REVIEW.md).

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

## Execution status – 24–25 December 2026

This section records current execution evidence. Historical Day 42 results and
local smoke output are not treated as current AWS load-test evidence.

The current ECS deployment and load-test tasks were queried directly in
`ap-south-1` on 25 December 2026. The backend task definition is revision 39
using image `39e595790621ab441281717a3c826c0af56c52d8`; the load-runner task
definition is revision 2. The live ALB is
`shiphub-day41-alb-317015588.ap-south-1.elb.amazonaws.com`. The earlier
teardown record below is historical and was superseded by redeployment; it
does not establish that the current stack is torn down.

The authenticated capacity sequence now uses one fresh 20-order fixture, one
`rates.js` script, and Fargate in `ap-south-1` against the current ALB
`shiphub-day41-alb-317015588.ap-south-1.elb.amazonaws.com`. At 20 req/s it
passed: 2,400 HTTP 200 responses, no drops, p95 375.54 ms, and p99 724.4 ms.
At 21 req/s, p95 was 486.98 ms but p99 was 1.01 s and one HTTP 502 occurred;
the test failed the configured SLOs. At 22 req/s p95 was 501.08 ms, and at
25 req/s p95/p99 rose to 2.71/3.45 s with seven dropped iterations. The 25
req/s runner used at most 82 of 150 VUs, so the old 50-VU generator cap no
longer explains the failure. The highest tested rate meeting all thresholds
is 20 req/s; the observed SLO boundary is between 20 and 21 req/s for this
fixture and two-minute profile.

The strongest trace evidence at 25 req/s is MongoDB order lookup latency:
the slowest successful trace took 4.699 s overall and its `findOne orders`
span took 2.602 s of own time; another slow trace had a 3.100 s `findOne
orders` span. At the 25 req/s busiest backend-CPU minute, backend CPU averaged
62.00% (max 69.34%) and memory 27.72%/27.78%; PostgreSQL CPU was 5.84%, with
10 connections and 175,689,728 B free. Both active queues were empty. The
MongoDB order-read path was the largest observed latency component in this
trace, but these data do not establish Atlas resource saturation. Atlas
CPU/IOPS/connection metrics were unavailable, so the exact Atlas tier limit
is not proven. The cost decision is to keep the backend at 0.25 vCPU / 1 GiB;
the captured backend CPU and memory do not support doubling its CPU and that
would add about $7.77/month per always-on backend task without addressing the
observed MongoDB lookup delay.

The matched after-change 10 req/s task `99f54dd1e255415a9f5db01f971b5911`
returned one HTTP 502. Its exact window had one `HTTPCode_ELB_5XX_Count` and
no target 5XX datapoint; its log stream is no longer present. This classifies
the response as generated by the ALB, not by the application target, but the
specific ALB connection/reset reason is unavailable because access logs for
that old load balancer were not retained. The new 21 req/s run also had one
ALB 5XX and no target 5XX; do not conflate these two separate events.

The authenticated reruns used the same fresh 20-order fixture and current
Fargate runner image. At 10 req/s, task `5fcd0961527045279da5fde3b1d9d8d7`
completed 1,201 HTTP 200 requests with no drops; p50/p95/p99 were
12.96/139.32/350.55 ms. Its slowest correlated trace
`1-dbda734b-0665280ea9f162e84c0207c7` took 845.24 ms with no X-Ray error or
fault. At 20 req/s, task `f50ecca599784190ad4f76472e5fd64e` completed 2,400
HTTP 200 requests at 19.9997 req/s, p95 375.54 ms, p99 724.4 ms, with no
drops. The 21 req/s run (`b81c1b8c745e4556b7359850d353d0c6`) had 2,520 HTTP
200 and one ALB-generated 502, p95 486.98 ms, p99 1.01 s. At 22 req/s
(`c9d686dcb60d487888eddfadd8a696a7`), p95 was 501.08 ms. At 25 req/s
(`4ec8c7469189467eb4b1ac0b0966ef0a`), p95/p99 were 2.71/3.45 s, with seven
drops and 82/150 maximum VUs. The 20 req/s point is the highest tested rate
meeting all thresholds; the observed SLO boundary is between 20 and 21
req/s for this test profile, not a universal service ceiling.

A new authenticated 10 req/s run completed after redeployment on 25 December
at 05:02 UTC (Fargate task `cbb390da80464d18b5dc4ee806d8889a`, correlation ID
`day43-rates-rates-after-trace`). It completed 1,201 HTTP 200 requests at
10.007 req/s with 0% errors, 0 dropped iterations, p50 12.86 ms, p95 122.07 ms,
and p99 324.08 ms. The busiest backend CPU minute was 10:33 IST. Its matching
X-Ray query returned traces; the slowest summary was 195 ms with no error or
fault (`1-112b39dd-475915b17890e85df17fdf9d`). The backend segment shows
194.88 ms root duration, a 90.38 ms PostgreSQL query, and a 97.00 ms
`shiphub.rate_shopping` span. Its supplied self-time is 88.87 ms. The prior
trace and this later trace are compared below; they are not a controlled pair
because the later run used a fresh fixture. This new run had no 502; it does
not explain the 502 in the earlier matched after-change run.

### Day 42 pre-load verification

| Check | Command or evidence | Result |
|---|---|---|
| AWS identity | `aws sts get-caller-identity --region ap-south-1` | PASS. Account `<AWS_ACCOUNT_ID>`; IAM user `shiphub-sqs-app`. |
| ECS service state | `aws ecs describe-services --cluster shiphub-day41-cluster --services shiphub-backend-api shiphub-tracking-service shiphub-carrier-mock shiphub-carrier-tracking-worker --region ap-south-1` | PASS, read-only. All four services ACTIVE, desired/running 1/1, with one PRIMARY deployment. |
| Backend liveness | `curl -i http://shiphub-day41-alb-718167611.ap-south-1.elb.amazonaws.com/health/live` | PASS, HTTP 200 at 2026-12-24 12:11:15 UTC. |
| Backend readiness | `curl -i http://shiphub-day41-alb-718167611.ap-south-1.elb.amazonaws.com/health/ready` | PASS, HTTP 200 at 2026-12-24 12:11:04 UTC. MongoDB, PostgreSQL, carrier tracking queue, and order tracking queue reported connected. |
| Required deployment verifier | `cd shiphub-backend && npm run verify:deploy` | PASS on 2026-12-24 after deploying backend task definition revision 35 with `S3_BUCKET_NAME` and aligning metric freshness checks to CloudWatch's one-minute period timestamps. The complete shipment journey, correlated logs/traces, and all four fresh CloudWatch metrics passed. |
| Current application metrics | `aws cloudwatch list-metrics --namespace ShipHub/ApplicationMetrics --region ap-south-1` | PARTIAL PASS. Fifteen application metrics were listed. Four selected metrics returned 30 one-minute datapoints in the latest 30 minutes: carrier mock requests were 2 per minute, queue depth was 0, and orders-created/tracking-events-processed were 0. This was not a load-test window. |
| Current X-Ray summaries | `aws xray get-trace-summaries --region ap-south-1` for the latest 15 minutes | PARTIAL PASS. 450 trace summaries were returned with 0 marked as errors and 0 faults. The slowest summary was 20.04 seconds. These were not correlated with a controlled load test, so they do not establish a bottleneck. |
| Tracking readiness | `npm run verify:deploy` private ECS probe to `http://tracking-service.shiphub.local:3001/health/ready` | PASS, HTTP 200. `trackingMongo`, `orderProjectionMongo`, and `orderTrackingQueue` were connected. Latest probe task `70f5a5325712406da190449012f7ec71` exited 0 and is STOPPED. |
| Representative authenticated business request | Deployment verifier shipment workflow | PASS. Latest order `ORD-55d159b4-ef81-48e8-8481-9dbf208f1cf5`, shipment `6b2d3894edd556e57af72f76`, and manifest `MAN-92D5F78E-4E1` completed through live delivery projection. |

At the time of the load tests on 24 December, stack `ShipHub-Day41` was
`UPDATE_COMPLETE` and had an internet-facing ALB. CloudFormation outputs
described PostgreSQL, both SQS queues, and the labels bucket as production
resources. The load tests therefore sent synthetic traffic to the
production-labelled environment, and the verification journey wrote synthetic
seller, order, shipment, and manifest records there. The stack was torn down
after the tests; this is historical state, not the current AWS state.

The Day 42 backend task definition included
`S3_BUCKET_NAME=shiphub-prod-labels-<AWS_ACCOUNT_ID>`, matching the
CloudFormation output `ProductionLabelsBucketName`. ECS revision 35 was stable
during verification, and the verifier confirmed the setting before creating a
synthetic seller or order.

### Deployment check after teardown

After the requested teardown, GitHub Actions run `51660203446` failed in
`Verify AWS identity and ECS cluster` with `ERROR: ECS cluster is not ACTIVE.`
The OIDC role assumption succeeded. The failure occurred before image builds,
task-definition registration, database migration, or ECS service deployment.
The cause is that teardown removed `shiphub-day41-cluster`; the workflow
previously checked for an existing cluster but did not create infrastructure.

The first bootstrap revision read the Cloud Map namespace and backend/carrier
service ARNs before deploying the stack. Push run `51655776151` failed in the
CloudFormation bootstrap step because the GitHub OIDC role was denied
`servicediscovery:ListNamespaces`. OIDC role assumption succeeded; the AWS
identity does not currently have this read permission. The workflow also calls
`servicediscovery:ListServices`, so both list actions must be granted before
the bootstrap can proceed. Teardown removed Cloud Map service resources, so
requiring all of them to exist before the template runs was not a valid
cold-start assumption.

After Cloud Map list access was added to the role, rerun `51655776151` passed
those lookups and failed at `s3api head-bucket` with HTTP 403. For a general
purpose S3 bucket, `HeadBucket` requires `s3:ListBucket` on the bucket. The
current runbook evidence therefore points to a second missing role permission;
the bucket's existence should be rechecked if that permission is added and the
request still returns 403.

The local fix lets the template create the private namespace and any missing
backend/carrier Cloud Map services, while reusing existing resources when the
workflow finds them. The workflow passes empty values for missing resources
and continues to use CloudFormation outputs for ECS networking, service
registries, and the database endpoint. At the time of the failures above, the
OIDC role lacked Cloud Map list access, `s3:ListBucket` for the retained
labels bucket's `HeadBucket` check, and CloudFormation permissions including
`GetTemplateSummary`, `DescribeStacks`, and `ec2:DescribeSubnets`. The user
later reported a successful deployment, but this workspace could not verify
which exact workflow revision and policy set completed it. Treat those
permission errors as the history of the failed attempts, not as a claim that
the latest deployment is still blocked. A redeployed stack may incur hourly
charges; use the Day 43 teardown section after verification.

### Load-test and performance status

#### Failure-first review

| Run | Failure evidence | What the captured output establishes |
|---|---|---|
| Initial webhook load, 5 req/s | 121 of 600 requests were not HTTP 202 (20.16%). | The old k6 output did not retain response status, so 429 is not proven. The deployed route had a 120/minute limit while the test sent 300/minute, a direct mismatch consistent with the failure. A later same-rate run returned 601/601 HTTP 202 after the code/config change. |
| First webhook after-fix attempt | 241 of 601 requests were not HTTP 202 (40.09%). | Active image/task-definition state and status codes were absent; cause remains unconfirmed for that attempt. |
| Rates stress, 10 req/s | One HTTP/GraphQL check failed (1/1,182; 0.08%). | The old k6 output did not preserve the response status or GraphQL error body. It is below the configured error threshold but must be classified before attributing the latency. Status counters were added to the rates k6 script for diagnostic reruns. |
| Rates failure-diagnosis rerun, 10 req/s | The attached terminal tail says `http_req_failed` and `rates_failures` thresholds were crossed. | The capture omitted the summary counts/status counters, so this failure also remains unclassified. The rates script now prints an explicit enable marker and one status/GraphQL-error record for each failed request. |
| Rates token-diagnosis rerun, 10 req/s | 1,201/1,201 requests returned HTTP 500 with GraphQL error `Invalid or expired token`; both failure rates were 100%. | This run is an authentication failure, not a rate-shopping performance measurement. Its 8.41 ms average and 187.77 ms p99 must not be compared as application latency. Refresh the fixture seller token, then rerun the baseline before using it for a before/after comparison. |
| Rates stress with fresh fixture, 10 req/s (task `079888aece434f4d8cebf751669f4cde`) | 1,196 HTTP 200 responses; 0 HTTP/GraphQL failures; 4 dropped iterations. | Valid authenticated stress observation. Throughput 9.9666 req/s, p50 14.42 ms, p95 756.19 ms, p99 1.35 s, max 1.56 s. Both latency thresholds failed. This was an early baseline; the later matched PostgreSQL pool comparison and its limitations are recorded below. |
| Rates repeat, 10 req/s (task `507e93328b134407af126e9e85a6e18a`; task definition 36 image matches repository HEAD) | 1,196 HTTP 200 responses, 1 HTTP 502 with no GraphQL error body; 4 dropped iterations. | This ran the pre-change image: the resolver fix was still an uncommitted local edit. Throughput 9.9739 req/s, p50 14.62 ms, p95 682.13 ms, p99 1.45 s, max 2.35 s, error rate 0.08%. The p95 fell by 74.06 ms while p99 rose by 0.10 s; both thresholds still failed. This is run-to-run variation, not an after-fix result. The correlated X-Ray summaries were not marked as errors/faults, so the 502 source remains unclassified. |
| Rates rerun named `rates-after-fix`, 10 req/s (task `e217a69b1c714121afda20d98929d7e6`; ECS still used image `18aa6a5…`) | 1,198 HTTP 200 responses, 0 HTTP/GraphQL failures; 3 dropped iterations. | This also ran the pre-change image; the resolver fix commit `a84811c…` had been pushed, but task definition 36 still referenced `18aa6a5…`. Throughput 9.9823 req/s, p50 14.59 ms, p95 605.16 ms, p99 1.20 s, max 1.90 s. Both latency thresholds still failed. This is another pre-change repeat, not evidence of the fix. |
| Verified rates after-fix, 10 req/s (task `570f6ab18e7e4473913c2588952dc704`; image `a84811c…`) | 1,179 HTTP 200 responses, 2 HTTP 502 responses with no GraphQL error body; 20 dropped iterations. | Throughput 9.8401 req/s, p50 15.72 ms, p95 1.46 s, p99 2.76 s, max 7.46 s, error rate 0.16%. The test reached the 20-VU ceiling and missed both latency thresholds. Trace detail shows long database and carrier spans; the provided log excerpt was truncated before the 502 timestamps (18:39:43Z and 18:40:09Z), so their source remains unclassified. |
| PostgreSQL pool before-change baseline, 10 req/s (task `56396481a21c47128e12bf0c0a891724`) | 1,193 HTTP 200 responses, 2 HTTP 502 responses with no GraphQL error body; 6 dropped iterations. | Throughput 9.9497 req/s, p50 13.64 ms, p95 802.60 ms, p99 1.40 s, max 3.01 s, error rate 0.16%. k6 used at most 16 of 20 VUs; it did not hit its VU ceiling. This is the matched same-data baseline for the PostgreSQL pool change. Saturation and the slow trace are captured below. |
| Rates repeat named `rates-mongo-after`, 10 req/s (task `066a55e9f997419687ab5db23951c23b`; backend image `a84811c…`) | 1,199 HTTP 200 responses, 1 HTTP 502 with no GraphQL error body; 1 dropped iteration. | Throughput 9.9987 req/s, p50 12.33 ms, p95 686.51 ms, p99 1.19 s, max 2.19 s, error rate 0.08%. Latency thresholds still failed. ECS used the pre-change image `a84811c…`, so this is another pre-change repeat, not evidence for `idleTimeoutMillis`. The ALB `HTTPCode_ELB_5XX_Count` sum was 1 for 19:11–19:13 UTC; `HTTPCode_Target_5XX_Count` returned no datapoints. This points to an ALB-generated 502 rather than a target-reported 5XX, but the specific ALB/target connection failure is not known. |
| Matched PostgreSQL pool after-change, 10 req/s (task `99f54dd1e255415a9f5db01f971b5911`; image `18778e1…`) | 1,197 HTTP 200 responses, 1 HTTP 502 with no GraphQL error body; 2 dropped iterations; max 12 of 20 VUs. | Throughput 9.9832 req/s, p50 11.47 ms, p95 113.28 ms, p99 584.06 ms, max 1.69 s, error rate 0.08%. All k6 thresholds passed. This is the matched after-change run using the same `rates.js`, 10 req/s profile, `/tmp/day43-rates-mongo.json` fixture, and Fargate location. Saturation is captured below. The exact-task X-Ray trace was recovered: correlation ID `day43-rates-rates-pg-pool-after`, trace `1-7a5dc1ff-3387cb34240e78dbff6641d1`. Its one 502 was ALB-generated: the exact window had one ELB 5XX and no target 5XX datapoint; the precise reset/connection reason was not retained. |
| Post-fix capacity spike, 15 req/s for 30 s (task `7a7d5abac4854df595ecfbd1f684c47c`; image `18778e1…`) | 450 HTTP 200 responses, 1 HTTP 502; 0 dropped iterations; max 7 of 15 VUs. | Throughput 15.027 req/s, p50 11.46 ms, p95 433.06 ms, p99 653.23 ms, max 773.74 ms, error rate 0.22%. All configured thresholds passed. The 502 occurred at 19:51:13Z; its source is not classified yet. This earlier 30-second run lacked per-service/dependency saturation and a representative trace; the later 30-second 15 req/s rerun has separate saturation data below and failed latency thresholds. |
| Post-redeployment capacity spike, 15 req/s for 30 s (task `6e34df6d89b84945b89656b923849524`; runner task definition 2, image `39e5957…`) | 448 HTTP 200 responses, 1 HTTP 502, 2 dropped iterations; max 11 active VUs (17 VUs allocated). | Throughput 14.9595 req/s, p50 14.56 ms, p95 691.65 ms, p99 1.22 s, max 1.65 s, error rate 0.22%. Both latency thresholds failed. The 502 was logged at 05:18:45Z. At the busiest minute (10:48 IST), service CPU/memory stayed below 57%/19%; RDS CPU was 4.82%, with 5 connections and about 179 MiB free. The order queue had 40 in-flight messages and its DLQ had 40 visible, oldest 877 s. ALB metrics showed one ELB 5XX and no target 5XX datapoints for that minute, consistent with an ALB-generated 502; the exact ALB reason is unknown. |
| Post-redeployment capacity run, 20 req/s for 2 min (task `045d777c9b2b4202978c5f389f008a84`; runner task definition 2, image `39e5957…`) | 2,400 HTTP 200 responses; 0 errors; 0 dropped iterations; max 16 active VUs (25 allocated). | Throughput 19.9995 req/s, p50 11.63 ms, p95 483.03 ms, p99 921.8 ms, max 1.50 s, error rate 0%. Both latency thresholds passed narrowly. At 10:53 IST backend CPU averaged 63.06% (max 70.79%) and memory 23.73% (max 26.32%); tracking CPU 6.44%/10.67%, memory 13.53%/13.62%; carrier mock CPU 41.40%/43.71%, memory 14.16%/14.21%; worker CPU 3.35%/7.74%, memory 12.5%. RDS CPU was 5.16%, freeable memory 181,731,328 B, and 9 connections; read latency was 0 and write latency 0.294 ms. Both work queues were empty at 10:53. The order DLQ increased from 40 to 80 visible messages during the test; oldest age reached 1,191 s. This is a backlog signal, not proof of a rates bottleneck. The valid run demonstrates 20 req/s for two minutes under thresholds, not the capacity ceiling. |
| Post-redeployment capacity run, 25 req/s for 2 min (task `2757517206f844559751f17413c8a2dd`; runner task definition 2, image `39e5957…`) | 2,966 HTTP 200 responses; 0 errors; 35 dropped iterations; k6 reached 50/50 VUs and logged `Insufficient VUs`. | Achieved 24.7135 req/s, p50 13.74 ms, p95 1.54 s, p99 2.62 s, max 3.98 s, error rate 0%. Both latency thresholds failed. At 11:05 IST, backend CPU averaged 72.11% (max 80.67%) and memory 25.90% (max 27.64%); tracking CPU 6.11%/10.82%, memory 13.18%; carrier mock CPU 46.78%/47.59%, memory 15.12%/15.23%; worker CPU 3.41%/7.89%, memory 12.5%. RDS CPU was 5.67%, freeable memory 191,655,936 B, and 10 connections; read/write latency were 0 s in that minute. Both work queues were empty. Order DLQ held 80 visible messages, oldest age 1,883 s; carrier DLQ had no datapoints. Backend CPU is the strongest service-side candidate, but k6 also hit its 50-VU cap, so this run cannot isolate the system's capacity ceiling. |
| Capacity probe, 20 req/s for 30 s (task `78547edad7ec43a7b96179fa9bba7c2d`; image `18778e1…`) | 601 HTTP 500 responses; every response reported GraphQL error `Invalid or expired token`; 0 dropped iterations. | Invalid test run: authentication failed before rate-shopping work. The p95 of 3.85 ms and p99 of 57.42 ms are auth-error response times and cannot be used as capacity results. Refreshing requires the fixture seller password, which was not available in the fixture or local saved credential file. No 20 req/s capacity conclusion is made. |
| Authenticated current 10 req/s, fresh fixture (task `5fcd0961527045279da5fde3b1d9d8d7`) | 1,201 HTTP 200; 0 failures; 0 drops; max 7/10 VUs. | Throughput 10.0070 req/s; p50/p95/p99 12.96/139.32/350.55 ms; max 938.11 ms. The correlated slow trace `1-dbda734b-0665280ea9f162e84c0207c7` is included in the trace comparison. |
| Authenticated current 20 req/s capacity (task `f50ecca599784190ad4f76472e5fd64e`) | 2,400 HTTP 200; 0 failures; 0 drops; max 15/150 VUs. | Throughput 19.9997 req/s; p50/p95/p99 11.23/375.54/724.4 ms; max 1.12 s. All configured thresholds passed. This replaces the invalid-token capacity probe above. |
| Authenticated current 21 req/s (task `b81c1b8c745e4556b7359850d353d0c6`) | 2,520 HTTP 200, 1 HTTP 502, 0 drops; max 19/75 VUs. | Throughput 21.0061 req/s; p95/p99 486.98/1,010 ms; error rate 0.03%. The 502 is ALB-generated: one ELB 5XX and no target 5XX datapoint. p50 was not retained. p99 and error-rate thresholds failed. |
| Authenticated current 22 req/s (task `c9d686dcb60d487888eddfadd8a696a7`) | 2,641 HTTP 200; 0 errors; 0 drops; max 21/75 VUs. | Throughput 22.0062 req/s; p95/p99 501.08/770.98 ms; p95 threshold failed. |
| Authenticated current 25 req/s (task `4ec8c7469189467eb4b1ac0b0966ef0a`) | 2,994 HTTP 200; 0 HTTP errors; 7 dropped iterations; max 82/150 VUs. | Throughput 24.9475 req/s; p50/p95/p99 14.38/2,710/3,450 ms; max 6.64 s. Latency thresholds failed. The prior 50-VU generator cap was not reached; this run does not show generator saturation. |
| Existing order-to-tracking DLQ | 137 visible messages; oldest age was about 7,461 seconds at the rates-stress busiest minute. | The count stayed at 137 across load/stress windows while age increased, and the main work queues were empty. This is a pre-existing failed-message backlog, not evidence that the load run created it. Inspect tracking-service worker failures around the messages' original processing time before declaring the performance bottleneck. |

The initial webhook failures should not be called confirmed 429s. The limit
was a plausible cause and the later run passed, but the first runs lacked
response-status evidence. If reproducing a failing run, inspect the per-status
k6 counters before interpreting latency.

#### Saturation at each captured busiest minute

The collector output currently available covers eighteen task windows. Values
below are CloudWatch Average/Maximum for the minute with the highest backend
CPU in each window. PostgreSQL is the RDS instance; Atlas metrics were not
available in these AWS queries.

| Run / busiest minute (IST) | Backend CPU / memory | Tracking CPU / memory | Carrier mock CPU / memory | Tracking worker CPU / memory |
|---|---|---|---|---|
| Webhook load `16dc…`, 22:34 | 14.89/39.19%; 18.68/19.73% | 3.10/5.62%; 15.79/15.82% | 5.30/12.09%; 13.44/13.67% | 21.79/26.20%; 19.04/19.58% |
| Rates stress `250d…`, 22:39 | 72.61/81.72%; 17.99/19.38% | 5.94/10.39%; 14.76/14.79% | 32.41/45.48%; 12.91/13.62% | 25.92/97.08%; 10.97/18.36% |
| Webhook stress `b2be…`, 22:42 | 42.56/63.18%; 17.89/18.70% | 5.58/10.39%; 14.78/14.84% | 5.07/10.17%; 11.44/11.47% | 56.67/58.46%; 17.37/18.95% |
| Rates stress fresh fixture `079888…`, 23:25 | 79.81/89.69%; 19.48/20.21% | 5.53/10.69%; 16.05/16.21% | 20.63/27.65%; 13.23/13.62% | 4.22/8.60%; 15.69/15.72% |
| Rates repeat task `507e…`, 23:39 | 65.57/83.37%; 20.02/20.36% | 5.18/9.94%; 15.53/15.53% | 21.30/32.75%; 13.36/13.96% | 4.17/8.39%; 15.63/15.63% |
| Rates after-fix task `570f…`, 00:10 | 66.77/74.41%; 20.46/21.09% | 3.96/8.73%; 15.12/15.14% | 15.75/16.15%; 14.03/15.14% | 3.52/6.17%; 14.45/14.45% |
| Rates repeat task `066a…`, 00:42 (pre-change image) | 57.62/73.65%; 21.01/21.14% | 3.67/8.22%; 15.63/15.63% | 12.02/13.28%; 15.12/15.48% | 3.01/5.47%; 15.04/15.04% |
| Matched after-change task `99f54…`, 01:06 | 45.86/62.01%; 18.98/20.36% | 3.49/6.12%; 15.23/15.23% | 28.09/34.32%; 12.83/13.82% | 3.20/5.61%; 14.49/14.55% |
| Rates after redeployment task `cbb390…`, 10:33 | 41.38/48.03%; 20.28/20.65% | 6.13/10.73%; 13.54/13.57% | 28.10/30.70%; 13.43/13.92% | 3.35/7.82%; 12.50/12.50% |
| Post-redeployment 15 req/s task `6e34…`, 10:48 | 30.24/56.61%; 18.23/18.90% | 7.34/11.07%; 13.35/13.38% | 19.48/34.69%; 11.75/12.21% | 3.54/8.28%; 12.50/12.50% |
| Post-redeployment 20 req/s task `045d…`, 10:53 | 63.06/70.79%; 23.73/26.32% | 6.44/10.67%; 13.53/13.62% | 41.40/43.71%; 14.16/14.21% | 3.35/7.74%; 12.50/12.50% |
| Post-redeployment 25 req/s task `2757…`, 11:05 | 72.11/80.67%; 25.90/27.64% | 6.11/10.82%; 13.18/13.18% | 46.78/47.59%; 15.12/15.23% | 3.41/7.89%; 12.50/12.50% |
| Current 10 req/s task `5fcd…`, 11:25 | 37.91/40.84%; 20.61/20.65% | 8.44/10.92%; 13.66/13.67% | 26.25/31.28%; 13.90/14.01% | 3.51/8.19%; 12.50/12.50% |
| Current 20 req/s task `f50e…`, 11:31 | 65.80/81.21%; 21.76/23.73% | 6.09/10.68%; 13.18/13.38% | 38.67/40.19%; 13.92/14.45% | 3.49/7.82%; 12.50/12.50% |
| Current 21 req/s task `b81c…`, 11:43 | 56.10/88.78%; 20.30/22.85% | 6.04/10.31%; 13.09/13.09% | 30.11/44.65%; 14.44/14.50% | 3.36/7.80%; 12.50/12.50% |
| Current 22 req/s task `c9d6…`, 11:40 | 68.90/79.91%; 21.91/24.80% | 6.02/10.84%; 13.09/13.09% | 42.40/48.13%; 14.39/14.55% | 3.40/7.87%; 12.50/12.50% |
| Current 25 req/s task `4ec8…`, 11:35 | 62.00/69.34%; 27.72/27.78% | 6.35/10.76%; 13.09/13.09% | 47.12/52.89%; 14.44/14.50% | 3.34/7.64%; 12.50/12.50% |
| PostgreSQL pool before-change `563964…`, 00:32 | 62.12/64.60%; 20.70/20.85% | 3.77/8.48%; 16.31/16.31% | 11.81/15.74%; 15.48/15.53% | 3.04/5.55%; 15.14/15.14% |

| Run / busiest minute (IST) | PostgreSQL CPU | PostgreSQL free memory | DB connections | Carrier queue depth / age | Order queue depth / age | Order DLQ depth / oldest age |
|---|---:|---:|---:|---:|---:|---:|
| Webhook load, 22:34 | 4.27% | 215,719,936 B | 0 | 0 / 0 s | 0 / 0 s | 137 / 7,195 s |
| Rates stress, 22:39 | 5.35% | 206,938,112 B | 5 | 0 / 0 s | 0 / 0 s | 137 / 7,461 s |
| Webhook stress, 22:42 | 3.58% | 212,946,944 B | 0 | 0 / 0 s | 0 / 0 s | 137 / 7,698 s |
| Rates stress fresh fixture, 23:25 | 4.60% | 189,575,168 B | 8 | 0 / 0 s | 0 / 0 s | 169 / 10,251 s |
| Rates repeat task, 23:39 | 5.14% | 201,756,672 B | 3 | 0 / 0 s | 0 / 0 s | 177 / 11,111 s |
| Rates after-fix task, 00:10 | 4.86% | 208,134,144 B | 1 | 0 / 0 s | 0 / 0 s | 177 / 12,948 s |
| Rates repeat task `066a…`, 00:42 | 4.93% | 189,870,080 B | 7 | 0 / 0 s | 0 / 0 s | 257 / 14,869 s |
| Matched after-change task `99f54…`, 01:06 | 4.88% | 199,122,944 B | 10 | 0 / 0 s | 0 / 0 s | 257 / 16,301 s |
| Rates after redeployment task `cbb390…`, 10:33 | 4.98% | 192,688,128 B | 3 | 0 / 0 s | 0 visible, 0 in-flight / 0 s | No DLQ datapoints |
| Post-redeployment 15 req/s task `6e34…`, 10:48 | 4.82% | 187,559,936 B | 5 | 0 visible/0 in-flight; age 0 s | 0 visible/40 in-flight; age 45 s | 40 visible; oldest age 877 s |
| Post-redeployment 20 req/s task `045d…`, 10:53 | 5.16% | 181,731,328 B | 9 | 0 visible, 0 in-flight / 0 s | 0 visible, 0 in-flight / 0 s | 80 visible / 1,191 s |
| Post-redeployment 25 req/s task `2757…`, 11:05 | 5.67% | 191,655,936 B | 10 | 0 visible, 0 in-flight / 0 s | 0 visible, 0 in-flight / 0 s | 80 visible / 1,883 s |
| Current 10 req/s task `5fcd…`, 11:25 | 5.20% | 181,075,968 B | 6 | 0 / 0 / 0 s | 0 / 0 / 0 s | 80 / 3,101 s |
| Current 20 req/s task `f50e…`, 11:31 | 5.70% | 180,604,928 B | 10 | 0 / 0 / 0 s | 0 / 0 / 0 s | 120 / 3,483 s |
| Current 21 req/s task `b81c…`, 11:43 | 4.76% | 176,439,296 B | 10 | 0 / 0 / 0 s | 0 / 0 / 0 s | 120 / 4,187 s |
| Current 22 req/s task `c9d6…`, 11:40 | 4.94% | 178,348,032 B | 10 | 0 / 0 / 0 s | 0 / 0 / 0 s | 120 / 4,033 s |
| Current 25 req/s task `4ec8…`, 11:35 | 5.84% | 175,689,728 B | 10 | 0 / 0 / 0 s | 0 / 0 / 0 s | 120 / 3,720 s |
| PostgreSQL pool before-change `563964…`, 00:32 | 4.39% | 203,804,672 B | 2 | 0 / 0 s | 0 visible, 40 in-flight / 174 s | 217 / 14,230 s |

The first two baseline task IDs were no longer returned by `ecs describe-tasks`.
The collector now falls back to the Fargate runner CloudWatch log-stream
timestamps for old tasks. Rerun it for those IDs to fill their saturation
rows; also use the MongoDB Atlas metrics page for the same busiest minute.

For the PostgreSQL pool before-change run, the collector used the recorded task
window (00:30:54–00:33:21 IST). Backend CPU average was highest at 00:32
(62.12%, maximum 64.60%); there was a separate 00:31 one-minute maximum spike
to 92.94% while that minute average was 55.85%. Backend memory stayed below
20.85%. PostgreSQL CPU was 4.39% at the selected minute, with 203,804,672 B
free and 2 connections. The carrier queue had no visible or in-flight messages
and age 0. The order queue had 0 visible, 40 in-flight messages, and oldest
age 174 s. Its DLQ had 217 visible messages, oldest age 14,230 s; this is an
existing backlog to treat separately from rates requests. The slowest X-Ray
summary was 2.811 s (`1-140786d5-608ca1bfc8492d79c1ebd0d2`), with no error/fault
flag. Its PostgreSQL pool/connect path took about 2,202 ms inclusive; the
traced TCP connect was 308.5 ms and DNS lookup 199.1 ms. The PostgreSQL query
took about 402 ms, while MongoDB `find orders` took 90.8 ms and `findOne
orders` took 91.8 ms. The two carrier POSTs were about 102 ms each. PostgreSQL
CPU was only 4.39% in the busiest minute and CloudWatch reported 2 database
connections; backend CPU averaged 62.12%, with a separate 92.94% maximum
sample in the preceding minute. This is evidence of a slow PostgreSQL
connection-creation path, not evidence that MongoDB or database CPU was
saturated. MongoDB Atlas metrics were not collected, so this trace cannot
establish Atlas resource saturation.

The fresh-fixture rates stress window had backend CPU averaging 79.81% and
peaking at 89.69%, while backend memory peaked at 20.21%, PostgreSQL CPU was
4.60%, and the two active queues were empty. This makes backend CPU a candidate
constraint, not a confirmed bottleneck until a correlated slow trace's span
self-time is inspected. The order-to-tracking DLQ rose from 137 to 169 visible
messages during the 23:25 minute and reached 177 by 23:27; investigate those
failures separately before attributing the rates latency. The initial
unfiltered X-Ray summary query returned 20.004-second traces and did not
identify the rates request path. A follow-up query filtered on the indexed
correlation ID `day43-rates-rates-baseline-fresh` and returned successful
traces from 1.198 to 1.512 seconds. In the slowest trace
(`1-dbbbffdd-68a80845607231a6e37311d7`), `find orders` took about 301 ms,
the inferred PostgreSQL `pg.connect` span took about 691 ms, a separate
`dns.lookup` span took about 101 ms, and the following seller query took about
2.6 ms.
The `shiphub.rate_shopping` span took about 99.6 ms inclusive, with two
overlapping carrier POST spans of about 8.5 ms each; its self-time is about
91 ms after subtracting their shared interval. The cache-unavailable event was
under 0.1 ms. This points to seller/order lookup and connection setup before
carrier shopping, rather than carrier response time.

Hypothesis: `shippingRates` redundantly loads the seller from PostgreSQL even
though GraphQL authentication already loaded the same active seller into
context. Under stress that extra read can trigger a slow pool connection and
add backend CPU/database pool work. The code change passes the authenticated
seller into `loadRatesForOrder`, validates that its ID matches the order, and
skips the redundant query. The same `rates.js` script, 10 req/s profile,
`/tmp/day43-rates.json` fixture, and Fargate path were rerun on image
`a84811c…`. That run had worse p95/p99
latency, two HTTP 502 responses, and 20 dropped iterations while reaching the
20-VU ceiling. At the busiest minute backend CPU averaged 66.77% (74.41%
maximum), backend memory peaked at 21.09%, PostgreSQL CPU was 4.86%, and active
queues were empty. No measured application dependency reached a clear resource
limit; the k6 VU ceiling and 20 dropped iterations mean this run did not sustain
the full arrival profile. The slowest correlated X-Ray trace (6.697 s) had no
error/fault flag. Its spans show a 2.103 s PostgreSQL connection, a 3.610 s
MongoDB `findOne orders`, a 303 ms PostgreSQL query, and a 407 ms carrier POST.
Within the Mongo span, visible sequential SASL start/continue and `find orders`
spans took about 285 ms, 306 ms, and 199 ms; roughly 2.82 s remains outside
those spans. PostgreSQL CPU was 4.86%; MongoDB Atlas resource metrics were not
captured. The first seller lookup change is not accepted as a performance fix.

The earlier MongoDB hypothesis (`maxConnecting: 10`) is rejected before
deployment: this trace's MongoDB order lookup is about 91 ms, versus about
2,202 ms in PostgreSQL pool/connect. That un-deployed setting was removed.

Current hypothesis: the backend's PostgreSQL pool closes an idle connection
after the node-postgres default 10 seconds. A later rates request then pays the
slow connection-creation path shown in this trace. The one code change sets
`idleTimeoutMillis` to 300,000 ms so the startup-warmed connection remains
available across short idle periods. This targets connection recreation; it
does not claim that PostgreSQL CPU or connection capacity is saturated. In the
matched after run, backend CPU averaged 45.86% (maximum 62.01%) and memory
peaked at 20.36%; PostgreSQL CPU was 4.88%, with 10 connections and
199,122,944 B free. Tracking CPU peaked at 6.12%, carrier mock at 34.32%, and
worker at 5.61%; active queues were empty. The order DLQ remained at 257 visible
messages (oldest age 16,301 s), separate from this rates workload. These data
show no CPU, memory, or active queue saturation at 10 req/s, but the 10 DB
connections should be compared with the configured database limit at higher
rates. The
matched pre-change run is task `56396481a21c47128e12bf0c0a891724`, using
`rates.js`, 10 req/s, fixture `/tmp/day43-rates-mongo.json`, and the Fargate
runner in `ap-south-1`. The matched rerun used image `18778e1…` and the same script, rate, fixture,
and Fargate location. It improved p95 from 802.60 ms to 113.28 ms and p99
from 1.40 s to 584.06 ms; all k6 thresholds passed. It still returned one
HTTP 502 and dropped 2 iterations. No matching backend application log was returned. The exact 99f task window had one ALB `HTTPCode_ELB_5XX_Count` and no target 5XX datapoint, so the 502 was generated by the ALB. The specific connection/reset reason remains unavailable because its runner log stream and ALB access logs were not retained. The exact matched after-change trace was recovered from X-Ray using
correlation ID `day43-rates-rates-pg-pool-after`: trace
`1-7a5dc1ff-3387cb34240e78dbff6641d1`, duration 1,303.70 ms, HTTP 200, no
error/fault. This is from task `99f54dd1e255415a9f5db01f971b5911`, the same
10 req/s script, fixture, and Fargate location as the pre-change baseline.
The separate one-request 502 has no corresponding target trace because it was
ALB-generated.

| Trace | Root duration | PostgreSQL connection/query spans | Other relevant spans |
|---|---:|---|---|
| Before, `1-140786d5-608ca1bfc8492d79c1ebd0d2` | 2,810.96 ms (`shiphub-order-service`; own 0.93 ms) | `pg-pool.connect` 2,202.36 ms own; `pg.connect` 2,202.11 ms inclusive / 1,893.60 ms own; query 402.16 ms own | `shiphub.rate_shopping` 103.02 ms inclusive / 1.00 ms own; Mongo `find orders` 90.79 ms and `findOne orders` 91.78 ms; carrier POSTs about 102 ms each |
| Matched after, `1-7a5dc1ff-3387cb34240e78dbff6641d1` | 1,303.70 ms (`shiphub-order-service`; own 0.83 ms) | `pg-pool.connect` 807.23 ms inclusive / 0.18 ms own; `pg.connect` 807.06 ms inclusive / 405.20 ms own; PostgreSQL query 188.09 ms own; `tcp.connect` 401.85 ms and `dns.lookup` 94.73 ms own | Mongo `findOne orders` 12.98 ms and `find orders` 11.82 ms own; `shiphub.rate_shopping` 203.19 ms inclusive / 0.42 ms own; two carrier POST spans about 202 ms each |
| Current 25 req/s slow trace, `1-7007317a-01d0ce67c099b762492d6510` | 4,698.87 ms (`shiphub-order-service`; own 0.27 ms) | PostgreSQL connect/pool about 804 ms own; queries about 301 ms and 195 ms own | Mongo `findOne orders` 2,602.14 ms own (another slow trace 3,099.94 ms); `find orders` 96/403 ms; carrier POST about 300 ms; `tls.connect` 796.11 ms own |

The matched trace shows the PostgreSQL pool/connect path fell from 2,202 ms
inclusive before the change to 807 ms after it; the full root fell from 2,811
ms to 1,304 ms. Mongo order lookup was about 92 ms before and 12–13 ms in this
after trace; the two carrier POSTs took about 202 ms each after the change.
The measured p95/p99 also improved from 802.60/1,400 ms to 113.28/584.06 ms.
The run still had one separate ALB-generated 502 and two dropped iterations.
Own time is calculated by subtracting the union of child-span intervals from
each parent interval, avoiding double-counting overlapping children. The
current 25 req/s trace shows a different stressed path: Mongo order lookup
owns 2.60 seconds. The fresh-fixture 10 req/s trace is additional evidence,
not needed as a substitute for the recovered matched trace.

#### Per-test latency and throughput

| Test | Throughput | p50 | p95 | p99 | Error rate | Dropped iterations |
|---|---:|---:|---:|---:|---:|---:|
| Rates baseline, load | 5.0077 req/s | 12.58 ms | 78.27 ms | 271.55 ms | 0% | 0 |
| Webhook initial baseline, load | 5.0000 req/s | 7.94 ms | 18.24 ms | 61.03 ms | 20.16% | 0 |
| Webhook after change, load | 5.0079 req/s | 10.03 ms | 36.63 ms | 132.51 ms | 0% | 0 |
| Rates stress | 9.7210 req/s | 16.30 ms | 1.67 s | 2.78 s | 0.08% | 19 |
| Rates stress, fresh fixture | 9.9666 req/s | 14.42 ms | 756.19 ms | 1.35 s | 0% | 4 |
| Rates repeat on pre-change image | 9.9739 req/s | 14.62 ms | 682.13 ms | 1.45 s | 0.08% | 4 |
| Rates rerun on pre-change image | 9.9823 req/s | 14.59 ms | 605.16 ms | 1.20 s | 0% | 3 |
| Rates after-fix, image `a84811c…` | 9.8401 req/s | 15.72 ms | 1.46 s | 2.76 s | 0.16% | 20 |
| PostgreSQL pool before-change baseline | 9.9497 req/s | 13.64 ms | 802.60 ms | 1.40 s | 0.16% | 6 |
| Rates repeat on pre-change image `a84811c…` | 9.9987 req/s | 12.33 ms | 686.51 ms | 1.19 s | 0.08% | 1 |
| Matched PostgreSQL pool after-change, image `18778e1…` | 9.9832 req/s | 11.47 ms | 113.28 ms | 584.06 ms | 0.08% | 2 |
| Rates after redeployment, task `cbb390da80464d18b5dc4ee806d8889a` | 10.007 req/s | 12.86 ms | 122.07 ms | 324.08 ms | 0% | 0 |
| Rates after redeployment, task `6e34df6d89b84945b89656b923849524` | 14.9595 req/s | 14.56 ms | 691.65 ms | 1.22 s | 0.22% | 2 |
| Rates capacity, task `045d777c9b2b4202978c5f389f008a84` | 19.9995 req/s | 11.63 ms | 483.03 ms | 921.8 ms | 0% | 0 |
| Rates capacity, task `2757517206f844559751f17413c8a2dd` | 24.7135 req/s | 13.74 ms | 1.54 s | 2.62 s | 0% | 35 |
| Authenticated current 10 req/s, task `5fcd0961527045279da5fde3b1d9d8d7` | 10.0070 req/s | 12.96 ms | 139.32 ms | 350.55 ms | 0% | 0 |
| Authenticated current 20 req/s, task `f50ecca599784190ad4f76472e5fd64e` | 19.9997 req/s | 11.23 ms | 375.54 ms | 724.4 ms | 0% | 0 |
| Authenticated current 21 req/s, task `b81c1b8c745e4556b7359850d353d0c6` | 21.0061 req/s | Not retained | 486.98 ms | 1.01 s | 0.03% | 0 |
| Authenticated current 22 req/s, task `c9d686dcb60d487888eddfadd8a696a7` | 22.0062 req/s | Not retained | 501.08 ms | 770.98 ms | 0% | 0 |
| Authenticated current 25 req/s, task `4ec8c7469189467eb4b1ac0b0966ef0a` | 24.9475 req/s | 14.38 ms | 2.71 s | 3.45 s | 0% | 7 |
| Post-fix capacity spike, image `18778e1…` | 15.027 req/s | 11.46 ms | 433.06 ms | 653.23 ms | 0.22% | 0 |
| Webhook stress | 10.0074 req/s | 9.31 ms | 68.91 ms | 461.99 ms | 0% | 0 |

The failed webhook baseline is shown as failed evidence, not a passing
baseline. The later same-profile result is the passing post-change measurement.

The first AWS webhook load run used the `load` profile (5 requests/second for
2 minutes) with 20 prepared shipments. k6 completed 600 requests, reported
20.16% failed requests (121 of 600), p95 18.24 ms, and p99 61.03 ms. It did
not meet the error-rate target, so these latency values are an observation,
not a passing baseline. The run output did not include response-status counts,
so it does not prove that every failure was a 429.

A first task named `after-fix` (Fargate task
`c2f106cae56b4eacabc0318fb3d85983`) completed 601 requests at 5.008
requests/second, with p95 13.46 ms and p99 84.25 ms. It still failed the
error target: 241 requests (40.09%) did not return HTTP 202. The active ECS
image and task-definition value were not included with this run, so it cannot
be counted as a confirmed post-fix measurement. The prior status counter only
printed its aggregate; the k6 script now has explicit counters for HTTP 202,
400, 401, 429, 500, and 503 responses.

The subsequent `diagnose-load` Fargate run
(`16dc8823433f4025b7033e788ffa36f7`) completed the same 5 requests/second,
2-minute webhook profile using `/tmp/day43-webhook.json`. All 601 requests
returned HTTP 202 (0% errors); p95 was 36.63 ms and p99 was 132.51 ms. This
meets the webhook load latency and error targets. The earlier failed run and
the successful run are both retained as evidence; the intervening deployment
state was not captured in the console excerpt.

A diagnostic smoke run (Fargate task
`1f5475c632da432f848e7b0e02fca6cf`) completed 31 webhook requests at about
1 request/second with 0% failures. All 31 returned HTTP 202; p95 was 10.8 ms
and p99 was 12.08 ms. This confirms the fixture, webhook secret, and request
payload work at smoke rate. The later 5 requests/second run passed as recorded
above.

The rates `stress` run (Fargate task
`250dafeb37b847e492fbe81c40e39c5b`) requested 10 iterations/second for 2
minutes. It completed 1,182 HTTP requests (9.72 requests/second), had one
failed request (0.08%), and dropped 19 iterations after reaching the 20-VU
maximum. Latency missed both targets: p95 1.67 seconds and p99 2.78 seconds;
maximum was 6.48 seconds. This establishes that the rates workload did not
meet the 10 requests/second stress profile with the current 20-VU generator
ceiling. The ECS task window was 2026-12-24 17:08:54–17:11:22 UTC
(22:38:54–22:41:22 Asia/Kolkata). CloudWatch service metrics for the same
window showed:

| Local minute | CPU average | CPU maximum | Memory average | Memory maximum |
|---|---:|---:|---:|---:|
| 22:38 | 7.30% | 15.29% | 14.83% | 15.19% |
| 22:39 | 72.61% | 81.72% | 17.99% | 19.38% |
| 22:40 | 67.25% | 81.88% | 21.09% | 21.24% |
| 22:41 | 21.82% | 42.59% | 18.65% | 21.34% |

CPU climbed to about 73% average and 82% maximum during the stress window,
while memory stayed near 21% maximum. CPU is a candidate constraint; memory
was not close to its limit. Do not claim CPU as the confirmed bottleneck yet:
the one failed rates request needs a status/body diagnosis, and per-minute
metrics for the other services, database, and queues are still missing.
Because k6 also reached its 20-VU ceiling and dropped 19 iterations, the
result is a capacity warning rather than a precise server-only saturation
threshold. This paragraph describes the initial 10 req/s run before the later
authenticated 20/25 req/s capacity runs; it is not the current ceiling
assessment. The current test limits and cost decision are recorded below.

The webhook `stress` profile on Fargate task
`b2be355d27784104abd7990f3da6b404` completed 1,201 requests at 10.007
requests per second with 0% errors. p95 was 68.91 ms, p99 was 461.99 ms, and
maximum was 752.6 ms, meeting all webhook latency and error thresholds. Its
captured service, RDS, and SQS measurements are included in the saturation
tables. MongoDB Atlas metrics remain unavailable.

The backend route had a fixed limit of 120 requests per 60 seconds, below the
test's 300 requests per minute. The route now reads
`CARRIER_WEBHOOK_RATE_LIMIT` and defaults to 600 per minute, providing 2x
headroom over the 5 requests/second load profile. The Day 42 task-definition
example sets this value explicitly. The successful AWS load result is
recorded, but the active image and setting should be captured before
attributing the improvement specifically to this change. The k6 script now
prints distinct counters for common response statuses.

#### Per-minute saturation collection

`capture-saturation.sh` gets a stopped Fargate task's start/stop times, then
queries 60-second CloudWatch datapoints for CPU and memory on all four ECS
services, RDS CPU/free memory/connections/read-write latency, and visible and
in-flight depth plus oldest-message age for both work queues and both DLQs.
Run it for the baseline and comparison tasks:

```bash
for task_id in \
  f3306bf445334a4f81797e870f1eb209 \
  a094360a6b0d4be9895d4214cb675faf \
  16dc8823433f4025b7033e788ffa36f7 \
  250dafeb37b847e492fbe81c40e39c5b \
  b2be355d27784104abd7990f3da6b404 \
  99f54dd1e255415a9f5db01f971b5911 \
  cbb390da80464d18b5dc4ee806d8889a \
  6e34df6d89b84945b89656b923849524 \
  045d777c9b2b4202978c5f389f008a84 \
  2757517206f844559751f17413c8a2dd; do
  bash infra/aws/deploy/load/day43/capture-saturation.sh "$task_id"
done
```

Each output includes every minute in the task window. At the busiest minute,
compare that timestamp across all service, RDS, and queue datapoints. The
initial 10 req/s stress capture above lacked other service and dependency
datapoints; later 10, 15, 20, and 25 req/s captures are listed in the
saturation tables. RDS is PostgreSQL; MongoDB is Atlas and is not included in
this AWS CloudWatch collector. Atlas metrics for each test's busiest minute
remain outstanding, so database coverage is partial.

The deployment verifier also now saves its generated seller credentials in a
local ignored file with mode 0600 and reuses that seller on subsequent runs.
The first registration attempt can still be blocked by the existing API rate
limit; after that limit clears, retrying uses the same saved account.


#### Capacity run, price decision, limits, and cleanup

The authenticated capacity sequence used the same `rates.js` script, fresh 20-order fixture, region, and Fargate execution location. At 20 req/s it passed all thresholds: 2,400 HTTP 200 responses, no drops, p95 375.54 ms, p99 724.4 ms. At 21 req/s, p99 reached 1.01 s and one ALB-generated 502 occurred; at 22 req/s p95 reached 501.08 ms. At 25 req/s, p95/p99 reached 2.71/3.45 s and seven iterations dropped, while k6 used 82 of 150 VUs. Thus 20 req/s is the highest tested rate meeting the SLO; the measured boundary is 20–21 req/s for this short, small-fixture workload. This is a tested SLO boundary, not a universal maximum-throughput claim.

The strongest actual request-path latency evidence is MongoDB order lookup at 25 req/s: the slowest successful trace lasted 4.699 s and `findOne orders` consumed 2.602 s of own time (another trace showed 3.100 s). At 25 req/s, backend CPU was 62.00% average / 69.34% maximum and memory stayed below 28%; PostgreSQL CPU was 5.84%, its busiest-minute connection count was 10, and both active queues were empty. Service CPU and memory, RDS, and queues do not show saturation at the measured boundary. MongoDB Atlas CPU, IOPS, and connection utilization were not captured, so the evidence identifies the Mongo order-read path as the largest observed latency component but does not prove Atlas resource saturation or establish its hardware ceiling. The separate order DLQ backlog is not part of the active rates request path and should be investigated independently.

The corrected 20 req/s run used a fresh authenticated fixture and completed successfully; the previous 20 req/s invalid-token run remains excluded from capacity conclusions. Keep the backend at 0.25 vCPU / 1 GiB for now. Doubling it would add an estimated $7.77/month per always-on backend task, but the captured backend CPU and memory do not justify that spend and it would not directly address the Mongo order lookup span. Next optimization should measure Atlas query/index/connection behavior before changing its tier. Atlas pricing was not captured, so no database upgrade cost or tier decision is claimed.

Cost reference for Linux/x86 Fargate in `ap-south-1` (price list rates checked
2026-12-20): approximately $0.04256 per vCPU-hour and $0.004655 per GB-hour.
At the current backend size (0.25 vCPU, 1 GiB), compute is about $0.0153/hour
($11.17 for 730 hours). At 0.5 vCPU / 1 GiB it is about $0.0259/hour ($18.93
for 730 hours), an increase of about $0.01064/hour ($7.77/month) per always-on
backend task. This is Fargate compute only; load balancer, public IPv4,
network transfer, RDS, logs, and storage are separate. AWS bills Fargate per
second with a one-minute minimum and may separately bill networking and other
services ([AWS Fargate pricing](https://aws.amazon.com/fargate/pricing/));
regional rate figures are from the [ap-south-1 Fargate price list](https://instances.usage.ai/fargate?region=ap-south-1). Account-specific free-tier eligibility and credits were not checked or used in this estimate.

Test limits: the synthetic fixture contains 20 order IDs; the 10, 20, and 25
req/s runs lasted two minutes, while the post-redeployment 15 req/s rerun
lasted 30 seconds. An earlier 15 req/s spike also lasted 30 seconds.
All tests ran from Fargate in one region (`ap-south-1`) against the in-stack
carrier mock, not a real third-party carrier. The latest 25 req/s generator used at most 82 of 150 VUs and did not hit its VU cap. MongoDB
Atlas resource metrics were not captured. These results do not establish
multi-region, long-duration, larger-dataset, or production-traffic capacity.
Account free-tier credits were not verified; do not treat them as evidence
of zero cost.

Historical teardown completed on 2026-12-25 in `ap-south-1`: CloudFormation stack `ShipHub-Day41` was
deleted, the retained RDS instance `shiphub-day41-postgres` was deleted without
a final snapshot, all four ECS services and the cluster were removed, the ALB
was removed, the Cloud Map service was removed, and all three ShipHub ECR
repositories and their images were deleted. Verification returned no ECS
clusters, RDS instances or clusters, load balancers, running EC2 instances,
available NAT gateways, available VPC endpoints, ECR repositories, or allocated
public IPv4 addresses in the region. The retained labels bucket
`shiphub-prod-labels-<AWS_ACCOUNT_ID>` and CloudWatch log storage may still incur
storage charges; these are not hourly compute resources. No account-wide claim
is made about unrelated resources in the region.

| Requirement | Status | Evidence / remaining limit |
|---|---|---|
| Before/after trace and 502 analysis | Unresolved limitation documented | The matched 10 req/s and separate 21 req/s results identify ALB-generated 502s from ELB 5XX metrics with no target 5XX datapoint. Missing ALB access logs and the expired backend log stream prevent establishing a connection/reset cause. |
| Per-service and dependency measurements | Partial | The tables record four ECS services, PostgreSQL CPU/memory/connections/latencies, and both active queues and DLQs for the test windows. MongoDB Atlas CPU, IOPS, and connection utilization were not captured; the order DLQ backlog is separate from the active rates path. |
| Authenticated stress/capacity rerun | Completed | The fresh-fixture 20 req/s run passed; 21 and 22 req/s failed latency/error SLOs; 25 req/s failed latency with no VU-cap hit. Highest tested passing rate is 20 req/s; observed SLO boundary is 20–21 req/s for this test workload. |
| Performance conclusion | Evidence-backed request-path latency finding | MongoDB order lookup is the largest measured span in the slow 25 req/s trace. AWS service CPU/memory, RDS, and active queues did not show saturation in the cited window. Atlas tier saturation remains unverified. |
| Day43 teardown | PASS | Completed on 2026-12-25 with snapshot and post-delete evidence in `docs/CLEANUP-REVIEW.md`. |
| Post-Day44 teardown of later deployment | PASS | Final encrypted snapshot `shiphub-day41-snapshot-shiphubdatabase-final-20261227` is available; stack and RDS are absent; ALB and ShipHub alarms are absent; ECS cluster is inactive with zero services/tasks; EC2 instances, VPC endpoints, NAT gateways, and allocated public IPv4 addresses are absent. Queues and ECR are retained. See `infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt`. |

The webhook limiter and Day 42 label-bucket changes remain recorded above. Current Day 43 evidence includes the authenticated 20 req/s pass, the 21/22/25 req/s boundary checks, AWS service and dependency measurements for those windows and the separate 15 req/s run, and correlated before/current-after/25 req/s traces. The Day43 teardown completed on 2026-12-25; later deployments and teardowns completed on 2026-12-26 and 2026-12-27. The final 2026-12-27 teardown preserved encrypted snapshot `shiphub-day41-snapshot-shiphubdatabase-final-20261227`; see the Day44 teardown evidence for command-level checks. The test limitations are the two-minute duration for most rates tests, 20 synthetic orders, one AWS region, in-stack carrier mock, unavailable Atlas saturation metrics, and the unresolved ALB connection/reset cause. The 13:52 UTC follow-up also verified no EC2 instances or VPC endpoints in `ap-south-1`.
