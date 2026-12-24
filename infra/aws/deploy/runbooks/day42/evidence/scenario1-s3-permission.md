# Scenario 1 — Removed S3 Permission

## Intentional Failure

Removed the S3 `PutObject` permission from:

`ShipHubDay41-BackendTaskRole`

## First Failure

The shipment journey failed during label generation.

## Evidence

X-Ray showed an S3 `PutObject` request returning HTTP 403.

**Error:**

`AccessDenied – no identity-based policy allows the s3:PutObject action.`

**Bucket:**

`shiphub-prod-labels-<redacted-account-id>`

**Affected resources:**
- `labels/*`
- `manifests/*`

## Fix

Restored `s3:PutObject` permission for:

- `arn:aws:s3:::shiphub-prod-labels-<redacted-account-id>/labels/*`
- `arn:aws:s3:::shiphub-prod-labels-<redacted-account-id>/manifests/*`

**Policy:** `ShipHubDay41S3LabelWrite`

## Recovery Verification

The complete `npm run verify:deploy` passed.

Verified:
- Label generated
- Manifest created
- Live `DELIVERED` event received
- Dashboard delivery projection verified
- Correlated logs and X-Ray traces found across all four services

## IAM Propagation Time

Not measured. The exact IAM policy update completion timestamp was not recorded, so propagation duration cannot be calculated.