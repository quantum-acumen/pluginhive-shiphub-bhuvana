# Day44 teardown review and evidence

AWS account is masked in this document. Region: `ap-south-1`. ShipHub hourly environment teardown completed on 2026-12-25. The `$10` Day41 and `$5` Day23 monthly budgets are preserved.

## Completed before teardown

- CloudFormation alarm and dashboard deployment completed; deployment verification passed.
- The backend zero-task alarm fired and returned to OK; evidence is in [`RUNBOOK.md`](RUNBOOK.md).
- Backend task-definition rollback rehearsal 40 → 39 → 40 passed readiness checks; evidence is in [`RUNBOOK.md`](RUNBOOK.md).
- All four ECS services are absent and the ECS cluster list is empty.
- The `ShipHub-Day42` CloudWatch dashboard was deleted.
- A CloudFormation update marked the three ECR repositories and both order-tracking queues for retention. This preserves images and the recorded queue data during stack deletion.
- The final encrypted 20 GiB snapshot `shiphub-day41-final-20261225` reached `available`; the RDS instance was then deleted.
- CloudFormation stack `ShipHub-Day41` was deleted. The ALB and stack SNS topic were deleted with it. The two retained DLQ alarms were then removed because they no longer had a live environment/topic.
- At the user's request, the local Docker Compose services were also stopped and their containers/network removed after E2E completed. `docker ps` showed no ShipHub containers; named database, Grafana, Prometheus, and OpenSearch volumes were preserved.

## Data and resources to preserve

| Resource | State / evidence | Teardown handling |
|---|---|---|
| Order tracking DLQ | 124 visible messages before service shutdown; its alarm was `ALARM` | Retain the queue and its messages. Do not purge or redrive without a data review. |
| Main order tracking queue | 2 in-flight messages before service shutdown | Retain the queue so messages that become visible after consumers stop are not lost. |
| ECR repositories | Non-empty; current and rollback images are needed for reuse | Retain all three repositories. They have storage costs, not hourly compute charges. |
| RDS PostgreSQL | `db.t4g.micro`, encrypted, 20 GiB, private, deletion protection off | DB instance is absent. Encrypted snapshot `shiphub-day41-final-20261225` remains `available` (20 GiB, created 09:15 UTC); snapshot storage can incur charges. |
| Labels S3 bucket | Shared bucket, outside this stack | Preserve; do not empty or delete. |
| AWS Budgets | Day41 `$10/month`; Day23 `$5/month`; both have 80% actual-spend email notifications | Preserve. |

## Teardown verification

Read-only AWS CLI checks after deletion returned no ShipHub ECS clusters, RDS
instances or clusters, load balancers, EC2 instances in active/stopping states,
available NAT gateways, available VPC endpoints, allocated public IPv4 addresses,
or `ShipHub-*` CloudWatch alarms. `ShipHub-Day41` no longer appears in the
CloudFormation stack list. The stack-owned SNS topic was `DELETE_COMPLETE` in its
stack events. The Day23 `$5/month` and Day41 `$10/month` budgets remain.

The following intentionally retained resources remain and can incur storage or
request charges: two order SQS queues (including the 124-message DLQ backlog),
three ECR repositories, the encrypted RDS snapshot, the shared labels S3 bucket,
and CloudWatch log storage. No claim is made about unrelated resources outside
this ShipHub environment or outside `ap-south-1`.
