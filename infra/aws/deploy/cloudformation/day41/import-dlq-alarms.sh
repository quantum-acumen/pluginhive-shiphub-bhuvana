#!/usr/bin/env bash
set -euo pipefail

: "${AWS_REGION:=ap-south-1}"
: "${AWS_STACK_NAME:=ShipHub-Day41}"
change_set="shiphub-day44-import-$(date -u +%Y%m%d%H%M%S)"
template_file=$(mktemp /tmp/shiphub-day41-import-XXXXXX.yaml)
resources_file=$(mktemp /tmp/shiphub-day41-import-resources-XXXXXX.json)
parameters=(
  ParameterKey=VpcId,UsePreviousValue=true
  ParameterKey=PublicSubnetA,UsePreviousValue=true
  ParameterKey=PublicSubnetB,UsePreviousValue=true
  ParameterKey=ExistingPrivateNamespaceId,UsePreviousValue=true
  ParameterKey=ExistingBackendDiscoveryServiceArn,UsePreviousValue=true
  ParameterKey=ExistingCarrierMockDiscoveryServiceArn,UsePreviousValue=true
  ParameterKey=ExistingProductionLabelsBucketName,UsePreviousValue=true
  ParameterKey=AlarmNotificationEmail,UsePreviousValue=true
  ParameterKey=ExistingTrackingDiscoveryServiceArn,UsePreviousValue=true
)
trap 'rm -f "$template_file" "$resources_file"' EXIT

if [[ -n "${IMPORT_TEMPLATE_FILE:-}" ]]; then
  cp "$IMPORT_TEMPLATE_FILE" "$template_file"
else
  aws cloudformation get-template \
    --stack-name "$AWS_STACK_NAME" \
    --template-stage Original \
    --region "$AWS_REGION" \
    --query TemplateBody --output text > "$template_file"

  python3 - "$template_file" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
template = path.read_text()
if '  CarrierTrackingDLQAlarm:' in template or '  OrderTrackingDLQAlarm:' in template:
    raise SystemExit('The deployed stack template already contains one of the DLQ alarm resources; refusing an import.')
if '\nOutputs:\n' not in template:
    raise SystemExit('Could not find Outputs in deployed template; refusing to create an import template.')

resources = '''  CarrierTrackingDLQAlarm:
    DeletionPolicy: Retain
    Type: AWS::CloudWatch::Alarm
    Properties:
      AlarmName: ShipHub-Carrier-Tracking-DLQ-NotEmpty
      AlarmDescription: "Alert when carrier tracking DLQ has messages"
      Namespace: AWS/SQS
      MetricName: ApproximateNumberOfMessagesVisible
      Dimensions:
        - Name: QueueName
          Value: shiphub-prod-carrier-tracking-dlq
      Statistic: Maximum
      Period: 60
      EvaluationPeriods: 1
      Threshold: 1
      ComparisonOperator: GreaterThanOrEqualToThreshold
      TreatMissingData: notBreaching

  OrderTrackingDLQAlarm:
    DeletionPolicy: Retain
    Type: AWS::CloudWatch::Alarm
    Properties:
      AlarmName: ShipHub-Order-Tracking-DLQ-NotEmpty
      AlarmDescription: "Alert when order tracking DLQ has messages"
      Namespace: AWS/SQS
      MetricName: ApproximateNumberOfMessagesVisible
      Dimensions:
        - Name: QueueName
          Value: shiphub-prod-order-to-tracking-dlq
      Statistic: Maximum
      Period: 60
      EvaluationPeriods: 1
      Threshold: 1
      ComparisonOperator: GreaterThanOrEqualToThreshold
      TreatMissingData: notBreaching

'''
path.write_text(template.replace('\nOutputs:\n', '\n' + resources + 'Outputs:\n', 1))
PY
fi

cat > "$resources_file" <<'JSON'
[
  {
    "ResourceType": "AWS::CloudWatch::Alarm",
    "LogicalResourceId": "CarrierTrackingDLQAlarm",
    "ResourceIdentifier": {"AlarmName": "ShipHub-Carrier-Tracking-DLQ-NotEmpty"}
  },
  {
    "ResourceType": "AWS::CloudWatch::Alarm",
    "LogicalResourceId": "OrderTrackingDLQAlarm",
    "ResourceIdentifier": {"AlarmName": "ShipHub-Order-Tracking-DLQ-NotEmpty"}
  }
]
JSON

aws cloudformation create-change-set \
  --stack-name "$AWS_STACK_NAME" \
  --change-set-name "$change_set" \
  --change-set-type IMPORT \
  --template-body "file://$template_file" \
  --resources-to-import "file://$resources_file" \
  --parameters "${parameters[@]}" \
  --capabilities CAPABILITY_NAMED_IAM \
  --region "$AWS_REGION"

aws cloudformation wait change-set-create-complete \
  --stack-name "$AWS_STACK_NAME" --change-set-name "$change_set" --region "$AWS_REGION"
aws cloudformation describe-change-set \
  --stack-name "$AWS_STACK_NAME" --change-set-name "$change_set" --region "$AWS_REGION" \
  --query 'Changes[].{Action:ResourceChange.Action,Type:ResourceChange.ResourceType,LogicalId:ResourceChange.LogicalResourceId,Replacement:ResourceChange.Replacement}' \
  --output table
if [[ "${PLAN_ONLY:-false}" == "true" ]]; then
  echo "Plan only. Review import change set $change_set on stack $AWS_STACK_NAME."
  exit 0
fi
aws cloudformation execute-change-set \
  --stack-name "$AWS_STACK_NAME" --change-set-name "$change_set" --region "$AWS_REGION"
aws cloudformation wait stack-import-complete --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION"
aws cloudformation list-stack-resources --stack-name "$AWS_STACK_NAME" --region "$AWS_REGION" \
  --query 'StackResourceSummaries[?LogicalResourceId==`CarrierTrackingDLQAlarm` || LogicalResourceId==`OrderTrackingDLQAlarm`].{Logical:LogicalResourceId,Type:ResourceType,Status:ResourceStatus,Physical:PhysicalResourceId}' \
  --output table
