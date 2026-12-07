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
| VITE_API_URL | Public frontend API endpoint |

## Security

- Actual .env files must not be committed.
- .env.example contains placeholders only.
- Frontend VITE_ variables are public.
- Secrets must be supplied at runtime.
- Production must use separate credentials and databases.
- Docker images must not contain actual environment files.
