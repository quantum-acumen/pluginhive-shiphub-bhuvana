# ShipHub Environment Configuration

ShipHub uses environment variables to configure its services.

## Environments

### Development
- Frontend: http://localhost:5173
- Backend: http://localhost:3000
- Carrier mock: http://localhost:4000
- MongoDB: localhost:27017
- PostgreSQL: localhost:5432

### Testing
- Uses a separate test database.
- PostgreSQL is exposed on localhost:5433.
- MongoDB uses the test database configured by the tests.

### Docker
- Backend communicates with MongoDB using mongodb:27017.
- Backend communicates with PostgreSQL using postgres:5432.
- Backend communicates with the carrier using carrier-api:4000.
- Services receive runtime configuration through Docker Compose.


## Important environment variables

| Variable | Purpose |
|---|---|
| PORT | Backend or carrier port |
| FRONTEND_URL | Allowed frontend origin |
| MONGO_URI | MongoDB connection |
| PG_HOST | PostgreSQL host |
| PG_PORT | PostgreSQL port |
| PG_DATABASE | PostgreSQL database |
| PG_USER | PostgreSQL user |
| PG_PASSWORD | PostgreSQL password |
| CARRIER_API_URL | Carrier API endpoint |
| CARRIER_API_TIMEOUT_MS | Carrier request timeout |
| JWT_SECRET | JWT signing secret |
| JWT_EXPIRES_IN | JWT expiration |
| CARRIER_WEBHOOK_SECRET | Webhook authentication |
| REALTIME_INTERNAL_SECRET | Authenticates internal realtime notification requests |
| SQS_QUEUE_URL | URL of the SQS carrier tracking queue |
| AWS_REGION | AWS region containing the SQS queue |
| AWS_ACCESS_KEY_ID | Access key for the dedicated shiphub-sqs-app IAM identity |
| AWS_SECRET_ACCESS_KEY | Secret key for the dedicated shiphub-sqs-app IAM identity |
| MOCK_FAILURE_ADMIN_TOKEN | Protects mock carrier failure-injection administration endpoints |
| ADMIN_EMAIL | Email address configured for administrator access |
| VITE_API_URL | Public frontend API endpoint |

### AWS and SQS configuration

- The backend and tracking worker use AWS SQS to exchange carrier tracking events asynchronously.
- Configure `AWS_REGION` and `SQS_QUEUE_URL` for the same AWS region and queue.
- Use credentials belonging to the dedicated `shiphub-sqs-app` IAM identity.
- Grant only the SQS permissions required by the application.
- Do not mount personal AWS credentials into application containers.
- Local development can use LocalStack with test credentials and a local queue URL.

### Realtime configuration

- `REALTIME_INTERNAL_SECRET` authenticates internal requests used to send realtime dashboard notifications.
- Keep this secret identical wherever the internal notification mechanism requires it.
- Never expose it through frontend environment variables.

### Mock carrier administration

- `MOCK_FAILURE_ADMIN_TOKEN` protects administrative endpoints used to simulate carrier failures.
- Use a separate random token outside local testing.

### Administrator configuration

- `ADMIN_EMAIL` identifies the configured administrator email address.
- Configure an appropriate administrator email for each environment.

## Security

- Actual .env files must not be committed.
- .env.example contains placeholders only.
- Frontend VITE_ variables are public.
- Secrets must be supplied at runtime.
- Production must use separate credentials and databases.
- Docker images must not contain actual environment files.
