# ShipHub Day 42 – Observability and Failure Testing

## Objective
Implement and verify distributed tracing, centralized telemetry, CloudWatch metrics, and deployment failure recovery for ShipHub.

## Deployment Verification
From the backend directory, run:

    cd shiphub-backend
    npm run verify:deploy

Expected result:

    PASS: Deployment, security, shipment journey and observability verification completed.

## Observability
- AWS Distro for OpenTelemetry collector configured.
- Distributed traces exported to AWS X-Ray.
- Four correlated services verified:
  - shiphub-order-service
  - shiphub-tracking-service
  - shiphub-carrier-mock
  - shiphub-carrier-tracking-worker
- Four CloudWatch metrics verified:
  - shiphub_orders_created_total
  - shiphub_tracking_events_processed_total
  - shiphub_carrier_mock_requests_total
  - shiphub_sqs_queue_depth

## Failure Testing

1. S3 permission removed: label generation failed with AccessDenied. Restored the task-role permission and verified recovery.
2. Incorrect carrier API port: health checks remained green, but carrier requests timed out. Restored port 4000 and verified recovery.
3. Collector X-Ray permission removed: collector reported PutTraceSegments AccessDenied. Restored permission, redeployed tracking service, and verified recovery.

Detailed evidence is available in the evidence directory.

## IAM Propagation
Scenario 3 had an observed interval of approximately 81.7 seconds between the recorded test-start marker and the first confirmed denial. This is not an exact IAM propagation measurement. Scenario 1 timing was not separately recorded.

## Final Status
Complete deployment verification passed on 23 December 2026.
