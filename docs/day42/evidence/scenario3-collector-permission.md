# Scenario 3 — ADOT Collector X-Ray Permission Failure

## 1. Deliberate failure

Removed `xray:PutTraceSegments` from the inline IAM policy
`ShipHubDay42XRayWrite` attached to `ShipHubDay41-TrackingTaskRole`.

Retained `xray:PutTelemetryRecords`.

## 2. First failing signal

CloudWatch log group:

`/ecs/shiphub/otel-tracking-service`

Collector log:

`Exporting failed. Rejecting data.`

Exporter: `awsxray`
Signal: `traces`
API operation: `XRay: PutTraceSegments`
HTTP status: `403`
Error: `AccessDeniedException`

Exact permission message:

`is not authorized to perform: xray:PutTraceSegments because no identity-based policy allows the xray:PutTraceSegments action`

First confirmed denial:
`2026-12-23T07:34:05.712Z`

Rejected items: 17.

The old collector task continued logging permission failures until it was replaced.

## 3. Fix

Restored both permissions in `ShipHubDay42XRayWrite`:

- `xray:PutTraceSegments`
- `xray:PutTelemetryRecords`

Forced a new deployment of `shiphub-tracking-service`.

Replacement task:
`d405c0ba98b5444194eaa38da399be3f`

ECS reached steady state:
- Desired: 1
- Running: 1
- Pending: 0
- Failed: 0

The replacement collector logged:

`Everything is ready. Begin running and processing data.`

## 4. Recovery verification

Ran:

`npm run verify:deploy`

Result:

`PASS: Deployment, security, shipment journey and observability verification completed.`

Verified correlated X-Ray services:
- shiphub-order-service
- shiphub-tracking-service
- shiphub-carrier-mock
- shiphub-carrier-tracking-worker

Verified fresh CloudWatch metrics:
- shiphub_orders_created_total
- shiphub_tracking_events_processed_total
- shiphub_carrier_mock_requests_total
- shiphub_sqs_queue_depth

Verified the run-specific CloudWatch datapoint was published.

Checked the replacement collector's logs after verification. No matching
`PutTraceSegments`, `AccessDenied`, or `Exporting failed` errors were returned.

## 5. IAM timing note

The user recorded a test-start marker at 2026-12-23 13:02:44 IST.
The first confirmed denial was at 2026-12-23 13:04:05.712 IST.

This is approximately 81.7 seconds from the recorded marker to the first
observed denial. It is not an exact IAM propagation measurement because
the precise IAM policy update completion timestamp was not captured.
