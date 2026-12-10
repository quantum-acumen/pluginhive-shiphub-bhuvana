# Day 31 – Cross-Service Debugging Finding

## Issue: Order-to-Tracking integration and S3 configuration

### Symptom
During the cross-service E2E test, the Order Service successfully published an `OrderReadyForShipment` event to SQS. Initially, it appeared that the Tracking Service was not receiving the event during the offline/recovery scenario. The online retry also encountered a label-generation failure.

### Investigation
- Checked the Order Service logs using the correlation ID.
- Confirmed that the event was successfully published to SQS.
- Checked SQS queue attributes and identified a message being processed or held in-flight.
- Restarted the Tracking Service and verified event recovery.
- Examined the backend and carrier logs to identify the label-generation failure.
- Found that the S3 request was using a region incompatible with the test bucket configuration.

### Root Cause
The E2E environment used `AWS_REGION=us-east-1` for LocalStack SQS while inheriting an S3 bucket configured for the real AWS region `ap-south-2`. The test also initially had LocalStack configured for SQS only, without S3.

### Fix
- Enabled both SQS and S3 in LocalStack.
- Created a unique S3 bucket for each E2E test run.
- Configured S3 independently using `S3_REGION` and `S3_ENDPOINT`.
- Passed isolated test bucket settings and LocalStack credentials to the backend process.
- Verified that the Tracking Service recovered and processed the queued event.

### Verification
The E2E test completed successfully:
- 1 test suite passed.
- 1 test passed.
- Tracking received the order event.
- Label and manifest PDFs uploaded successfully to LocalStack S3.
- The temporary S3 bucket was deleted during cleanup.

### Learning
Cross-service debugging requires tracing the same correlation ID across service logs, checking message queue state, and verifying each service's health. A successful event publication does not guarantee that every downstream operation has succeeded.