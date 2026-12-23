# IAM Permission Timing Evidence

## CloudTrail policy attachment

- Date: 2026-12-23
- Time: 13:41:30 IST
- Event: AttachUserPolicy
- Principal: root
- IAM user: shiphub-sqs-app
- Policy: ShipHub-Day41-Teardown-ECR
- Result: Successful CloudTrail management event.

## First permission check

An ECR describe-repositories command returned no repository output after the policy attachment. Bash history did not retain per-command timestamps. The history file modification time is not the command execution time.

## Measurement result

IAM propagation duration is not measurable from the retained evidence. The policy attachment is confirmed, but the exact time of the first successful or denied ECR operation after attachment is unavailable.

No propagation duration is claimed.
