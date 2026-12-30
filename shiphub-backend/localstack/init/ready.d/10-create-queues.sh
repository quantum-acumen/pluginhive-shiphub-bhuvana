#!/bin/bash
set -euo pipefail

# Create the SQS queues referenced by docker-compose.yaml whenever LocalStack
# becomes ready. CreateQueue is safe to rerun for an existing queue.
awslocal sqs create-queue --queue-name shiphub-day43-carrier-tracking-events
awslocal sqs create-queue --queue-name shiphub-day43-order-to-tracking
