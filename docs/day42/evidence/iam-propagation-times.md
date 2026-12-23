# IAM Permission Propagation Timing — Day 42

Date: 23 December 2026
Timezone: IST (UTC+05:30)

## Scenario 1 — Backend S3 Permission

The S3 permission was removed and subsequently restored during the test.

The exact IAM policy-update completion timestamp and the timestamp when
the restored permission first became effective were not recorded.

Therefore, the actual IAM permission propagation duration cannot be
calculated from the available evidence.

Result: Not measurable.

## Scenario 3 — Tracking Service X-Ray Permission

The `xray:PutTraceSegments` permission was removed from the
`ShipHubDay41-TrackingTaskRole` policy.

Recorded test-start marker:
13:02:44 IST

First confirmed AccessDenied event:
13:04:05.712 IST
(2026-12-23T07:34:05.712Z)

Observed interval from test-start marker to first confirmed denial:
81.712 seconds.

Collector error:
`AccessDeniedException: ... is not authorized to perform:
xray:PutTraceSegments because no identity-based policy allows
the xray:PutTraceSegments action`

The 81.712-second interval is not the IAM propagation duration.
The exact policy-update completion timestamp and permission-effective
timestamp were not both recorded.

Result: Actual IAM propagation duration not measurable.

## Separate Deployment Verification Run

Start: 12:40:02 IST
End: 12:40:13 IST
Elapsed: 11 seconds
Exit code: 1

This was a separate deployment-verification run. Manifest creation failed
with GraphQL error code `BAD_USER_INPUT`.

These timestamps are unrelated to IAM permission propagation and are
not used in either scenario's timing calculation.

## Conclusion

The available evidence confirms the first observed permission-denial
event in Scenario 3, but does not establish the actual IAM propagation
duration for Scenario 1 or Scenario 3.

No propagation duration has been inferred or fabricated.
