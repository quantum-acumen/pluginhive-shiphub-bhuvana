# IAM Policy Change Timing — Day 42

## Scenario 1 — Backend S3 permission

The S3 permission was removed and restored during the test.
Exact IAM API completion timestamps were not recorded.
Therefore, the IAM propagation duration cannot be measured accurately.

## Scenario 3 — Collector X-Ray permission

Recorded test-start marker:
2026-12-23 13:02:44 IST

First confirmed X-Ray PutTraceSegments AccessDenied event:
2026-12-23 13:04:05.712 IST

Observed interval from marker to first denial:
approximately 81.7 seconds.

This interval is not an exact IAM propagation measurement because
the precise policy update completion timestamp was not captured.

The original X-Ray permissions were restored, and the tracking service
was redeployed. The deployment verifier subsequently passed.
