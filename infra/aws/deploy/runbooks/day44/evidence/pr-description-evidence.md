# Day 44 PR evidence

## Alarm-to-runbook mapping

All twelve CloudFormation alarms have both ALARM and OK actions to
`ShipHubAlarmTopic`. Each alarm description starts with its runbook anchor and
first command; `npm run docs:validate` checks the mapping.

| Alarm | Runbook section |
|---|---|
| `ShipHub-Backend-RunningTasks-Zero` | [`#shiphub-alarm-backend-running-tasks-zero`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-backend-running-tasks-zero) |
| `ShipHub-Tracking-RunningTasks-Zero` | [`#shiphub-alarm-tracking-running-tasks-zero`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-tracking-running-tasks-zero) |
| `ShipHub-Carrier-Mock-RunningTasks-Zero` | [`#shiphub-alarm-carrier-mock-running-tasks-zero`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-carrier-mock-running-tasks-zero) |
| `ShipHub-Carrier-Worker-RunningTasks-Zero` | [`#shiphub-alarm-carrier-worker-running-tasks-zero`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-carrier-worker-running-tasks-zero) |
| `ShipHub-Carrier-Tracking-DLQ-NotEmpty` | [`#shiphub-alarm-carrier-tracking-dlq-not-empty`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-carrier-tracking-dlq-not-empty) |
| `ShipHub-Order-Tracking-DLQ-NotEmpty` | [`#shiphub-alarm-order-tracking-dlq-not-empty`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-order-tracking-dlq-not-empty) |
| `ShipHub-Order-Tracking-Message-Age` | [`#shiphub-alarm-order-tracking-message-age`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-order-tracking-message-age) |
| `ShipHub-Carrier-Tracking-Message-Age` | [`#shiphub-alarm-carrier-tracking-message-age`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-carrier-tracking-message-age) |
| `ShipHub-Backend-Target-5XX` | [`#shiphub-alarm-backend-target-5xx`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-backend-target-5xx) |
| `ShipHub-Backend-Unhealthy-Targets` | [`#shiphub-alarm-backend-unhealthy-targets`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-backend-unhealthy-targets) |
| `ShipHub-Backend-CPU-High` | [`#shiphub-alarm-backend-cpu-high`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-backend-cpu-high) |
| `ShipHub-Postgres-CPU-High` | [`#shiphub-alarm-postgres-cpu-high`](../../../../../../docs/RUNBOOK.md#shiphub-alarm-postgres-cpu-high) |

## No-running-task alarm check

`ShipHub-Backend-RunningTasks-Zero` was tested by scaling the backend to zero.
Test began at 08:36:50 UTC; ECS reported desired/running `0/0` at 08:37:08 UTC.
The alarm changed from OK to ALARM at 08:38:16.744 UTC, about 69 seconds after
ECS reached zero. The backend was restored to `1/1` at 08:39:12 UTC; the alarm
returned to OK at 08:40:16.742 UTC, about 65 seconds after restoration.
The test caused a brief backend interruption.

## Operator simulation and runbook fixes

**Completed as a self-review, not an independent peer review.** On 2026-12-27,
I traced the backend zero-task, backend target-5XX, order-DLQ, and teardown
procedures using only `docs/RUNBOOK.md`. The walk-through exposed a target-group
ARN suffix that lost its required `targetgroup/` prefix, missing queue ARN
setup for redrive, and alarm entries without complete numbered recovery and
confirmation instructions. The time variables were already defined; their
setup is now fail-fast and explicit, with a freshness instruction and a test
that they are initialized before metric use. The runbook validates both metric
ARN formats, provides the five required fields and numbered commands for all
twelve alarm sections, and documents approved rate-limited SQS redrive plus
its cancellation limits. Because the AWS stack was already torn down, this was
a tabletop command-path simulation; no live alarm or redrive was triggered.

## Secret rotation and SNS email

The secret-rotation recipe is in [`docs/RUNBOOK.md`](../../../../../../docs/RUNBOOK.md#4-rotate-one-secret). It includes execution and rollback steps, a 10–20 minute estimate, and expected alarms. It was documented but not executed; the assignment requires the recipe, not a rotation rehearsal.

An earlier Day 44 CloudFormation-managed SNS email subscription was confirmed;
a duplicate remained pending. Both subscriptions and that topic were removed
during teardown. The subnet conflict was corrected from the already allocated
`172.31.49.0/24` to `172.31.50.0/24`; the OIDC role was then given the missing
`elasticloadbalancing:DescribeTargetGroupAttributes` action. The subsequent
deployment reached CloudFormation `IMPORT_COMPLETE`. A fresh encrypted 20 GiB
snapshot was verified before teardown. Four ECS services and a Cloud Map
registration initially blocked stack deletion; they were removed, and a retry
completed. Post-teardown evidence is in
[`aws-teardown-verification.txt`](aws-teardown-verification.txt). The SNS
subscription confirmation state for this latest deployment was not captured.

## Production-readiness checklist

- Counts: **1 Ready, 7 Partial, 0 Not yet**.
- Blockers: ownership/escalation rota; a live application smoke-test
  transcript against the final AWS deployment (the fresh local smoke test
  passed; see `local-validation.txt`); end-to-end alert delivery;
  review of the 126-message order
  DLQ; production-scale/MongoDB Atlas evidence; and the post-push GitHub CI
  result for these final documentation updates.
- Verdict: The evidence shows useful functionality and operational controls in
  a small, single-region test setup. The stack-managed SNS email subscription
  was confirmed before teardown; the final encrypted snapshot is available and
  the live stack has been removed. ShipHub is not ready for real users until
  the listed ownership, CI, alerting, data, and capacity blockers are closed and
  verified.

## Final documentation validation

- `npm run docs:validate` — passed: 12 alarms, 12 mapped runbook sections, five
  recipes, valid dashboard JSON.
- `npm run docs:test` — passed: 9/9 tests, including required fields on every
  alarm section and valid ALB/target-group dimension extraction plus defined
  metric time bounds.
- `git diff --check` — passed.
- The final local Compose smoke test passed; details are in
  [`local-validation.txt`](local-validation.txt). The AWS environment remains
  torn down; no AWS deployment was run for these documentation changes.

Latest teardown evidence: [`aws-teardown-verification.txt`](aws-teardown-verification.txt).

## Local validation

See [`local-validation.txt`](local-validation.txt) for detailed command results.
Documentation checks passed (12 alarms, 12 mappings, five recipes; 7/7 tests),
backend tests passed (16/16 suites, 156/156 tests), E2E passed (1/1), carrier
tests passed (4/4), frontend lint/build passed, backend lint passed with four
existing warnings, migration idempotency passed, and local readiness passed.
GitHub Actions for this unpushed working tree has not run.
