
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
therefore treated as production. The recorded Day 43 tests sent synthetic
load and stress traffic to it. The verification journey also wrote synthetic
seller, order, shipment, and manifest records to the production-labelled
stack.

The Day 42 backend task definition includes
`S3_BUCKET_NAME=shiphub-prod-labels-<AWS_ACCOUNT_ID>`, matching the
CloudFormation output `ProductionLabelsBucketName`. ECS revision 35 is stable
and the verifier confirms the setting before creating a synthetic seller or
order.

### Load-test and performance status

#### Failure-first review

| Run | Failure evidence | What the captured output establishes |
|---|---|---|
| Initial webhook load, 5 req/s | 121 of 600 requests were not HTTP 202 (20.16%). | The old k6 output did not retain response status, so 429 is not proven. The deployed route had a 120/minute limit while the test sent 300/minute, a direct mismatch consistent with the failure. A later same-rate run returned 601/601 HTTP 202 after the code/config change. |
| First webhook after-fix attempt | 241 of 601 requests were not HTTP 202 (40.09%). | Active image/task-definition state and status codes were absent; cause remains unconfirmed for that attempt. |
| Rates stress, 10 req/s | One HTTP/GraphQL check failed (1/1,182; 0.08%). | The old k6 output did not preserve the response status or GraphQL error body. It is below the configured error threshold but must be classified before attributing the latency. Status counters were added to the rates k6 script for diagnostic reruns. |
| Rates failure-diagnosis rerun, 10 req/s | The attached terminal tail says `http_req_failed` and `rates_failures` thresholds were crossed. | The capture omitted the summary counts/status counters, so this failure also remains unclassified. The rates script now prints an explicit enable marker and one status/GraphQL-error record for each failed request. |
| Rates token-diagnosis rerun, 10 req/s | 1,201/1,201 requests returned HTTP 500 with GraphQL error `Invalid or expired token`; both failure rates were 100%. | This run is an authentication failure, not a rate-shopping performance measurement. Its 8.41 ms average and 187.77 ms p99 must not be compared as application latency. Refresh the fixture seller token, then rerun the baseline before using it for a before/after comparison. |
| Rates stress with fresh fixture, 10 req/s (task `079888aece434f4d8cebf751669f4cde`) | 1,196 HTTP 200 responses; 0 HTTP/GraphQL failures; 4 dropped iterations. | Valid authenticated stress observation. Throughput 9.9666 req/s, p50 14.42 ms, p95 756.19 ms, p99 1.35 s, max 1.56 s. Both latency thresholds failed. This is a candidate baseline for a repeat with the exact same fixture and load-runner location; resource saturation and correlated slow traces are still needed before selecting a fix. |
| Rates repeat, 10 req/s (task `507e93328b134407af126e9e85a6e18a`; task definition 36 image matches repository HEAD) | 1,196 HTTP 200 responses, 1 HTTP 502 with no GraphQL error body; 4 dropped iterations. | This ran the pre-change image: the resolver fix was still an uncommitted local edit. Throughput 9.9739 req/s, p50 14.62 ms, p95 682.13 ms, p99 1.45 s, max 2.35 s, error rate 0.08%. The p95 fell by 74.06 ms while p99 rose by 0.10 s; both thresholds still failed. This is run-to-run variation, not an after-fix result. The correlated X-Ray summaries were not marked as errors/faults, so the 502 source remains unclassified. |
| Existing order-to-tracking DLQ | 137 visible messages; oldest age was about 7,461 seconds at the rates-stress busiest minute. | The count stayed at 137 across load/stress windows while age increased, and the main work queues were empty. This is a pre-existing failed-message backlog, not evidence that the load run created it. Inspect tracking-service worker failures around the messages' original processing time before declaring the performance bottleneck. |

The initial webhook failures should not be called confirmed 429s. The limit
was a plausible cause and the later run passed, but the first runs lacked
response-status evidence. If reproducing a failing run, inspect the per-status
k6 counters before interpreting latency.

#### Saturation at each captured busiest minute

The collector output currently available covers three task windows. Values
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

| Run / busiest minute (IST) | PostgreSQL CPU | PostgreSQL free memory | DB connections | Carrier queue depth / age | Order queue depth / age | Order DLQ depth / oldest age |
|---|---:|---:|---:|---:|---:|---:|
| Webhook load, 22:34 | 4.27% | 215,719,936 B | 0 | 0 / 0 s | 0 / 0 s | 137 / 7,195 s |
| Rates stress, 22:39 | 5.35% | 206,938,112 B | 5 | 0 / 0 s | 0 / 0 s | 137 / 7,461 s |
| Webhook stress, 22:42 | 3.58% | 212,946,944 B | 0 | 0 / 0 s | 0 / 0 s | 137 / 7,698 s |
| Rates stress fresh fixture, 23:25 | 4.60% | 189,575,168 B | 8 | 0 / 0 s | 0 / 0 s | 169 / 10,251 s |
| Rates repeat task, 23:39 | 5.14% | 201,756,672 B | 3 | 0 / 0 s | 0 / 0 s | 177 / 11,111 s |

The first two baseline task IDs were no longer returned by `ecs describe-tasks`.
The collector now falls back to the Fargate runner CloudWatch log-stream
timestamps for old tasks. Rerun it for those IDs to fill their saturation
rows; also use the MongoDB Atlas metrics page for the same busiest minute.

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
skips the redundant query. The post-change measurement must use the same
rates script, 10 req/s stress profile, `/tmp/day43-rates.json` fixture, and
Fargate execution path before accepting or rejecting this hypothesis.

#### Per-test latency and throughput

| Test | Throughput | p50 | p95 | p99 | Error rate | Dropped iterations |
|---|---:|---:|---:|---:|---:|---:|
| Rates baseline, load | 5.0077 req/s | 12.58 ms | 78.27 ms | 271.55 ms | 0% | 0 |
| Webhook initial baseline, load | 5.0000 req/s | 7.94 ms | 18.24 ms | 61.03 ms | 20.16% | 0 |
| Webhook after change, load | 5.0079 req/s | 10.03 ms | 36.63 ms | 132.51 ms | 0% | 0 |
| Rates stress | 9.7210 req/s | 16.30 ms | 1.67 s | 2.78 s | 0.08% | 19 |
| Rates stress, fresh fixture | 9.9666 req/s | 14.42 ms | 756.19 ms | 1.35 s | 0% | 4 |
| Rates repeat on pre-change image | 9.9739 req/s | 14.62 ms | 682.13 ms | 1.45 s | 0.08% | 4 |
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
threshold. The measured rates service met the 5
requests/second load profile but missed latency targets at 10 requests/second,
so measured capacity lies between those tested points and has not been
pinpointed more finely.

Cost decision: keep the current 256 CPU / 1,024 MiB task size if the required
rate is 5 requests/second. If 10 requests/second is a real requirement, trial
512 CPU / 1,024 MiB and rerun the same rates stress profile before adopting
it. This doubles the billed CPU component while leaving the memory component
unchanged; Fargate bills for the task's requested CPU and memory over its
running time. This is a proposed trial, not a deployed change or proven
cost-effective fix.

The webhook `stress` profile on Fargate task
`b2be355d27784104abd7990f3da6b404` completed 1,201 requests at 10.007
requests per second with 0% errors. p95 was 68.91 ms, p99 was 461.99 ms, and
maximum was 752.6 ms, meeting all webhook latency and error thresholds. Exact
task timestamps and matching CloudWatch resource measurements still need to
be collected.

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
  b2be355d27784104abd7990f3da6b404; do
  bash infra/aws/deploy/load/day43/capture-saturation.sh "$task_id"
done
```

Each output includes every minute in the task window. At the busiest minute,
compare that timestamp across all service, RDS, and queue datapoints. Existing
rates-stress CPU and memory are recorded above; other service and dependency
datapoints have not yet been captured. RDS is PostgreSQL; MongoDB is Atlas and
is not included in this AWS CloudWatch collector. Its Atlas metrics for each
test's busiest minute must be captured separately. Until that and the listed
CloudWatch queries are complete, database/queue/service saturation coverage
is partial.

The deployment verifier also now saves its generated seller credentials in a
local ignored file with mode 0600 and reuses that seller on subsequent runs.
The first registration attempt can still be blocked by the existing API rate
limit; after that limit clears, retrying uses the same saved account.

| Requirement | Status | Evidence / blocker |
|---|---|---|
| AWS load-generator task and network | PARTIAL | AWS Fargate task `a094360a6b0d4be9895d4214cb675faf` ran the webhook `load` profile in `ap-south-1`. |
| Baseline and post-fix tests | PARTIAL PASS | The webhook 5 requests/second run passed (p95 36.63 ms, p99 132.51 ms); webhook stress also passed at 10 requests/second (p95 68.91 ms, p99 461.99 ms). Rates stress missed latency targets at p95 1.67 seconds and p99 2.78 seconds, with 19 dropped iterations. |
| CloudWatch infrastructure measurements | PARTIAL | Rates stress backend CPU/memory are captured. Per-service, RDS, SQS, and MongoDB Atlas busiest-minute data are still outstanding. |
| Traces and evidence-backed bottleneck | PARTIAL | Rates stress shows elevated backend CPU with low memory and a latency regression. The single rates error status and cross-service/database/queue saturation still need failure-first correlation. |
| Stress capacity and cost decision | PARTIAL | Webhook passed at 10 requests/second. Rates met targets at 5 and missed latency targets at 10 requests/second; its measured bound is between those points, subject to the 20-VU generator ceiling. |
| Temporary resource cleanup | PARTIAL | The Fargate task stopped after the test. The temporary `shiphub-day43-load-runner:1` task definition remains registered. |

The webhook limiter and Day 42 label-bucket changes are in source, and the
webhook load/stress runs passed. The active backend revision was not captured
alongside the successful run. Day 43 conclusions remain incomplete until
per-minute saturation is collected for every baseline/stress window, the
single rates error is classified, and the VU ceiling is addressed before
claiming a precise rates capacity.
