# Day 18 – Linux and Docker Troubleshooting

## Objective

Practise Linux command-line operations, inspect processes and permissions, understand Docker networking and container internals, diagnose common failures, and verify the ShipHub environment.

## 1. Linux fundamentals and CLI

Practised commands included:

- `pwd` – show the current working directory.
- `ls` and `ls -la` – list files, including hidden files and details.
- `cd` – change directories.
- `mkdir` – create a directory.
- `cat` and `head` – read file contents.
- `grep` – search file contents.
- `find` – locate files and directories.

A `linux-practice` directory was used for safe command practice.

**Still to practise if not yet completed:** `less`, `cp`, `mv`, and `rm` on test files only.

## 2. Linux processes and logs

Inspected processes on the host and inside Docker containers.

Backend container process observations:

- PID 1: `npm start`
- Node application process: `node server.js` (observed as PID 18 during inspection).
- The backend container ran as `root` (UID 0).

Used commands and Docker operations included:

- `ps`
- `docker compose top`
- `docker compose logs`
- `docker compose exec`

The backend and carrier logs were reviewed. A previous `npm error signal SIGTERM` appeared when containers were intentionally restarted. The new processes subsequently started successfully, so this was an expected shutdown during restart, not an ongoing application failure.

**Security observation:** The backend container currently runs as root. Consider running it as a dedicated non-root user as a future hardening improvement.
 
 
## 3. Linux files and permissions

Created and inspected a test file under `linux-practice`.

Commands included:

- `ls -l`
- `stat`
- `whoami`
- `id`
- `chmod`
- `chown`
- `cat`

Set the test file permission to `0640`, which gives the owner read/write access, the group read access, and others no access.

A permission-denied scenario was reproduced using `chmod 000`. Reading the file failed with `Permission denied`. Restoring permission to `0640` made the file readable again.

## 4. Linux networking and Docker DNS

Inspected listening ports and tested service connectivity.

Host ports observed:

- Backend: `3000`
- Carrier mock: `4000`
- Frontend development server: `5173` (when running)

Compose service names resolved from the backend container:

| Service | Observed container IP |
|---|---|
| `carrier-api` | `172.20.0.2` |
| `postgres` | `172.20.0.3` |
| `backend` | `172.20.0.4` |
| `mongodb` | `172.20.0.5` |

These IP addresses are observations from this run and may change when containers are recreated. Applications should use Compose service names, not hard-coded container IPs.

Successful connectivity checks were made from the backend container to:

- `mongodb:27017`
- `postgres:5432`
- `carrier-api:4000`

Commands included `ss`, `curl`, `getent hosts`, `ping`, and a Node TCP connection test.

### Health-check note

- Carrier `GET /health` returned HTTP 200 and a healthy response.
- Backend `POST /graphql` with `{ __typename }` returned HTTP 200.
- Backend `GET /health` returned 404 because that route is not defined as a backend health endpoint. This 404 does not by itself mean the backend is down.

## 5. Container inspection

Inspected the Compose configuration, container status, processes, filesystem, environment variable names, mounts, ports, and network.

Compose services:

- `backend`
- `carrier-api`
- `mongodb`
- `postgres`

The Compose configuration passed `docker compose config --quiet`.

The backend container filesystem was inspected at `/app`. Its environment variable names were checked without printing secret values. The backend had no mounts listed in the inspected container configuration.

MongoDB and PostgreSQL use named Docker volumes for persistent data.

## 6. Troubleshooting scenarios

### Scenario A – Wrong Docker hostname

**Problem:** A deliberately incorrect hostname (`mongo-wrong-name`) did not resolve.

**Diagnosis:** Docker DNS could not find a service with that name.

**Fix:** Use the actual Compose service name, `mongodb`.

**Verification:** `getent hosts mongodb` resolved successfully.

### Scenario B – Wrong port

**Problem:** Connecting to `carrier-api:4999` returned `ECONNREFUSED`.

**Diagnosis:** No service was listening on that port.

**Fix:** Use the carrier service's actual port, `4000`.

**Verification:** A TCP connection to `carrier-api:4000` succeeded.

### Scenario C – Permission denied

**Problem:** Reading the test file after setting mode `000` returned `Permission denied`.

**Diagnosis:** The file had no read permissions.

**Fix:** Restore the intended mode with `chmod 640`.

**Verification:** The file could be read again.

### Scenario D – Missing environment variable

**Problem:** A deliberately fake test variable was absent.

**Diagnosis:** The variable had not been configured.

**Fix:** Define required application configuration in the appropriate environment configuration and recreate/restart the affected container when necessary.

**Verification:** Checked the presence of required variable names without displaying their values. The required names checked were present.

## 7. Final environment and API verification

All four Compose services were running after restart:

- Backend – running
- Carrier API – healthy
- MongoDB – healthy
- PostgreSQL – healthy

### Backend and carrier

- GraphQL `{ __typename }` returned `{"data":{"__typename":"Query"}}`.
- Carrier `GET /health` returned HTTP 200 with a healthy response.
- Backend logs confirmed successful MongoDB and PostgreSQL connections and the server listening on port 3000.

### Database persistence

MongoDB collection counts before and after restarting the Compose services:

| Collection | Count before | Count after |
|---|---:|---:|
| orders | 15 | 15 |
| manifests | 7 | 7 |
| shipments | 8 | 8 |
| trackingevents | 14 | 14 |

PostgreSQL was accepting connections after restart. The following tables were present:

- `carriers`
- `seller_carriers`
- `sellers`

The matching MongoDB counts after restart and the continued presence of PostgreSQL tables confirmed that the existing database data persisted through the service restart.

### Authenticated GraphQL API tests

Logged in as the test seller and obtained a JWT without printing the token.

- The `orders` query returned 4 orders belonging to seller ID 8.
- The `shipment(orderId: ...)` query returned the shipment for a returned order.
- The tested shipment had carrier `SWIFT_POST` and status `DELIVERED`.

The JWT and passwords are intentionally not recorded in this document.

## 8. Useful commands reference

```bash
# Check Compose services
docker compose ps

# View recent backend logs
docker compose logs --tail=50 backend

# Follow backend logs
docker compose logs -f backend

# Inspect processes in a service
docker compose top backend

# Open a shell inside the backend container
docker compose exec backend sh

# Check Compose configuration
docker compose config --quiet

# Resolve a service name inside the backend container
docker compose exec backend getent hosts mongodb

# Check carrier health from the host
curl -i http://localhost:4000/health

# Check GraphQL availability from the host
curl -s -X POST http://localhost:3000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ __typename }"}'
```

## 9. Conclusion

The ShipHub Docker environment was inspected and restarted successfully. Container status, application connectivity, Docker DNS, database connections, database persistence, and authenticated order and shipment queries were verified.

The troubleshooting exercises demonstrated how to identify incorrect service names, incorrect ports, file permission problems, and missing environment configuration.

This document records the checks completed during Day 18. Any remaining Linux CLI practice should be completed before marking every assignment item finished.