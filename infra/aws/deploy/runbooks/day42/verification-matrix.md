# ShipHub Day 42 – Verification Matrix

**Verification date:** 23 December 2026

## 1. Deployment Status

| Check | Result | Evidence |
|---|---|---|
| ECS cluster active | PASS | AWS ECS |
| Backend service running | PASS | ECS service status |
| Tracking service running | PASS | ECS service status |
| Carrier mock running | PASS | ECS service status |
| Carrier worker running | PASS | ECS service status |
| Deployment stable | PASS | verify:deploy |

## 2. Health and Readiness

| Check | Result |
|---|---|
| Backend health | PASS |
| Backend readiness | PASS |
| MongoDB connection | PASS |
| PostgreSQL connection | PASS |
| SQS connectivity | PASS |
| Container health checks | PASS |

## 3. Critical Shipment Journey

| Check | Result |
|---|---|
| Order creation | PASS |
| Carrier rate selection | PASS |
| Shipping label generation | PASS |
| Manifest generation | PASS |
| Live DELIVERED tracking event | PASS |
| Dashboard projection | PASS |

## 4. Observability

| Check | Result |
|---|---|
| Correlated X-Ray service: shiphub-order-service | PASS |
| Correlated X-Ray service: shiphub-tracking-service | PASS |
| Correlated X-Ray service: shiphub-carrier-mock | PASS |
| Correlated X-Ray service: shiphub-carrier-tracking-worker | PASS |
| CloudWatch metric: shiphub_orders_created_total | PASS |
| CloudWatch metric: shiphub_tracking_events_processed_total | PASS |
| CloudWatch metric: shiphub_carrier_mock_requests_total | PASS |
| CloudWatch metric: shiphub_sqs_queue_depth | PASS |
| Internal metrics endpoint protection | PASS |
| Unauthenticated internal realtime request rejected | PASS |

## 5. Deliberate Failure Scenarios

### Scenario 1 – S3 Task Role Permission Removed

- First failure: shipping label generation.
- Signal: X-Ray trace showing S3 PutObject HTTP 403.
- Error: AccessDenied; no identity-based policy allows s3:PutObject.
- Fix: restored ShipHubDay41S3LabelWrite.
- Recovery: full deployment verification passed.
- Evidence: evidence/scenario1-s3-permission.md

### Scenario 2 – Incorrect Carrier API Port

- Fault: changed carrier API port from 4000 to 4999.
- First failure: carrier rate selection.
- Health checks remained green.
- Error: All shipping carriers are currently unavailable. Please try again later.
- Fix: restored port 4000 in backend task definition revision 18.
- Recovery: full shipment journey and deployment verification passed.
- Evidence: evidence/scenario2-wrong-config.md

### Scenario 3 – Collector X-Ray Permission Removed

- Fault: removed xray:PutTraceSegments from the tracking task role.
- First failure: collector trace export.
- Signal: collector CloudWatch log.
- Error: 403 AccessDeniedException; no identity-based policy allows xray:PutTraceSegments.
- Fix: restored xray:PutTraceSegments and xray:PutTelemetryRecords.
- Recovery: redeployed tracking service and confirmed no matching permission errors in the replacement collector task logs.
- Full deployment verification passed.
- Evidence: evidence/scenario3-collector-permission.md

## 6. IAM Propagation Timing

The previously recorded 81.7-second interval was measured from a test-start marker to the first confirmed denial. It does not measure IAM propagation time.

To measure propagation accurately, record:
- The CloudTrail timestamp of the IAM policy change.
- The timestamp of the first corresponding AccessDenied event in application or collector logs.
- The elapsed time between those timestamps.

Scenario 1 timing was not separately recorded. The exact propagation interval remains unverified until these timestamps are collected.

Detailed notes: evidence/iam-propagation-times.md

## 9. Final Result

**PASS**

The complete deployment, security, shipment journey, and observability verification completed successfully on 23 December 2026.


## 7. What Each Verification Level Cannot Prove

| Verification level | What it proves | What it cannot prove |
|---|---|---|
| Deployment status | The checked ECS services were running and the deployment check passed at verification time. | It does not prove sustained availability, production traffic capacity, or that every future deployment will succeed. |
| Health and readiness | The checked application and dependencies responded successfully at that time. | It does not prove that dependencies will remain available or that every application operation works. |
| Critical shipment journey | The tested synthetic shipment completed the selected order-to-delivery workflow. | It does not prove every order type, carrier, shipment scenario, or real third-party carrier integration works. |
| Observability | The selected logs, traces, metrics, and protected endpoints passed the checks performed. | It does not prove every event is recorded, every trace is complete, metrics are perfectly accurate, or telemetry has no gaps. |
| Deliberate failure scenarios | The specific injected failures produced the documented signals and recovery behavior. | It does not prove the system handles every possible failure, permission issue, or incorrect configuration. |
| IAM propagation timing | The available evidence records a test-start-to-denial interval. | It does not establish the time between the actual IAM policy change and the first observed denial or success. |

## 8. Evidence Scope

The PASS results above describe the verification performed on 23 December 2026. They are historical results, not confirmation that the AWS environment is currently deployed or running.
