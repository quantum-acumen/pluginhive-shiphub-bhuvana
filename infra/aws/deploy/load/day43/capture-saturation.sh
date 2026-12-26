#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: bash $0 <ecs-task-id-or-arn>" >&2
  exit 2
fi

region_name=${AWS_REGION:-ap-south-1}
cluster_name=${ECS_CLUSTER:-shiphub-day41-cluster}
task_identifier=$1

task_json=$(aws ecs describe-tasks \
  --cluster "$cluster_name" \
  --tasks "$task_identifier" \
  --region "$region_name" \
  --output json)
task_started=$(jq -r '.tasks[0].startedAt // empty' <<< "$task_json")
task_stopped=$(jq -r '.tasks[0].stoppedAt // empty' <<< "$task_json")
task_status=$(jq -r '.tasks[0].lastStatus // empty' <<< "$task_json")

if [[ -z "$task_started" || -z "$task_stopped" ]]; then
  task_id=${task_identifier##*/}
  log_stream="day43-k6/day43-load-runner/$task_id"
  log_json=$(aws logs describe-log-streams \
    --log-group-name /ecs/shiphub/backend-api \
    --log-stream-name-prefix "$log_stream" \
    --region "$region_name" \
    --output json)
  first_ms=$(jq -r --arg stream "$log_stream" \
    '.logStreams[] | select(.logStreamName == $stream) | .firstEventTimestamp // empty' \
    <<< "$log_json" | head -n 1)
  last_ms=$(jq -r --arg stream "$log_stream" \
    '.logStreams[] | select(.logStreamName == $stream) | .lastEventTimestamp // empty' \
    <<< "$log_json" | head -n 1)
  if [[ -z "$first_ms" || -z "$last_ms" ]]; then
    failure_reason=$(jq -r '
      if (.failures | length) > 0 then .failures[0].reason // "Task lookup failed"
      elif (.tasks | length) == 0 then "Task was not returned by ECS"
      else "Task is not STOPPED or has no timestamps"
      end
    ' <<< "$task_json")
    echo "Cannot get a completed task window for $task_identifier: $failure_reason; no runner log stream was found." >&2
    exit 1
  fi
  task_started=$(date -u -d "@$((first_ms / 1000))" +%Y-%m-%dT%H:%M:%SZ)
  task_stopped=$(date -u -d "@$((last_ms / 1000))" +%Y-%m-%dT%H:%M:%SZ)
  task_status="LOG_WINDOW_FALLBACK"
fi

start_epoch=$(date -u -d "$task_started" +%s)
stop_epoch=$(date -u -d "$task_stopped" +%s)
start_time=$(date -u -d "@$((start_epoch - 60))" +%Y-%m-%dT%H:%M:%SZ)
end_time=$(date -u -d "@$((stop_epoch + 60))" +%Y-%m-%dT%H:%M:%SZ)

echo "Task: $task_identifier ($task_status)"
echo "Window: $task_started to $task_stopped"
echo "CloudWatch query: $start_time to $end_time, 60-second periods"

metric_table() {
  local namespace=$1
  local metric_name=$2
  shift 2
  echo "--- $namespace / $metric_name ---"
  aws cloudwatch get-metric-statistics \
    --namespace "$namespace" \
    --metric-name "$metric_name" \
    --dimensions "$@" \
    --start-time "$start_time" \
    --end-time "$end_time" \
    --period 60 \
    --statistics Average Maximum Minimum \
    --region "$region_name" \
    --query 'sort_by(Datapoints,&Timestamp)[].{Timestamp:Timestamp,Average:Average,Maximum:Maximum,Minimum:Minimum,Unit:Unit}' \
    --output table
}

for service_name in \
  shiphub-backend-api \
  shiphub-tracking-service \
  shiphub-carrier-mock \
  shiphub-carrier-tracking-worker; do
  service_dimensions=(
    "Name=ClusterName,Value=$cluster_name"
    "Name=ServiceName,Value=$service_name"
  )
  echo "=== ECS service: $service_name ==="
  metric_table AWS/ECS CPUUtilization "${service_dimensions[@]}"
  metric_table AWS/ECS MemoryUtilization "${service_dimensions[@]}"
done

db_dimensions=("Name=DBInstanceIdentifier,Value=shiphub-day41-postgres")
echo "=== RDS: shiphub-day41-postgres ==="
metric_table AWS/RDS CPUUtilization "${db_dimensions[@]}"
metric_table AWS/RDS FreeableMemory "${db_dimensions[@]}"
metric_table AWS/RDS DatabaseConnections "${db_dimensions[@]}"
metric_table AWS/RDS ReadLatency "${db_dimensions[@]}"
metric_table AWS/RDS WriteLatency "${db_dimensions[@]}"

for queue_name in \
  shiphub-prod-carrier-tracking-events \
  shiphub-prod-carrier-tracking-dlq \
  shiphub-prod-order-to-tracking \
  shiphub-prod-order-to-tracking-dlq; do
  queue_dimensions=("Name=QueueName,Value=$queue_name")
  echo "=== SQS queue: $queue_name ==="
  metric_table AWS/SQS ApproximateNumberOfMessagesVisible "${queue_dimensions[@]}"
  metric_table AWS/SQS ApproximateNumberOfMessagesNotVisible "${queue_dimensions[@]}"
  metric_table AWS/SQS ApproximateAgeOfOldestMessage "${queue_dimensions[@]}"
done
