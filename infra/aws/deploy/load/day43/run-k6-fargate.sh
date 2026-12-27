#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 4 ]]; then
  echo "Usage: bash $0 <rates|webhook> <smoke|load|stress|spike> <run-name> <fixture-file>" >&2
  exit 2
fi

test_kind=$1
profile_name=$2
run_name=$3
fixture_file=$4
region_name=${AWS_REGION:-ap-south-1}
cluster_name=${ECS_CLUSTER:-shiphub-day41-cluster}
base_url=${BASE_URL:-http://shiphub-day41-alb-718167611.ap-south-1.elb.amazonaws.com}
task_definition=${K6_TASK_DEFINITION:-shiphub-day43-load-runner:1}

case "$test_kind" in
  rates) source_script="$(dirname "$0")/rates.js" ;;
  webhook) source_script="$(dirname "$0")/webhook.js" ;;
  *) echo "Unknown test kind: $test_kind" >&2; exit 2 ;;
esac

case "$profile_name" in
  smoke|load|stress|spike|capacity) ;;
  *) echo "Unknown profile: $profile_name" >&2; exit 2 ;;
esac

if [[ "$profile_name" == capacity && "$test_kind" != rates ]]; then
  echo "The capacity profile is currently defined for rates tests only." >&2
  exit 2
fi

if [[ ! -f "$fixture_file" ]]; then
  echo "Fixture file not found: $fixture_file" >&2
  exit 2
fi
if [[ ! "$run_name" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "Run name must contain only letters, numbers, dot, underscore, or hyphen." >&2
  exit 2
fi

temp_dir=$(mktemp -d)
trap 'rm -rf "$temp_dir"' EXIT
cp "$source_script" "$temp_dir/test.js"
cp "$fixture_file" "$temp_dir/fixtures.json"
tar -czf "$temp_dir/test-bundle.tgz" -C "$temp_dir" test.js fixtures.json
bundle_b64=$(base64 -w0 "$temp_dir/test-bundle.tgz")

task_command=$(cat <<'TASK_COMMAND'
set -eu
apk add --no-cache curl tar >/dev/null
mkdir -p /tmp/k6-bin /tmp/day43-run
curl -fsSL https://github.com/grafana/k6/releases/download/v2.4.0/k6-v2.4.0-linux-amd64.tar.gz -o /tmp/k6.tgz
tar -xzf /tmp/k6.tgz -C /tmp/k6-bin
k6_bin=$(find /tmp/k6-bin -type f -name k6 | head -n 1)
"$k6_bin" version
printf '%s' "$K6_BUNDLE" | base64 -d | tar -xz -C /tmp/day43-run
if [ "$TEST_KIND" = rates ]; then
  export SELLER_TOKEN=$(node -p "JSON.parse(require('fs').readFileSync('/tmp/day43-run/fixtures.json')).sellerToken")
  export ORDER_IDS=$(node -p "JSON.parse(require('fs').readFileSync('/tmp/day43-run/fixtures.json')).orderIds.join(',')")
else
  export FIXTURE_FILE=/tmp/day43-run/fixtures.json
fi
"$k6_bin" run --summary-export "/tmp/day43-${TEST_KIND}-${PROFILE}-${CORRELATION_ID}.json" /tmp/day43-run/test.js
TASK_COMMAND
)

jq -n \
  --arg bundle "$bundle_b64" \
  --arg command "$task_command" \
  --arg baseUrl "$base_url" \
  --arg profile "$profile_name" \
  --arg capacityRate "${CAPACITY_RATE:-20}" \
  --arg capacityMaxVUs "${CAPACITY_MAX_VUS:-50}" \
  --arg capacityPreAllocatedVUs "${CAPACITY_PREALLOCATED_VUS:-25}" \
  --arg correlationId "day43-${test_kind}-${run_name}" \
  --arg kind "$test_kind" \
  '{containerOverrides:[{name:"day43-load-runner",command:["/bin/sh","-c",$command],environment:[{name:"K6_BUNDLE",value:$bundle},{name:"BASE_URL",value:$baseUrl},{name:"PROFILE",value:$profile},{name:"CAPACITY_RATE",value:$capacityRate},{name:"CAPACITY_MAX_VUS",value:$capacityMaxVUs},{name:"CAPACITY_PREALLOCATED_VUS",value:$capacityPreAllocatedVUs},{name:"CORRELATION_ID",value:$correlationId},{name:"TEST_KIND",value:$kind}]}]}' \
  > "$temp_dir/overrides.json"

network_json=$(aws ecs describe-services \
  --cluster "$cluster_name" \
  --services shiphub-backend-api \
  --region "$region_name" \
  --query 'services[0].networkConfiguration.awsvpcConfiguration' \
  --output json)
subnets=$(jq -r '.subnets | join(",")' <<< "$network_json")
security_groups=$(jq -r '.securityGroups | join(",")' <<< "$network_json")
public_ip=$(jq -r '.assignPublicIp // "ENABLED"' <<< "$network_json")
network_config="awsvpcConfiguration={subnets=[$subnets],securityGroups=[$security_groups],assignPublicIp=$public_ip}"

run_result="$temp_dir/run-result.json"
aws ecs run-task \
  --cluster "$cluster_name" \
  --task-definition "$task_definition" \
  --launch-type FARGATE \
  --network-configuration "$network_config" \
  --overrides "file://$temp_dir/overrides.json" \
  --started-by "day43-${test_kind}-${profile_name}" \
  --region "$region_name" \
  --output json > "$run_result"

task_arn=$(jq -r '.tasks[0].taskArn // empty' "$run_result")
if [[ -z "$task_arn" ]]; then
  jq '.failures' "$run_result" >&2
  exit 1
fi
task_id=${task_arn##*/}
echo "Fargate task: $task_arn"

aws ecs wait tasks-stopped \
  --cluster "$cluster_name" \
  --tasks "$task_arn" \
  --region "$region_name"

exit_code=$(aws ecs describe-tasks \
  --cluster "$cluster_name" \
  --tasks "$task_arn" \
  --region "$region_name" \
  --query 'tasks[0].containers[0].exitCode' \
  --output text)
log_stream="day43-k6/day43-load-runner/$task_id"
sleep 5
aws logs get-log-events \
  --log-group-name /ecs/shiphub/backend-api \
  --log-stream-name "$log_stream" \
  --region "$region_name" \
  --query 'events[].message' \
  --output text | tail -n 100

if [[ "$exit_code" != 0 ]]; then
  echo "Fargate load task exited with code $exit_code." >&2
  exit 1
fi
