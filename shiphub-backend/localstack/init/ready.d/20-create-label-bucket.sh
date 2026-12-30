#!/bin/bash
set -euo pipefail

if ! awslocal s3api head-bucket --bucket "$S3_BUCKET_NAME" >/dev/null 2>&1; then
  awslocal s3api create-bucket --bucket "$S3_BUCKET_NAME"
fi

echo "LocalStack label bucket is ready: $S3_BUCKET_NAME"
