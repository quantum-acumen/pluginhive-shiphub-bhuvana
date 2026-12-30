#!/usr/bin/env bash
set -euo pipefail

: "${AWS_REGION:=ap-south-1}"
: "${AWS_STACK_NAME:=ShipHub-Day41}"
: "${EXISTING_LABELS_BUCKET_NAME:?EXISTING_LABELS_BUCKET_NAME is required}"
template="infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml"
change_set="shiphub-day44-$(date -u +%Y%m%d%H%M%S)"
bootstrap_template=""
create_without_dlq_alarms=false
template_body="file://$template"
trap '[[ -z "$bootstrap_template" ]] || rm -f "$bootstrap_template"' EXIT

parameters=(
  "ParameterKey=ExistingPrivateNamespaceId,ParameterValue=${EXISTING_PRIVATE_NAMESPACE_ID:-}"
  "ParameterKey=ExistingBackendDiscoveryServiceArn,ParameterValue=${EXISTING_BACKEND_DISCOVERY_ARN:-}"
  "ParameterKey=ExistingCarrierMockDiscoveryServiceArn,ParameterValue=${EXISTING_CARRIER_DISCOVERY_ARN:-}"
  "ParameterKey=ExistingTrackingDiscoveryServiceArn,ParameterValue=${EXISTING_TRACKING_DISCOVERY_ARN:-}"
  "ParameterKey=ExistingProductionLabelsBucketName,ParameterValue=$EXISTING_LABELS_BUCKET_NAME"
)
if [[ -n "${ALARM_NOTIFICATION_EMAIL:-}" ]]; then
  parameters+=("ParameterKey=AlarmNotificationEmail,ParameterValue=$ALARM_NOTIFICATION_EMAIL")
fi

if stack_info=$(aws cloudformation describe-stacks --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION" 2>&1); then
  status=$(aws cloudformation describe-stacks --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION" --query 'Stacks[0].StackStatus' --output text)
  case "$status" in
    REVIEW_IN_PROGRESS|ROLLBACK_COMPLETE)
      active_resource_count=$(aws cloudformation list-stack-resources \
        --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION" \
        --query "length(StackResourceSummaries[?ResourceStatus!='DELETE_COMPLETE' && ResourceStatus!='DELETE_SKIPPED' && ResourceStatus!='CREATE_FAILED'])" \
        --output text)
      if [[ "$active_resource_count" != "0" ]]; then
        echo "ERROR: stack $AWS_STACK_NAME is $status and has $active_resource_count resources not fully rolled back; refusing to delete it automatically." >&2
        exit 1
      fi
      echo "Removing empty or fully rolled-back $status stack $AWS_STACK_NAME before a fresh create."
      aws cloudformation delete-stack --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION"
      aws cloudformation wait stack-delete-complete --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION"
      type=CREATE
      ;;
    CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE|IMPORT_COMPLETE)
      type=UPDATE
      resources=$(aws cloudformation list-stack-resources --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION" --query 'StackResourceSummaries[].LogicalResourceId' --output text)
      if ! grep -qw 'CarrierTrackingDLQAlarm' <<<"$resources" || ! grep -qw 'OrderTrackingDLQAlarm' <<<"$resources"; then
        IMPORT_TEMPLATE_FILE="$template" bash infra/aws/deploy/cloudformation/day41/import-dlq-alarms.sh
      fi
      ;;
    *)
      echo "ERROR: stack $AWS_STACK_NAME is $status; inspect it and resolve that state before deployment." >&2
      exit 1
      ;;
  esac
elif [[ "$stack_info" == *"does not exist"* ]]; then
  type=CREATE
else
  echo "ERROR: could not inspect stack $AWS_STACK_NAME; refusing to assume it is absent." >&2
  printf '%s\n' "$stack_info" >&2
  exit 1
fi

if [[ "$type" == CREATE ]]; then
  existing_dlq_alarm_count=$(aws cloudwatch describe-alarms \
    --alarm-names ShipHub-Carrier-Tracking-DLQ-NotEmpty ShipHub-Order-Tracking-DLQ-NotEmpty \
    --region "$AWS_REGION" --query 'length(MetricAlarms)' --output text)
  if [[ "$existing_dlq_alarm_count" == "2" ]]; then
    bootstrap_template=$(mktemp /tmp/shiphub-day41-bootstrap-XXXXXX.yaml)
    python3 - "$template" "$bootstrap_template" <<'PY'
from pathlib import Path
import sys

source, destination = map(Path, sys.argv[1:])
text = source.read_text()
start_marker = '\n  CarrierTrackingDLQAlarm:\n'
end_marker = '\n  OrderTrackingQueueAgeAlarm:\n'
if text.count(start_marker) != 1 or text.count(end_marker) != 1:
    raise SystemExit('Could not isolate the two retained DLQ alarms for bootstrap.')
start = text.index(start_marker)
end = text.index(end_marker, start)
if '  OrderTrackingDLQAlarm:\n' not in text[start:end]:
    raise SystemExit('The retained DLQ alarm block was incomplete; refusing bootstrap.')
destination.write_text(text[:start] + text[end:])
PY
    template_body="file://$bootstrap_template"
    create_without_dlq_alarms=true
  elif [[ "$existing_dlq_alarm_count" != "0" ]]; then
    echo "ERROR: found $existing_dlq_alarm_count of the two retained DLQ alarms; refusing to create a partial alarm inventory." >&2
    exit 1
  fi
fi
import_args=()

aws cloudformation create-change-set \
  --stack-name "$AWS_STACK_NAME" \
  --change-set-name "$change_set" \
  --change-set-type "$type" \
  --template-body "$template_body" \
  --parameters "${parameters[@]}" \
  --capabilities CAPABILITY_NAMED_IAM \
  "${import_args[@]}" \
  --region "$AWS_REGION"

if ! aws cloudformation wait change-set-create-complete \
  --stack-name "$AWS_STACK_NAME" --change-set-name "$change_set" --region "$AWS_REGION"; then
  reason=$(aws cloudformation describe-change-set --stack-name "$AWS_STACK_NAME" --change-set-name "$change_set" --region "$AWS_REGION" --query 'StatusReason' --output text 2>/dev/null || true)
  if [[ "$reason" == *"didn't contain changes"* || "$reason" == *"No updates are to be performed"* ]]; then
    echo "No CloudFormation changes to apply."
    exit 0
  fi
  echo "ERROR: change set could not be created: $reason" >&2
  exit 1
fi

aws cloudformation describe-change-set \
  --stack-name "$AWS_STACK_NAME" --change-set-name "$change_set" --region "$AWS_REGION" \
  --query 'Changes[].{Action:ResourceChange.Action,Type:ResourceChange.ResourceType,LogicalId:ResourceChange.LogicalResourceId,Replacement:ResourceChange.Replacement}' \
  --output table
if [[ "${PLAN_ONLY:-false}" == "true" ]]; then
  echo "Plan only. Review change set $change_set on stack $AWS_STACK_NAME, then execute it explicitly if the change list is expected."
  exit 0
fi
aws cloudformation execute-change-set \
  --stack-name "$AWS_STACK_NAME" --change-set-name "$change_set" --region "$AWS_REGION"
if [[ "$type" == CREATE ]]; then
  aws cloudformation wait stack-create-complete --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION"
  if [[ "$create_without_dlq_alarms" == true ]]; then
    IMPORT_TEMPLATE_FILE="$template" bash infra/aws/deploy/cloudformation/day41/import-dlq-alarms.sh
  fi
else
  aws cloudformation wait stack-update-complete --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION"
fi
aws cloudformation describe-stacks --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION" \
  --query 'Stacks[0].{Status:StackStatus,Updated:LastUpdatedTime,Outputs:Outputs}' --output json
