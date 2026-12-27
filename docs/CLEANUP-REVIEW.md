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

## Later redeployment and post-Day44 teardown status — 2026-12-26

The environment was redeployed after the 2026-12-25 teardown. Read-only AWS
inventory found a new `ShipHub-Day41` stack created at 09:29 UTC, an ALB created
at 09:30 UTC, and the RDS instance created at 09:33 UTC. Four ECS services were
active at desired/running 1/1. The stack included the Day44 alarms and
`shiphub-day44-operations` SNS topic. The separate `ShipHub-Day42` dashboard was
present. The Day23 and Day41 budgets and their 80% actual-spend email
notifications remained present.

After the tests, teardown was started again on 2026-12-26. All four ECS services
were scaled to desired count zero and deleted. Verification found no ECS
services or running tasks. The `ShipHub-Day42` dashboard was deleted. The order
DLQ contained 126 visible messages before the services stopped; the order queue
and DLQ were preserved, and no messages were purged. ECR repositories, the
shared labels bucket, existing snapshots, and both budgets were preserved.

The snapshot permission was subsequently added to the active IAM user. The
final snapshot `shiphub-day44-final-20261226` was created at 12:55 UTC and
reached `available`; AWS reported it as encrypted and 20 GiB. The PostgreSQL
instance was deleted after that verification, with automated backups removed.
The `ShipHub-Day41` CloudFormation stack then reached `DELETE_COMPLETE` and no
longer appears in `describe-stacks`. The ALB, stack SNS topic, ECS cluster and
network resources owned by the stack were removed. The two retained DLQ alarms
were deleted after the topic and stack were gone. The `ShipHub-Day42` dashboard
was already absent.

Post-teardown read-only checks returned no ECS clusters, RDS instances, load
balancers, dashboards, ShipHub alarms, running NAT Gateways, or allocated
public IPv4 addresses. The final encrypted 20 GiB snapshot is `available`.
Both order queues remain: the main queue has 0 visible, 0 in-flight, and 0
delayed messages; the DLQ has 126 visible, 0 in-flight, and 0 delayed messages.
No messages were purged. All three ECR repositories and both AWS Budgets remain.
After the user added the two read-only EC2 permissions, direct checks at
2026-12-26 13:52 UTC returned empty lists for all EC2 instances and all VPC
endpoints in `ap-south-1`. Combined with the preceding empty checks for RDS,
ALB, ECS cluster, NAT gateways, and allocated public IPv4 addresses, no known
ShipHub hourly-priced resource remains in the region. The surviving snapshot,
queues, ECR repositories, shared labels bucket, and any retained log storage
may incur storage or request charges. This is a ShipHub resource check in
`ap-south-1`, not an account-wide claim about unrelated resources.

Command-level post-teardown evidence is in
[`day44/evidence/aws-teardown-verification.txt`](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).

## Latest redeployment and SNS confirmation — 2026-12-26

After the earlier teardown, the user redeployed `ShipHub-Day41` to configure
alarm email delivery. The deployment reused the existing `shiphub.local`
namespace and its `backend-api` and `carrier-mock` services. CloudFormation
reported `IMPORT_COMPLETE` after importing both retained DLQ alarms. The
CloudFormation-managed SNS subscription for `shiphub-day44-operations` was
confirmed before teardown; one additional subscription to the same endpoint
was pending at the time. Both subscriptions were removed with the topic.
The final encrypted 20 GiB snapshot
`shiphub-day41-snapshot-shiphubdatabase-day44-final-20261226` is available.
The RDS instance and CloudFormation stack were deleted, followed by the two
retained DLQ alarms. Direct checks found no RDS instance, ALB, ECS cluster,
ShipHub alarms, active EC2 instance, VPC endpoint, NAT gateway, or allocated
public IPv4 address in `ap-south-1`. The stack-owned SNS topic and both email
subscriptions were removed by teardown. The main order queue, DLQ, three ECR
repositories, shared labels bucket, budgets, and prior snapshots remain; the
DLQ still has 126 visible messages. See the [latest teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).
See the [SNS confirmation evidence](../infra/aws/deploy/runbooks/day44/evidence/sns-confirmation-evidence.txt).

## Cleanup after later CI deployment rollback — 2026-12-26

The latest GitHub Actions deployment passed the alarm-inventory check, then
CloudFormation rolled back because `DatabasePrivateSubnetB` attempted to use
the already allocated `172.31.49.0/24` range. The failed stack did not own the
existing `shiphub-day41-postgres` RDS instance; it was available with deletion
protection enabled and used the existing subnet. Before removing that separate
instance, an encrypted 20 GiB recovery snapshot was created and verified
available as `shiphub-day41-snapshot-shiphubdatabase-cirollback-20261226-1720`.
Deletion protection was disabled, the DB and automated backups were deleted,
then the `ROLLBACK_COMPLETE` stack and two retained DLQ alarms were removed.

The template assigns `172.31.50.0/24` to `DatabasePrivateSubnetB`; the existing
subnet was left intact. The target-group role permission was added before the
subsequent successful deployment and teardown recorded below. See the [latest
teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).

## Cleanup after corrected-template deployment failure — 2026-12-26

The corrected deployment reached CloudFormation. Creation of
`BackendTarget5xxAlarm` and `BackendUnhealthyTargetAlarm` failed because the
GitHub OIDC role was missing `elasticloadbalancing:DescribeTargetGroupAttributes`.
RDS creation was cancelled and rollback first failed to snapshot the DB because
it was not yet `available`. After RDS reported `available` with deletion
protection off, an encrypted manual snapshot was created and its availability
waiter completed. Retrying stack deletion succeeded; a follow-up RDS lookup
returned `DBInstanceNotFound`. The stack and DB are removed. Add the missing
read permission to the OIDC deployment role before another deployment. See the
[latest teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).

## Final successful deployment and teardown — 2026-12-27

The deployment subsequently reached `IMPORT_COMPLETE`. Before teardown, the
RDS instance was `available`; an encrypted 20 GiB snapshot
`shiphub-day41-snapshot-shiphubdatabase-final-20261227` was created and
verified available. The first stack deletion found four active ECS services
and one registered Cloud Map instance. All four services were scaled to zero
and deleted, and the Cloud Map registration was removed. Retrying stack
deletion completed successfully.

Post-teardown checks confirmed the stack and RDS instance are absent, the ALB
list is empty, the ECS cluster is `INACTIVE` with zero services and running
tasks, and no running ECS tasks, EC2 instances, VPC endpoints, NAT gateways,
allocated public IPs, ShipHub DLQ alarms, or SNS topic remain. The final
encrypted snapshot, order queues, ECR repositories, budgets, labels bucket,
and older snapshots remain and may incur storage or request charges. This
supersedes the earlier note that the target-group permission still blocked
deployment. See the [final teardown evidence](../infra/aws/deploy/runbooks/day44/evidence/aws-teardown-verification.txt).
