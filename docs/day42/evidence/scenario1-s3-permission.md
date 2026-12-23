# Scenario 1 – Removed S3 Permission

## Intentional failure
Removed the S3 PutObject permission from:
ShipHubDay41-BackendTaskRole

## First failure
The shipment journey failed during label generation.

## Evidence
X-Ray showed an S3 PutObject request returning HTTP 403.

Error:
AccessDenied – no identity-based policy allows the s3:PutObject action.

Bucket:
shiphub-prod-labels-736252382700

Affected resources:
- labels/*
- manifests/*

## Fix
Restored s3:PutObject permission for both:
- arn:aws:s3:::shiphub-prod-labels-736252382700/labels/*
- arn:aws:s3:::shiphub-prod-labels-736252382700/manifests/*

Policy:
ShipHubDay41S3LabelWrite

## Recovery verification
The complete npm run verify:deploy passed.

Verified:
- Label generated
- Manifest created
- Live DELIVERED event received
- Dashboard delivery projection verified
- Correlated logs and X-Ray traces found across all four services

## IAM propagation time
Not separately measured.
