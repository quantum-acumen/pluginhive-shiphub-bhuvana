# ShipHub production-readiness checklist

This checklist records evidence collected on 2026-12-25 for the single-region
ShipHub test environment. It distinguishes implemented work from work that still
needs a person, an external system, or an AWS permission. “Ready” does not mean
that a production launch is approved.

## Teardown status

Teardown completed on 2026-12-25. The final encrypted RDS snapshot is available,
the DB instance and CloudFormation stack were deleted, and read-only inventory
checks found no ShipHub hourly resources in `ap-south-1`. Retained queue, image,
snapshot, S3 and log storage can still incur charges. See
[`CLEANUP-REVIEW.md`](CLEANUP-REVIEW.md) for the evidence.

| Area | Status | Evidence another engineer can check | Blocks real users? |
|---|---|---|---|
| Ownership and documentation | Partial | [`RUNBOOK.md`](RUNBOOK.md) has first-five-minute triage, dashboard widgets, twelve alarm sections, and five routine recipes. A peer has not followed a section; an owner/escalation rota is not recorded. | Yes: peer usability and operational ownership are unproven. |
| Build, deploy and roll back | Partial | Backend unit/integration suite passed 16/16 suites and 156/156 tests. E2E passed with LocalStack and isolated test databases; migration/idempotency check passed. Frontend lint/build and carrier mock tests passed 4/4; backend lint had four existing warnings. AWS rollback 40 → 39 → 40 passed readiness. GitHub Actions itself was not run. | Yes: the remote CI run is not recorded in this evidence set. |
| Observability | Partial | Twelve CloudFormation alarms have ALARM and OK actions; the zero-task alarm transitioned ALARM and back to OK. Dashboard definition is versioned. The dashboard was removed during the current teardown; Atlas CPU/IOPS visibility is unavailable. | Yes: external database saturation and current dashboard availability are not proven. |
| Alerting | Partial | All twelve alarms target `ShipHubAlarmTopic`; backend zero-task detection took about 69 seconds. SNS email subscription and human delivery were not verified. The order DLQ alarm reported a real backlog. | Yes: no confirmed human notification path, and a DLQ backlog remains to investigate. |
| Capacity and reliability | Partial | Day 43 authenticated test: highest tested passing rate 20 req/s; 21–22 req/s crossed latency/error limits. At 25 req/s the slow path included Mongo order lookup; AWS service CPU/memory, PostgreSQL and active queues did not establish a saturated limit. One region, short runs and a 20-order fixture. | Yes: production-scale duration/data/region and Atlas limits are not demonstrated. |
| Data | Partial | PostgreSQL was encrypted and private. The encrypted final snapshot is available. The order DLQ had 124 visible messages and the main queue had 2 in-flight before shutdown; both queues and their messages were retained. | Yes: the order DLQ backlog still needs investigation and disposition. |
| Security | Partial | Secrets remain in SSM SecureString and are not printed by the runbook. Deployment uses GitHub OIDC. Secret rotation was not rehearsed, and the live deployment role needed additional narrow permissions during recovery. | Yes: rotation/recovery and least-privilege policy validation remain incomplete. |
| Cost | Ready | `docs/CLEANUP-REVIEW.md` records empty checks for ECS clusters, RDS instances/clusters, load balancers, running EC2 instances, NAT gateways, VPC endpoints, public IPv4 addresses, and ShipHub alarms. The `$5/month` and `$10/month` budgets remain. Retained SQS, ECR, snapshot, S3, and logs can incur storage/request charges. | No known ShipHub hourly compute/network/database resource remains in `ap-south-1`; unrelated resources/account regions were not assessed. |

Counts: **1 Ready, 7 Partial, 0 Not yet**. Blockers: peer validation and ownership; human alert delivery; order DLQ review; production-scale/Atlas evidence; secret-rotation rehearsal and deployment-role review.

## Verdict

The evidence shows useful functionality and operational controls in a small, single-region test setup. ShipHub is not ready for real users until the listed alerting, data, capacity, security, and ownership blockers are closed and verified.
