# Day 42 – Telemetry Negative Controls

Date: 23 December 2026

## 1. CloudWatch Logs

Test ID: day42-negative-test-1798012029

Query status: Complete
Records matched: 0
Result count: 0

## 2. AWS X-Ray

Filter: deliberately nonexistent correlation ID.

TraceSummaries: []
TracesProcessedCount: 330

## 3. CloudWatch Application Metrics

Metric: shiphub_negative_control_missing_metric_total

Datapoints: []

## 4. Deployment verification command — missing telemetry

Test date: 23 December 2026

Command:

`VERIFY_DEPLOY_NEGATIVE_TEST=missing-metrics npm run verify:deploy`

## Observed result:

NEGATIVE CONTROL: simulating missing CloudWatch metrics.

DEPLOYMENT VERIFICATION FAILED: Missing fresh CloudWatch metric datapoints: shiphub_orders_created_total, shiphub_tracking_events_processed_total, shiphub_carrier_mock_requests_total, shiphub_sqs_queue_depth

Exit code: 1

## Overall Result

- Three AWS query-level negative controls returned no matching telemetry.
- The simulated deployment verification negative control detected all four
  missing metrics and exited with code 1.
- No production telemetry or AWS permissions were deliberately removed
  during the simulated command test.

Limitation: The command test simulates missing metrics. It does not prove
that an actual AWS collector permission failure causes a live deployment
verification to fail.