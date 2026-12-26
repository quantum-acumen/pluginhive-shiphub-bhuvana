# ShipHub production-readiness checklist

This checklist records the Day 44 evidence collected through 2026-12-27 for the
single-region ShipHub test environment. It distinguishes implemented work from
work that still needs a person, an external system, or an AWS permission.
“Ready” does not mean that a production launch is approved.

## Teardown status

The latest deployment reached CloudFormation `IMPORT_COMPLETE` and was torn
down on 2026-12-27. The final encrypted 20 GiB snapshot
`shiphub-day41-snapshot-shiphubdatabase-final-20261227` is available; the RDS
instance, stack, ALB, ECS services/cluster, stack SNS topic, and ShipHub DLQ
alarms are gone. Direct checks found no active EC2 instances, VPC endpoints,
NAT gateways, or allocated public IPv4 addresses in `ap-south-1`. Retained
queues, images, snapshots, S3 and log storage can still incur charges. The
teardown evidence is in
[`CLEANUP-REVIEW.md`](CLEANUP-REVIEW.md) and the
[Day 44 teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).

| Area | Status | Evidence another engineer can check | Blocks real users? |
|---|---|---|---|
| Ownership and documentation | Partial | [`RUNBOOK.md`](RUNBOOK.md) has first-five-minute triage, dashboard-widget guidance, twelve alarm sections, and five routine recipes, including secret rotation. No colleague was available for the required peer follow, so no peer findings are claimed; an owner/escalation rota is not recorded. | Yes: peer usability and operational ownership are unproven. |
| Build, deploy and roll back | Partial | Local checks are in [Day44 validation evidence](../infra/aws/deploy/runbooks/day44/evidence/local-validation.txt), including the fresh local liveness/readiness smoke check on 2026-12-27. The latest AWS deployment reached CloudFormation `IMPORT_COMPLETE`; it was then torn down after a fresh encrypted snapshot was verified. AWS rollback 40 → 39 → 40 passed readiness. | Yes: the final AWS deployment has no application smoke transcript, and the required peer walkthrough is outstanding. |
| Observability | Partial | Twelve CloudFormation alarms had ALARM and OK actions; the zero-task alarm transitioned ALARM and back to OK. Dashboard definition is versioned. The dashboard was removed during teardown; Atlas CPU/IOPS and numeric connection utilization were not captured. | Yes: external database saturation and an active dashboard are not proven. |
| Alerting | Partial | All twelve alarms targeted `ShipHubAlarmTopic`; backend zero-task detection took about 69 seconds. An earlier CloudFormation-managed email subscription was confirmed. The latest topic was deleted at teardown, but its subscription confirmation state was not captured before teardown. See [SNS confirmation evidence](../infra/aws/deploy/runbooks/day44/evidence/sns-confirmation-evidence.txt) and [final teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt). No end-to-end alarm email test is recorded. The order DLQ retains 126 visible messages. | Yes: verify email delivery on a future deployment and review the DLQ backlog. |
| Capacity and reliability | Partial | Day 43 authenticated test: highest tested passing rate 20 req/s; 21–22 req/s crossed latency/error limits. At 25 req/s the slow path included Mongo order lookup; AWS service CPU/memory, PostgreSQL and active queues did not establish a saturated limit. One region, short runs and a 20-order fixture. | Yes: production-scale duration/data/region and Atlas limits are not demonstrated. |
| Data | Partial | PostgreSQL was encrypted and private. The latest encrypted 20 GiB snapshot `shiphub-day41-snapshot-shiphubdatabase-final-20261227` is available and the DB is removed. The main order queue is empty; its DLQ has 126 visible messages and zero in-flight messages. Both queues and the backlog were retained without purging. | Yes: the order DLQ backlog still needs investigation and disposition. |
| Security | Partial | Secrets remain in SSM SecureString and are not printed by the runbook. Deployment uses GitHub OIDC. The runbook gives the rotation execution steps, 10–20 minute estimate, expected alarms, and rollback procedure. Rotation was not rehearsed; the assignment requires writing this recipe, not executing it. | Yes: the operational rotation has not been exercised in an isolated live stack. |
| Cost | Ready | The latest [teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt) records the final encrypted snapshot and empty checks for the RDS instance, ALB, ECS cluster, EC2 instances, VPC endpoints, NAT gateways, public IPs, and ShipHub alarms in `ap-south-1`. Both budgets remain. Retained SQS, ECR, snapshots, S3, and logs may incur storage/request charges. | No known ShipHub hourly-priced resource remains in the checked region; unrelated account resources and other regions were not assessed. |

Counts: **1 Ready, 7 Partial, 0 Not yet**. Blockers: peer validation and ownership; final Day 44 CI evidence; end-to-end alert delivery on a future deployment; order DLQ review; and production-scale/Atlas evidence. The secret-rotation recipe is documented with execution steps, duration, and expected alarms; the Day 44 assignment does not require executing that routine job.

## Verdict

The evidence shows useful functionality and operational controls in a small, single-region test setup, with the latest teardown verified and the encrypted snapshot preserved. ShipHub is not ready for real users until peer validation, final CI, end-to-end alerting, data, and capacity blockers are closed and verified.
