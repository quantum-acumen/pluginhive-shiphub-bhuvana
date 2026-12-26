# Scenario 2 – Incorrect Configuration

## Intentional failure
Changed CARRIER_API_URL from:

http://carrier-mock.shiphub.local:4000

To:

http://carrier-mock.shiphub.local:4999

Task definition:
shiphub-backend-api:17

## First failure
The complete shipment journey failed at shipping-rate selection.

Exact error:
All shipping carriers are currently unavailable. Please try again later.

Carrier errors:
- MOCK_EXPRESS: Carrier API request timed out. Please try again.
- SWIFT_POST: Carrier API request timed out. Please try again.

## Checks that remained green
- ECS desired=1, running=1, pending=0
- Application containers healthy
- Backend readiness successful
- MongoDB connected
- PostgreSQL connected
- SQS queues connected

This demonstrated that health checks alone did not detect the incorrect carrier URL.

## Fix
Restored the original CARRIER_API_URL:

http://carrier-mock.shiphub.local:4000

Deployed:
shiphub-backend-api:18

## Recovery verification
npm run verify:deploy passed.

Verified:
- Shipping rate selected
- Label generated
- Manifest created
- Live DELIVERED event received
- Dashboard delivery projection verified
- Correlated logs and X-Ray traces found across all four services
- Fresh CloudWatch metrics verified
