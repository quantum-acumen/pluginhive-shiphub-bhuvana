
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
service ARNs before deploying the stack. The latest push check is red in the
CloudFormation bootstrap step, but its detailed AWS error was not included in
the screenshot, so the exact failing AWS call is unconfirmed. Teardown removed
Cloud Map service resources, so requiring all of them to exist before the
template runs was not a valid cold-start assumption.

The current local fix lets the template create the private namespace and any
missing backend/carrier Cloud Map services, while reusing existing resources
when the workflow finds them. The workflow passes empty values for missing
resources and continues to use CloudFormation outputs for ECS networking,
service registries, and the database endpoint. This fix has not yet been
validated by a GitHub push run or deployed to AWS. The GitHub OIDC role must
allow CloudFormation to create the resources (including named IAM roles), list
Cloud Map resources, and inspect the retained S3 bucket. Recreating the stack
starts billable resources; use the Day 43 teardown section after verification.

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
| Rates rerun named `rates-after-fix`, 10 req/s (task `e217a69b1c714121afda20d98929d7e6`; ECS still used image `18aa6a5…`) | 1,198 HTTP 200 responses, 0 HTTP/GraphQL failures; 3 dropped iterations. | This also ran the pre-change image; the resolver fix commit `a84811c…` had been pushed, but task definition 36 still referenced `18aa6a5…`. Throughput 9.9823 req/s, p50 14.59 ms, p95 605.16 ms, p99 1.20 s, max 1.90 s. Both latency thresholds still failed. This is another pre-change repeat, not evidence of the fix. |
| Verified rates after-fix, 10 req/s (task `570f6ab18e7e4473913c2588952dc704`; image `a84811c…`) | 1,179 HTTP 200 responses, 2 HTTP 502 responses with no GraphQL error body; 20 dropped iterations. | Throughput 9.8401 req/s, p50 15.72 ms, p95 1.46 s, p99 2.76 s, max 7.46 s, error rate 0.16%. The test reached the 20-VU ceiling and missed both latency thresholds. Trace detail shows long database and carrier spans; the provided log excerpt was truncated before the 502 timestamps (18:39:43Z and 18:40:09Z), so their source remains unclassified. |
| PostgreSQL pool before-change baseline, 10 req/s (task `56396481a21c47128e12bf0c0a891724`) | 1,193 HTTP 200 responses, 2 HTTP 502 responses with no GraphQL error body; 6 dropped iterations. | Throughput 9.9497 req/s, p50 13.64 ms, p95 802.60 ms, p99 1.40 s, max 3.01 s, error rate 0.16%. k6 used at most 16 of 20 VUs; it did not hit its VU ceiling. This is the matched same-data baseline for the PostgreSQL pool change. Saturation and the slow trace are captured below. |
| Rates repeat named `rates-mongo-after`, 10 req/s (task `066a55e9f997419687ab5db23951c23b`; backend image `a84811c…`) | 1,199 HTTP 200 responses, 1 HTTP 502 with no GraphQL error body; 1 dropped iteration. | Throughput 9.9987 req/s, p50 12.33 ms, p95 686.51 ms, p99 1.19 s, max 2.19 s, error rate 0.08%. Latency thresholds still failed. ECS used the pre-change image `a84811c…`, so this is another pre-change repeat, not evidence for `idleTimeoutMillis`. The ALB `HTTPCode_ELB_5XX_Count` sum was 1 for 19:11–19:13 UTC; `HTTPCode_Target_5XX_Count` returned no datapoints. This points to an ALB-generated 502 rather than a target-reported 5XX, but the specific ALB/target connection failure is not known. |
| Matched PostgreSQL pool after-change, 10 req/s (task `99f54dd1e255415a9f5db01f971b5911`; image `18778e1…`) | 1,197 HTTP 200 responses, 1 HTTP 502 with no GraphQL error body; 2 dropped iterations; max 12 of 20 VUs. | Throughput 9.9832 req/s, p50 11.47 ms, p95 113.28 ms, p99 584.06 ms, max 1.69 s, error rate 0.08%. All k6 thresholds passed. This is the matched after-change run using the same `rates.js`, 10 req/s profile, `/tmp/day43-rates-mongo.json` fixture, and Fargate location. Saturation is captured below. The after-change X-Ray trace and the 502 source are still pending. |
| Post-fix capacity spike, 15 req/s for 30 s (task `7a7d5abac4854df595ecfbd1f684c47c`; image `18778e1…`) | 450 HTTP 200 responses, 1 HTTP 502; 0 dropped iterations; max 7 of 15 VUs. | Throughput 15.027 req/s, p50 11.46 ms, p95 433.06 ms, p99 653.23 ms, max 773.74 ms, error rate 0.22%. All configured thresholds passed. The 502 occurred at 19:51:13Z; its source is not classified yet. This establishes at least 15 req/s for this 30-second profile, not the ceiling. Per-service/dependency saturation and a representative trace remain to be captured. |
| Capacity probe, 20 req/s for 30 s (task `78547edad7ec43a7b96179fa9bba7c2d`; image `18778e1…`) | 601 HTTP 500 responses; every response reported GraphQL error `Invalid or expired token`; 0 dropped iterations. | Invalid test run: authentication failed before rate-shopping work. The p95 of 3.85 ms and p99 of 57.42 ms are auth-error response times and cannot be used as capacity results. Refreshing requires the fixture seller password, which was not available in the fixture or local saved credential file. No 20 req/s capacity conclusion is made. |
| Existing order-to-tracking DLQ | 137 visible messages; oldest age was about 7,461 seconds at the rates-stress busiest minute. | The count stayed at 137 across load/stress windows while age increased, and the main work queues were empty. This is a pre-existing failed-message backlog, not evidence that the load run created it. Inspect tracking-service worker failures around the messages' original processing time before declaring the performance bottleneck. |

The initial webhook failures should not be called confirmed 429s. The limit
was a plausible cause and the later run passed, but the first runs lacked
response-status evidence. If reproducing a failing run, inspect the per-status
k6 counters before interpreting latency.

#### Saturation at each captured busiest minute

The collector output currently available covers nine task windows. Values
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
HTTP 502 and dropped 2 iterations. No matching backend application log was
returned for that 502, so its source remains unknown; the prior run’s ELB-side
5XX count does not classify this separate run. The after-change trace is still
needed for the requested paired trace evidence.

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


#### Capacity run, price decision, limits, and cleanup

The matched 10 req/s run on image `18778e1…` passes the configured p95, p99,
and error-rate thresholds. At that rate, backend CPU peaked at 62.01%, memory
at 20.36%, PostgreSQL CPU was 4.88%, and the CloudWatch connection count was
10. Active queues remained empty. Do not increase backend CPU solely for this
10 req/s result. The 15 req/s, 30-second spike (task
`7a7d5abac4854df595ecfbd1f684c47c`) passed its thresholds (p95 433.06 ms,
p99 653.23 ms, 0.22% error, no dropped iterations, max 7/15 VUs), establishing
capacity of at least 15 req/s, not the ceiling. It returned one HTTP 502 at
19:51:13Z; its source is unknown. Its saturation and trace were not captured
before teardown.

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

Test limits: the synthetic fixture contains 20 order IDs; the matched runs
were two minutes at 10 req/s and a valid capacity spike was 30 seconds at 15
req/s. Tests ran from Fargate in one region (`ap-south-1`). The 20 req/s
probe failed authentication and provides no capacity evidence. The carrier
dependency is the in-stack carrier mock, not a real third-party carrier. This does not establish
multi-region, long-duration, larger-dataset, or production-traffic capacity.
MongoDB Atlas resource metrics were not captured. Account free-tier credits
were not verified; do not treat them as evidence of zero cost.

Teardown completed in `ap-south-1`: CloudFormation stack `ShipHub-Day41` was
deleted, the retained RDS instance `shiphub-day41-postgres` was deleted without
a final snapshot, all four ECS services and the cluster were removed, the ALB
was removed, the Cloud Map service was removed, and all three ShipHub ECR
repositories and their images were deleted. Verification returned no ECS
clusters, RDS instances or clusters, load balancers, running EC2 instances,
available NAT gateways, available VPC endpoints, ECR repositories, or allocated
public IPv4 addresses in the region. The retained labels bucket
`shiphub-prod-labels-736252382700` and CloudWatch log storage may still incur
storage charges; these are not hourly compute resources. No account-wide claim
is made about unrelated resources in the region.

| Requirement | Status | Evidence / blocker |
|---|---|---|
| AWS load-generator task and network | PARTIAL | AWS Fargate task `a094360a6b0d4be9895d4214cb675faf` ran the webhook `load` profile in `ap-south-1`. |
| Baseline and post-fix tests | PARTIAL PASS | The matched rates run on image `18778e1…` at 10 req/s passed latency and error thresholds: p95 113.28 ms, p99 584.06 ms, error rate 0.08%. One HTTP 502 and 2 dropped iterations remain. The before/after trace pair is incomplete. |
| CloudWatch infrastructure measurements | PARTIAL PASS | Four ECS services, RDS, and SQS were captured for the matched 10 req/s after run. MongoDB Atlas metrics and higher-rate capacity measurements are outstanding. |
| Traces and evidence-backed bottleneck | PARTIAL | The pre-change trace showed a 2.202 s PostgreSQL pool/connect path; the matched after-change trace is still needed to show span self-time reduction. The after-run 502 had no matching application log. |
| Stress capacity and cost decision | PARTIAL | The rates profile passed at 15 req/s for 30 seconds (p95 433.06 ms, p99 653.23 ms, 0.22% errors, no dropped iterations). This is a lower bound, not a ceiling. The 20 req/s probe failed authentication (601/601 HTTP 500, invalid/expired token); no final capacity ceiling or cost decision is claimed. |
| Temporary resource cleanup | PASS | Stack deletion completed. The retained RDS instance, four ECS services, ECS cluster, ALB, Cloud Map service, and ECR repositories/images are gone. No hourly-billed ShipHub compute/network resource was found in `ap-south-1`; the retained S3 bucket and CloudWatch logs can still incur storage charges. |

The webhook limiter and Day 42 label-bucket changes are in source, and the
webhook load/stress runs passed. The 15 req/s spike used at most 7 of 15 VUs,
so the generator did not hit its configured VU ceiling. Day 43 conclusions
remain incomplete: the 15 req/s saturation and trace, the 502 classification,
the after-change trace, and an authenticated capacity test above 15 req/s were
not completed. The environment teardown is verified. The 20 req/s profile edit
was restored because its only run failed authentication and yielded no
capacity evidence; no application change was reverted on the basis of that
invalid run.
