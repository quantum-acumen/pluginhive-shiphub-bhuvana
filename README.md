# ShipHub – Shipping Management System

ShipHub is a full-stack shipping management application that helps manage sellers, customers' orders, shipping carriers, shipment fulfilment, and tracking.

The application provides order management, seller and carrier management, shipping rate comparison, shipping label generation, manifest creation, shipment tracking, and authentication. It integrates REST APIs, GraphQL, MongoDB, PostgreSQL, and a mock carrier service.

## Start Here

- **Project overview and architecture:** [Application Architecture](#3-application-architecture).
- **Prerequisites and local setup:** [Prerequisites](#5-prerequisites), [Environment Configuration](#6-environment-configuration), and [Running the Application](#7-running-the-application).
- **Tests and builds:** [Testing](#18-testing), [backend package scripts](shiphub-backend/package.json), and the [CI workflow](.github/workflows/ci.yml).
- **AWS deployment:** [Day 41 CloudFormation](infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml) and [deployment workflow](.github/workflows/ci.yml). Deployment runs only when the existing workflow conditions and AWS variables are enabled.
- **Monitoring:** [Day 44 dashboard definition](infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json).
- **Operations:** [Day 44 incident runbook](docs/RUNBOOK.md) and [production-readiness checklist](docs/PRODUCTION-READINESS.md).
- **AWS cost and cleanup review:** [docs/CLEANUP-REVIEW.md](docs/CLEANUP-REVIEW.md).
- **Performance evidence:** [Day 43 runbook](infra/aws/deploy/runbooks/day43/runbook.md).
- **Cleanup evidence:** the Day 44 hourly environment teardown is recorded in [docs/CLEANUP-REVIEW.md](docs/CLEANUP-REVIEW.md). Retained queues, ECR images, the final RDS snapshot, shared S3 bucket, and CloudWatch logs may still incur storage or request charges.

## Table of Contents

1. [Features](#1-features)
2. [Technology Stack](#2-technology-stack)
3. [Application Architecture](#3-application-architecture)
4. [Database Responsibilities](#4-database-responsibilities)
5. [Prerequisites](#5-prerequisites)
6. [Environment Configuration](#6-environment-configuration)
7. [Running the Application](#7-running-the-application)
8. [REST API](#8-rest-api)
9. [GraphQL API](#9-graphql-api)
10. [Day 12 – Carrier Integration and Rate Shopping](#10-day-12--carrier-integration-and-rate-shopping)
11. [Day 13 – Shipping Labels and Shipment Fulfilment](#11-day-13--shipping-labels-and-shipment-fulfilment)
12. [Day 14 – Tracking Webhooks and Reliability](#12-day-14--tracking-webhooks-and-reliability)
13. [Day 15 – Authentication and Authorization](#13-day-15--authentication-and-authorization)
14. [Day 16 – Security Review and Application Hardening](#14-day-16--security-review-and-application-hardening)
15. [Request Validation and Error Handling](#15-request-validation-and-error-handling)
16. [Database Schema](#16-database-schema)
17. [Database Verification](#17-database-verification)
18. [Testing](#18-testing).
19. [Frontend Production Build](#19-frontend-production-build)
20. [Day 20 – End-to-End Testing](#20-day-20--end-to-end-testing)
21. [Day 22 – CI Pipeline and Migration/Rollback Concepts](#21-day-22--ci-pipeline-and-migrationrollback-concepts)
22. [Day 23 – Carrier Events on AWS SQS and IAM](#22-day-23--carrier-events-on-aws-sqs-and-iam)
23. [Day 24 – Reliable Carrier Tracking Events](#23-day-24--reliable-carrier-tracking-events)
24. [Day 25 – Graceful Failure Handling](#24-day-25--graceful-failure-handling)
25. [Day 26 – Realtime Updates and Seller Isolation](#day-26--realtime-updates-and-seller-isolation)
26. [Day 29 – Tracking Service, Event-Driven Communication and S3 Storage](#day-29--tracking-service-event-driven-communication-and-s3-storage)
27. [Conclusion](#27-conclusion)

---

## 1. Features

### 1.1 Order Management

- Create and view customer orders.
- Retrieve individual order details.
- Update existing orders.
- Filter orders by status.
- Support pagination.
- Associate orders with sellers.
- Store delivery addresses and package information.
- Prevent duplicate order creation using idempotency keys.
- Restrict sellers to their own orders.

### 1.2 Seller Management

- Create, view, update, and delete seller records.
- Maintain seller information and active status.
- Associate sellers with available carriers.
- Support seller registration and login.
- Protect seller-specific resources through ownership validation.

### 1.3 Carrier Management

- Create, view, update, and delete carrier records.
- Maintain carrier names, codes, tracking URL templates, and active status.
- Manage seller-carrier relationships.
- Use active carriers for shipping rate calculations.

### 1.4 Authentication and Authorization

- Seller registration and login.
- Password hashing using bcrypt.
- JWT-based authentication.
- Protected REST and GraphQL operations.
- Seller ownership validation.
- Admin and seller role handling.
- Frontend protected routes.
- Logout and session handling.

### 1.5 Carrier Rate Shopping

- Integrate with a separate mock carrier REST API.
- Retrieve shipping rates using pickup, delivery, and package details.
- Compare available carrier services.
- Select a preferred shipping service.
- Validate selected rates on the backend.
- Handle carrier failures and request timeouts.

### 1.6 Shipping Labels and Shipment Fulfilment

- Generate shipping labels.
- Generate tracking numbers.
- Prevent duplicate label generation.
- Maintain shipment status history.
- Create manifests.
- Associate shipments with manifests.
- Validate shipment status transitions.
- Synchronize order and shipment statuses.

### 1.7 Tracking Webhooks and Reliability

- Receive tracking events from the mock carrier.
- Authenticate webhook requests using a shared secret.
- Process pickup, transit, and delivery events.
- Prevent duplicate tracking event processing.
- Validate shipment status transitions.
- Retry failed webhook deliveries.
- Implement exponential backoff.
- Implement circuit breaker states and recovery.

### 1.8 Database and Deployment

- Use MongoDB for order and shipment-related information.
- Use PostgreSQL for sellers, carriers, and their relationships.
- Persist data using Docker volumes.
- Run application services using Docker Compose.
- Verify database records directly.
- Run backend automated tests.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React |
| Programming language | TypeScript, JavaScript |
| Frontend build tool | Vite |
| Backend | Node.js, Express |
| API | REST, GraphQL |
| GraphQL server | Apollo Server |
| NoSQL database | MongoDB |
| MongoDB integration | Mongoose |
| Relational database | PostgreSQL |
| Authentication | JWT |
| Password hashing | bcrypt |
| API security | Helmet, Express rate limiting |
| Carrier integration | REST API |
| Mock carrier | Node.js, Express |
| Testing | Backend automated test suite |
| Containerization | Docker, Docker Compose |
| Version control | Git, GitHub |
| Background messaging | Amazon SQS |
| Event processing | Node.js background worker |
| Object storage | Amazon S3 |
| PDF access | AWS S3 presigned URLs |
| Realtime communication | Socket.IO |
| AWS authentication | IAM application identity |

---

## 3. Application Architecture

ShipHub follows a frontend-backend architecture.

The React frontend communicates with the backend through REST and GraphQL APIs. The backend processes requests, applies authentication and authorization, communicates with the databases, and integrates with the mock carrier service.

### High-Level Architecture

```text
                           React Frontend
                              |
                    REST / GraphQL / Socket.IO
                              |
                              v
                       Order Service
                       (Port 3000)
                         /   |   \
                        /    |    \
                       v     v     v
                  MongoDB PostgreSQL S3
                  shiphub    Sellers  Private
                            Carriers  PDF Storage
                       |
                       | OrderReadyForShipment
                       | (Amazon SQS)
                       v
                  Tracking Service
                    (Port 3001)
                       |
                       v
              MongoDB: shiphub_tracking

              Carrier Tracking Events
                       |
                       v
                Amazon SQS Queue
                       |
                       v
              Carrier Tracking Worker

                       |
                       v
                 Mock Carrier API
```

### Main Components

**Frontend**

- Displays application pages and forms.
- Sends REST and GraphQL requests.
- Handles login, logout, and protected routes.
- Displays orders, sellers, carriers, rates, labels, manifests, and tracking events.
- Shows loading and error messages.

**Backend API**

- Handles incoming REST and GraphQL requests.
- Validates request data.
- Performs authentication and authorization.
- Calls business logic and database operations.
- Handles errors and external service failures.

**Authentication Middleware**

- Reads Bearer JWT tokens.
- Verifies token signatures and expiration.
- Checks the required role and seller identity.
- Confirms the seller account is active.

**MongoDB**

Stores order, shipment, manifest, and tracking-related information.

**PostgreSQL**

Stores seller, carrier, and seller-carrier relationship information.

**Mock Carrier API**

Provides mock shipping rates, shipment-related functionality, and tracking event delivery.

**Tracking Service**

- Runs as a separate Node.js service on port 3001.
- Uses its own logical MongoDB database named `shiphub_tracking`.
- Consumes order-related events from Amazon SQS.
- Records received events and their processing information.
- Exposes a health endpoint.

**Amazon SQS**

- Provides asynchronous communication between application services.
- Stores messages until a consumer receives and processes them.
- Separates event publishing from event consumption.

**Amazon S3**

- Stores generated shipping label and manifest PDF files.
- Uses a private bucket rather than public file access.
- Provides temporary signed URLs for authorized downloads.

**Socket.IO**

- Sends realtime shipment status updates to authenticated sellers.
- Uses seller-specific rooms to prevent cross-seller notifications.
---

## 4. Database Responsibilities

ShipHub uses two databases because different types of information have different storage requirements.

### MongoDB

MongoDB stores application data related to order and shipment processing.

Main records include:

- Orders.
- Delivery addresses.
- Package information.
- Selected shipping rates.
- Shipments.
- Shipping label references.
- Tracking numbers.
- Shipment status history.
- Manifests.
- Tracking events and their processing information.

Mongoose models are used to define and interact with MongoDB documents.

### PostgreSQL

PostgreSQL stores structured relational information.

Main records include:

- Sellers.
- Carriers.
- Seller-carrier relationships.

PostgreSQL uses primary keys, foreign keys, and relational queries to maintain data consistency.

### Resource Mapping

| Resource | Storage |
|---|---|
| Sellers | PostgreSQL |
| Carriers | PostgreSQL |
| Seller-carrier relationships | PostgreSQL |
| Orders | Order Service MongoDB |
| Shipments | MongoDB |
| Manifests | MongoDB |
| Carrier tracking events | MongoDB |
| Received order events | Tracking Service MongoDB |
| Shipping label PDFs | Private Amazon S3 bucket |
| Manifest PDFs | Private Amazon S3 bucket |

The backend service layer coordinates operations between the two databases when required.
### Tracking MongoDB Database

The Tracking Service uses a separate logical MongoDB database:

`shiphub_tracking`

It runs on the same MongoDB server but uses a different database name from the Order Service.

This separation helps keep tracking-related service data independent from order data.

The Tracking Service does not directly update the Order Service's MongoDB records.

Services communicate through events, and each service remains responsible for its own data.

### Object Storage – Amazon S3

Shipping label and manifest PDF files are stored in a private Amazon S3 bucket.

MongoDB stores the corresponding S3 object keys rather than the PDF file contents.

For example:

`labels/<shipment-id>.pdf`

The backend generates a temporary signed URL when an authorized seller requests a document.

Signed URLs expire after five minutes in the current implementation.
---

## 5. Prerequisites

Install the following before running ShipHub:

- Node.js 22 or later.
- npm.
- Docker.
- Docker Compose.
- Git.

Check the installed versions:

```bash
node --version
npm --version
docker --version
docker compose version
git --version
```

---

## 6. Environment Configuration

ShipHub uses environment variables to configure application services.

### Configuration Files

| File | Purpose |
|---|---|
| `shiphub-backend/.env` | Backend credentials and configuration |
| `shiphub-backend/.env.example` | Backend configuration template |
| `shiphub-frontend/.env` | Frontend API configuration |
| `shiphub-frontend/.env.example` | Frontend configuration template |
| `CONFIGURATION.md` | Detailed configuration documentation |

### Setup

From the project root:

```bash
cp shiphub-backend/.env.example shiphub-backend/.env
cp shiphub-frontend/.env.example shiphub-frontend/.env
```

Update the backend environment file with the appropriate local configuration.

Example configuration values:

```env
CARRIER_API_URL=http://carrier-api:4000
CARRIER_API_TIMEOUT_MS=2500

MOCK_CARRIER_FAIL=false
MOCK_CARRIER_DELAY_MS=0

SHIPHUB_WEBHOOK_URL=http://tracking-service:3001/webhooks/carrier
CARRIER_WEBHOOK_SECRET=your-configured-secret

JWT_SECRET=your-strong-random-secret
JWT_EXPIRES_IN=1h
```

These are example values, not production credentials. Use the variable names and database settings specified in the project's `.env.example` and `CONFIGURATION.md`.

### Security Practices

- Actual `.env` files must not be committed to Git.
- `.env.example` files must contain placeholders, not real credentials.
- JWT signing secrets must be strong and private.
- Webhook secrets must be private.
- Database credentials must not be exposed.
- Frontend `VITE_` environment variables are public and must never contain secrets.
- Docker `.dockerignore` files should prevent environment files from being copied into images.
- Production environments should use separate credentials and secure secret management.
- Rotate any secret that has been exposed.

**Important:** Never add actual seller or admin passwords to this README.

For detailed environment variables and Docker networking information, see [CONFIGURATION.md](CONFIGURATION.md).

---

## 7. Running the Application

### 7.1 Start Backend and Database Services

Navigate to the backend directory:

```bash
cd shiphub-backend
```

Build and start the Docker services:

```bash
docker compose up --build -d
```

The Compose environment starts the required services:

| Service | Purpose |
|---|---|
| `backend` | ShipHub backend API |
| `carrier-api` | Mock carrier service |
| `postgres` | PostgreSQL database |
| `mongodb` | MongoDB database |

### 7.2 Verify Running Containers

```bash
docker compose ps
```

View logs:

```bash
docker compose logs -f
```

View specific service logs:

```bash
docker compose logs --tail=50 backend carrier-api
```

### 7.3 Start the Frontend

Open another terminal:

```bash
cd shiphub-frontend
npm install
npm run dev
```

Open the frontend:

```text
http://localhost:5173
```

### 7.4 API URLs

| Service | URL |
|---|---|
| Frontend | `http://localhost:5173` |
| Backend REST API | `http://localhost:3000` |
| GraphQL API | `http://localhost:3000/graphql` |
| Carrier mock API | `http://localhost:4000` |

The carrier service is accessed internally by the backend using the Docker service name `carrier-api`.

### 7.5 Stop the Services

```bash
docker compose down
```

Docker volumes preserve database data when containers are stopped and removed.

**Warning:** Do not use `docker compose down -v` unless you intentionally want to delete the associated database volumes and their data.

The PostgreSQL initialization script runs automatically when PostgreSQL starts with a fresh, empty data volume. Existing database volumes are not automatically reinitialized.

---

## 8. REST API

ShipHub provides REST endpoints through Express.

The REST API handles order, seller, and carrier operations, as well as carrier webhook requests.

### 8.1 Order Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/orders` | Create an order |
| GET | `/orders` | Retrieve orders |
| GET | `/orders/:id` | Retrieve an individual order |
| PATCH | `/orders/:id` | Update an order |

Order creation supports an idempotency key to prevent duplicate order creation when a client retries a request.

Example:

```http
POST /orders
Authorization: Bearer <JWT_TOKEN>
Idempotency-Key: <UNIQUE_KEY>
Content-Type: application/json
```

Example request body:

```json
{
  "customer": {
    "name": "Sample Customer",
    "email": "customer@example.com"
  },
  "product": "Sample Product"
}
```

The actual request fields must follow the backend's order validation schema.

Orders can also be filtered and paginated:

```text
GET /orders?status=PENDING
GET /orders?page=1&limit=10
```

Protected order operations validate the authenticated seller's ownership.

### 8.2 Seller Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/sellers` | Create a seller |
| GET | `/sellers` | Retrieve sellers |
| GET | `/sellers/:id` | Retrieve an individual seller |
| PUT | `/sellers/:id` | Update a seller |
| DELETE | `/sellers/:id` | Delete a seller |

Seller management access is subject to the application's role and authorization checks.

### 8.3 Carrier Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/carriers` | Create a carrier |
| GET | `/carriers` | Retrieve carriers |
| GET | `/carriers/:id` | Retrieve an individual carrier |
| PUT | `/carriers/:id` | Update a carrier |
| DELETE | `/carriers/:id` | Delete a carrier |

### 8.4 Webhook Endpoint

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/webhooks/carrier` | Receive carrier tracking events |

Webhook requests are authenticated using the configured shared secret.

---

## 9. GraphQL API

ShipHub uses Apollo Server to provide GraphQL operations.

GraphQL endpoint:

```text
http://localhost:3000/graphql
```

The GraphQL layer uses resolvers to call backend services and retrieve or update data in MongoDB and PostgreSQL.

Protected operations require an appropriate Bearer JWT.

### Main GraphQL Types

- `Order`
- `Seller`
- `Carrier`
- `ShippingAddress`
- `PackageDetails`
- `SelectedShippingRate`
- `OrderPage`
- `Shipment`
- `Manifest`
- `OrderStatus`
- `ShipmentStatus`

### Main Queries

| Query | Purpose |
|---|---|
| `orders` | Retrieve orders |
| `order` | Retrieve an individual order |
| `sellers` | Retrieve sellers |
| `seller` | Retrieve an individual seller |
| `carriers` | Retrieve carriers |
| `carrier` | Retrieve an individual carrier |
| `shippingRates` | Retrieve available shipping rates |
| `trackingEvents` | Retrieve tracking events |

Example:

```graphql
query {
  orders {
    id
    status
  }
}
```

### Main Mutations

| Mutation | Purpose |
|---|---|
| `createOrder` | Create an order |
| `updateOrder` | Update an order |
| `selectShippingRate` | Select a shipping service |
| `generateShippingLabel` | Generate a shipping label |
| `updateShipmentStatus` | Update shipment status |
| `createManifest` | Create a manifest |

### Error Handling

GraphQL operations handle:

- Invalid input.
- Invalid IDs.
- Missing records.
- Unauthenticated requests.
- Unauthorized seller access.
- Invalid shipment status transitions.
- Database and service failures.

REST and GraphQL use the same underlying business data and service logic where applicable.

---

## 10. Day 12 – Carrier Integration and Rate Shopping

### 10.1 Overview

Carrier integration allows ShipHub to communicate with an external shipping service to retrieve available shipping rates.

ShipHub uses a separate mock carrier API to simulate carrier functionality.

The mock carrier application is maintained in:

```text
shiphub-carrier-mock/
```

It is a separate Node.js and Express application.

### 10.2 Mock Carrier API

The mock carrier exposes:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Check carrier service health |
| POST | `/api/rates` | Retrieve shipping rates |

The rate request contains information such as:

- Pickup city and pincode.
- Delivery city and pincode.
- Package weight.
- Package dimensions.
- Eligible carrier codes.

The response contains available carrier services, prices, currency, and estimated delivery times.

### 10.3 Rate Shopping Flow

```text
Seller Opens an Order
        |
        v
Frontend Requests Shipping Rates
        |
        v
Backend Retrieves Order Details
        |
        v
Backend Retrieves Seller Pickup Details
        |
        v
Backend Calls Mock Carrier API
        |
        v
Mock Carrier Returns Available Rates
        |
        v
Backend Processes the Rates
        |
        v
Frontend Displays Rate Options
        |
        v
Seller Selects a Shipping Service
        |
        v
Backend Validates and Stores Selection
```

### 10.4 Backend Rate Processing

The backend:

1. Retrieves the order from MongoDB.
2. Retrieves seller pickup information from PostgreSQL.
3. Reads delivery address and package details.
4. Identifies eligible active carriers.
5. Calls the mock carrier API.
6. Processes the returned rates.
7. Sends available options to the frontend.

### 10.5 Selecting a Shipping Rate

The frontend uses the `selectShippingRate` GraphQL mutation.

The backend revalidates the available rates before accepting the selection. This prevents clients from submitting arbitrary prices or unavailable services.

The selected shipping service and related information are stored with the order.

### 10.6 Error Handling

The integration handles:

- Invalid package details.
- Missing order information.
- No available shipping rates.
- Carrier service failures.
- Carrier request timeouts.
- Invalid rate selection.

### 10.7 Docker Integration

The mock carrier runs as a separate Docker Compose service.

The backend communicates with it using:

```text
http://carrier-api:4000
```

Docker service names are used for internal container-to-container communication.

---

## 11. Day 13 – Shipping Labels and Shipment Fulfilment

### 11.1 Overview

After selecting a shipping service, the seller can generate a shipping label.

A shipping label contains shipment information required for fulfilment and tracking.

### 11.2 Important Concepts

| Concept | Meaning |
|---|---|
| Order | Customer's purchase or shipping request |
| Shipment | The physical parcel being shipped |
| Shipping label | Document containing shipment and carrier information |
| Tracking number | Reference used to track the parcel |
| Manifest | Record grouping shipments for carrier handover |

An order represents what the customer purchased or requested. A shipment represents the parcel being processed for delivery.

### 11.3 Shipment Status Lifecycle

ShipHub uses the following shipment statuses:

- `PENDING`
- `LABEL_CREATED`
- `LABEL_FAILED`
- `MANIFESTED`
- `PICKED_UP`
- `IN_TRANSIT`
- `DELIVERED`
- `CANCELLED`

The main valid transition flow is:

```text
PENDING
   |
   +------> LABEL_CREATED
   |             |
   |             v
   |         MANIFESTED
   |             |
   |             v
   |         PICKED_UP
   |             |
   |             v
   |         IN_TRANSIT
   |             |
   |             v
   |         DELIVERED
   |
   +------> LABEL_FAILED
   |             |
   |             +------> LABEL_CREATED
   |
   +------> CANCELLED
```

Other valid transitions are controlled by the backend state-transition rules.

Invalid transitions are rejected.

### 11.4 Order Status Mapping

Shipment status changes are reflected in the associated order.

| Shipment Status | Order Status |
|---|---|
| PENDING | PENDING |
| LABEL_CREATED | PROCESSING |
| LABEL_FAILED | PROCESSING |
| MANIFESTED | PROCESSING |
| PICKED_UP | SHIPPED |
| IN_TRANSIT | SHIPPED |
| DELIVERED | DELIVERED |
| CANCELLED | CANCELLED |

### 11.5 Shipping Label Generation

The frontend calls the `generateShippingLabel` GraphQL mutation.

The backend:

1. Retrieves the order.
2. Checks the selected shipping service.
3. Communicates with the carrier integration.
4. Generates shipment and tracking information.
5. Stores the shipment in MongoDB.
6. Updates the order's shipping information.
7. Returns the shipment details.

Duplicate label requests are handled to prevent unnecessary duplicate shipments.

### 11.6 Shipment Status Updates

The `updateShipmentStatus` mutation updates a shipment's status.

The backend:

- Retrieves the shipment.
- Checks the current status.
- Validates the requested transition.
- Updates shipment information.
- Records status history.
- Synchronizes the associated order status.

Invalid or reverse transitions are rejected.

### 11.7 Manifest Creation

A manifest groups shipments for carrier handover.

The `createManifest` mutation records information such as:

- Manifest reference.
- Carrier information.
- Associated shipments.
- Shipment count.
- Tracking numbers.
- Creation timestamp.

Associated shipments are updated to `MANIFESTED` when the operation succeeds.

### 11.8 Persistence and Verification

Shipment and manifest information is stored in MongoDB.

The application was tested by restarting the backend and retrieving the records again to verify persistence.

---

## 12. Day 14 – Tracking Webhooks and Reliability

### 12.1 Overview

ShipHub uses webhooks to receive shipment tracking updates from the mock carrier.

A webhook allows the carrier to notify ShipHub when a shipment's status changes, instead of requiring ShipHub to repeatedly request tracking information.

### 12.2 API Requests vs Webhooks

| API Request | Webhook |
|---|---|
| ShipHub sends a request to another service | Carrier sends an event to ShipHub |
| Used to request information or perform an operation | Used to notify ShipHub about an event |
| Usually initiated by the frontend or backend workflow | Initiated by the external service |

### 12.3 Tracking Event Types

The mock carrier sends events such as:

- `PICKED_UP`
- `IN_TRANSIT`
- `DELIVERED`

Example event structure:

```json
{
  "eventId": "sample-event-id",
  "shipmentId": "sample-shipment-id",
  "trackingNumber": "sample-tracking-number",
  "carrierCode": "SAMPLE_CARRIER",
  "eventType": "PICKED_UP",
  "timestamp": "2026-12-07T10:00:00.000Z"
}
```

This is an illustrative payload. The actual request must follow the backend webhook validation schema.

### 12.4 Webhook Processing Flow

```text
Mock Carrier or Real Carrier Sends Tracking Event
                 |
                 v
       POST /webhooks/carrier/:carrier
                 |
                 v
       Verify HMAC Signature
                 |
                 v
          Validate Event Data
                 |
                 v
         Publish Event to SQS
                 |
                 v
       Carrier Tracking Worker
                 |
                 v
        Update Shipment and Order
                 |
                 v
      Notify Seller and Publish Projection
```

### 12.5 Webhook Authentication

The webhook endpoint is:

```http
POST /webhooks/carrier/:carrier
```

The carrier signs the exact JSON request body with the configured shared secret and sends:

```http
x-webhook-signature: sha256=<hex digest>
```

The Tracking Service:

- Verifies the HMAC over the raw request bytes using timing-safe comparison.
- Rejects invalid webhook requests.
- Validates the tracking event before processing it.
- Publishes valid events to the carrier tracking SQS queue and returns `202 Accepted`.

### 12.6 Tracking Event Persistence

Tracking events are stored in MongoDB.

The tracking event model includes information such as:

- Event ID.
- Carrier code.
- Shipment ID.
- Tracking number.
- Event type.
- Timestamp.
- Processing status.
- Number of attempts.
- Last error.
- Ignored reason.
- Received and processed timestamps.

Processing statuses include:

- `RECEIVED`
- `PROCESSING`
- `PROCESSED`
- `IGNORED`
- `FAILED`

### 12.7 Duplicate Event Prevention

Each tracking event has a unique event identifier.

The backend checks whether the event has already been processed.

If the same event is received again, it is not applied a second time.

This prevents duplicate shipment status updates and duplicate tracking history entries.

### 12.8 Invalid Tracking Events

The backend validates the event before applying it.

Examples include:

- Missing event information.
- Invalid event type.
- Invalid timestamp.
- Unknown shipment.
- Incorrect tracking number.
- Invalid shipment status transition.
- Duplicate event ID.

Invalid or out-of-order events are handled without incorrectly changing shipment status.

### 12.9 Carrier Tracking Events After Manifest

Creating a manifest only records that the shipment is manifested. It does not create a pickup or tracking update. The mock or real carrier sends each later event separately to the carrier-specific webhook:

```text
POST /webhooks/carrier/:carrier
```

For the local demo, submit an event to the mock carrier's `POST /api/tracking-events` endpoint when you want to simulate a carrier update. The mock forwards that event to the webhook. It does not run a timer or generate events just because a manifest was created.

The currently supported carrier tracking lifecycle is:

```text
PICKED_UP
    |
    v
IN_TRANSIT
    |
    v
DELIVERED
```

The carrier event is sent only when a carrier reports it (or when you explicitly submit it to the local mock). The Tracking Service verifies the HMAC and validates the event, then publishes it to the carrier tracking SQS queue. The worker sends a `ShipmentStatusChanged` event to the Order Service over its authenticated internal endpoint. The Order Service validates the transition and updates shipment status/history in MongoDB. It publishes the resulting projection to the separate order-to-tracking queue; the Tracking Service updates its `OrderStatusView` and OpenSearch index, and the seller dashboard receives live status updates over Socket.IO.

### 12.10 Webhook Retry Mechanism

Webhook delivery can fail because the backend is unavailable or temporarily unable to process a request.

The mock carrier retries eligible failures using exponential backoff.

| Attempt | Retry Delay |
|---|---:|
| 1 | 1 second |
| 2 | 2 seconds |
| 3 | 4 seconds |
| 4 | 8 seconds |
| 5 | Final attempt |

The maximum number of delivery attempts is five.

Network errors, server errors, and HTTP 429 responses are eligible for retry. Other client errors are not automatically retried.

The delivery request also uses a configured timeout.

### 12.11 Circuit Breaker

The circuit breaker prevents repeated delivery attempts when the backend is consistently unavailable.

It uses three states:

| State | Meaning |
|---|---|
| CLOSED | Requests are allowed normally |
| OPEN | Requests are temporarily blocked |
| HALF_OPEN | A recovery request is allowed to test the backend |

Configuration used:

| Setting | Value |
|---|---|
| Failure threshold | 3 failed delivery batches |
| Open duration | 15 seconds |
| Normal delivery attempts | Maximum 5 |
| Recovery test | 1 probe request |

### Circuit Breaker Flow

```text
       CLOSED
          |
          v
   Repeated Failures
          |
          v
         OPEN
          |
     Wait 15 Seconds
          |
          v
      HALF_OPEN
        /     \
   Success   Failure
      |         |
      v         v
   CLOSED     OPEN
```

A successful recovery request closes the circuit. A failed recovery request opens it again.

### 12.12 Circuit Breaker Monitoring

The mock carrier provides a status endpoint:

```http
GET /api/circuit-breaker
```

A tracking event delivery inspection endpoint is also available:

```http
GET /api/tracking-events/:eventId/delivery
```

The mock carrier keeps its delivery and circuit breaker state in memory. This state resets when the mock carrier service restarts.

### 12.13 Day 14 Verification

The following scenarios were tested:

- Successful webhook delivery.
- Duplicate event prevention.
- Shipment and order status updates.
- Retry behavior when the backend is unavailable.
- Exponential backoff delays.
- Circuit breaker transition from CLOSED to OPEN.
- Recovery after the configured open period.
- Successful recovery probe.
- Automatic tracking event generation.
- Processing of pickup, transit, and delivery events.
- Tracking event persistence and frontend display.

A webhook being accepted and a shipment status transition being applied are separate outcomes. An accepted event can be recorded without changing the shipment when the transition is invalid.

---

## 13. Day 15 – Authentication and Authorization

### 13.1 Overview

Authentication and authorization protect ShipHub resources and ensure that users can access only the operations permitted by their roles.

**Authentication** verifies who the user is.

**Authorization** determines what the authenticated user is allowed to access.

ShipHub uses JWT-based authentication and bcrypt password hashing.

### 13.2 Seller Registration

During registration:

1. The seller submits registration information.
2. The backend validates the required fields.
3. The backend checks whether the account already exists.
4. The password is hashed using bcrypt.
5. Seller information and the password hash are stored.
6. The seller receives the appropriate account role.

Plain-text passwords are not stored.

### 13.3 Seller Login

The login flow is:

```text
Seller Enters Credentials
          |
          v
     Frontend Sends Login
          |
          v
    Backend Finds Seller
          |
          v
    bcrypt Verifies Password
          |
       Success?
       /     \
     Yes      No
      |        |
      v        v
 Generate JWT  Reject Login
      |
      v
 Return Authentication Data
      |
      v
 Frontend Stores Session
```

The backend issues a signed JWT after successful authentication.

### 13.4 JWT Authentication

The frontend sends the token with protected requests:

```http
Authorization: Bearer <JWT_TOKEN>
```

The backend authentication middleware verifies:

- Token signature.
- Token expiration.
- Permitted signing algorithm.
- Required role.
- Seller ID where applicable.
- Active seller account.

Missing, invalid, or expired tokens are rejected.

### 13.5 Seller Ownership Protection

Authentication identifies the logged-in seller. Authorization determines which records that seller can access.

ShipHub checks ownership before allowing access to private resources.

Examples:

- A seller can access their own orders.
- A seller can access shipments belonging to their orders.
- A seller cannot access another seller's private orders.
- A seller cannot access another seller's shipments by changing an ID in a request.
- A seller cannot access another seller's tracking information through protected operations.

The backend uses the authenticated seller identity when performing ownership checks.

This prevents unauthorized resource access and helps protect against broken access control.

### 13.6 Admin and Seller Roles

ShipHub supports role-based access.

- Seller accounts are assigned the seller role.
- Admin authentication uses the admin role.
- Backend authorization determines which operations are available to each role.
- The frontend uses the authentication information to display the appropriate protected application areas.

The backend remains responsible for enforcing permissions. Frontend route protection alone is not sufficient security.

### 13.7 Frontend Authentication

The frontend includes:

- Seller registration.
- Login.
- Session handling.
- Protected application routes.
- Logout.
- Authorization headers for protected requests.
- Redirects when authentication is missing or invalid.

When an HTTP 401 response or GraphQL `UNAUTHENTICATED` error is received, the frontend clears the relevant session and redirects the user to login.

---

## 14. Day 16 – Security Review and Application Hardening

### 14.1 Overview

Day 16 focused on improving application security across the backend and frontend.

The security review considered relevant OWASP security risks, including broken access control, authentication failures, cryptographic failures, injection, and security misconfiguration.

These improvements address selected security concerns; they do not mean the application is fully OWASP compliant.

### 14.2 Input Validation

Frontend validation alone cannot protect an API because clients can send requests directly to the backend.

The backend validates authentication requests before processing them.

Validation includes:

- Required fields.
- Correct data types.
- Valid email format.
- Password length requirements.
- Maximum password byte length for bcrypt compatibility.
- Valid seller information.
- Rejection of unexpected fields.

The application also uses a JSON request body size limit to reduce the risk of excessively large request bodies.

Invalid input is rejected with appropriate error responses.

### 14.3 Authentication and Authorization Checks

JWT verification checks the signature, expiration, permitted signing algorithm, seller role, and seller ID.

The backend rejects:

- Missing tokens.
- Invalid tokens.
- Expired tokens.
- Incorrect roles.
- Invalid seller identities.
- Access to resources owned by another seller.

### 14.4 Password and Secret Management

Passwords are hashed using bcrypt before being stored.

Plain-text passwords are not returned in API responses.

Sensitive configuration values are maintained through environment variables.

Important configuration includes:

- JWT signing secret.
- Database credentials.
- Carrier webhook shared secret.
- Database connection settings.

Actual secrets must not be committed to GitHub.

The project uses `.env`, `.env.example`, and `.gitignore` to separate real configuration from placeholder documentation.

### 14.5 API Rate Limiting

ShipHub uses Express rate limiting to restrict repeated authentication requests.

Login rate-limit configuration:

| Setting | Value |
|---|---|
| Maximum login attempts | 10 |
| Time window | 15 minutes |
| Response after limit | HTTP 429 Too Many Requests |

Seller registration has a separate rate limit.

The webhook endpoint also has a separate request limit.

The login flow is:

```text
Seller Login Request
        |
        v
    Rate Limiter
        |
        v
Within Allowed Limit?
      /     \
    Yes      No
     |        |
     v        v
Authenticate  Return 429
Credentials  Too Many Requests
     |
     v
Login Success or
Invalid Credentials
```

The frontend displays an appropriate error message when the rate limit is reached.

### 14.6 Webhook Security

The carrier sends an HMAC SHA-256 signature in the `x-webhook-signature` header. The Tracking Service verifies the signature against the exact raw request body using `CARRIER_WEBHOOK_SECRET` and a timing-safe comparison. It rejects invalid signatures before publishing anything to SQS.

### 14.7 Secure Error Handling

The backend handles errors without unnecessarily exposing internal implementation details.

Security improvements include:

- Generic messages for unexpected server errors.
- Controlled error logging.
- Handling malformed JSON requests.
- Handling oversized request bodies.
- Handling database and validation errors.
- Avoiding sensitive query strings in request logs.
- Avoiding exposure of internal shipment processing errors.

The application also uses Helmet to configure common HTTP security headers.

### 14.8 Frontend Security Error Handling

The React frontend displays appropriate login errors.

| Situation | Frontend Message |
|---|---|
| Invalid credentials | Invalid email or password |
| Too many login attempts | Too many login attempts. Please try again after 15 minutes. |
| Backend unavailable | Unable to connect to ShipHub. Please try again. |
| Other login failures | Appropriate backend error message |

The frontend does not replace backend security checks. Authentication and authorization are enforced by the backend.

### 14.9 Security Testing and Verification

The following security checks were performed.

**Login rate limiting**

After restarting the backend to reset the in-memory rate limiter:

| Attempt | HTTP Status | Result |
|---|---:|---|
| 1–10 | 401 | Requests reached authentication and invalid credentials were rejected |
| 11–12 | 429 | Further login attempts were blocked |

This confirmed the configured limit of 10 login attempts per 15 minutes.

**JWT verification**
.
- Missing JWT requests were rejected.
- Invalid JWT requests were rejected.
- Expired JWT requests were rejected.

**Seller ownership**

Cross-seller GraphQL tests verified that one seller could not access another seller's:

- Orders.
- Shipments.
- Tracking events.

The cross-seller ownership tests passed.

**Webhook authentication**

Requests with missing or invalid webhook secrets were rejected.

**Frontend build**

The frontend TypeScript compilation and Vite production build completed successfully.

**Backend automated tests**

The latest complete backend test run passed all 117 tests across 11 suites, including MongoDB and PostgreSQL integration tests using dedicated test databases.

Other security checks should be repeated when security-related code or configuration changes.

### 14.10 Day 16 Security Checklist

The following checklist records completion of the Day 16 objectives.

**Task 1: Understand OWASP Top 10**

- [x] Understand the purpose of OWASP.
- [x] Review common web application security risks.
- [x] Understand broken access control.
- [x] Understand injection vulnerabilities.
- [x] Understand security misconfiguration and sensitive data exposure.
- [x] Identify relevant risks in ShipHub.

**Task 2: Review input validation and secure coding**

- [x] Review request bodies, query parameters, and URL parameters.
- [x] Validate required fields, types, formats, and allowed values.
- [x] Reject unexpected input.
- [x] Review database query handling.
- [x] Avoid exposing internal error details.
- [x] Enforce validation in the backend.

**Task 3: Review authentication and authorization**

- [x] Review JWT verification.
- [x] Check protected REST and GraphQL APIs.
- [x] Verify seller ownership checks.
- [x] Test cross-seller access attempts.
- [x] Ensure passwords and secrets are not exposed.

**Task 4: Implement secure secrets management**

- [x] Identify hardcoded credentials and secrets.
- [x] Move sensitive configuration into environment variables.
- [x] Exclude real `.env` files from Git.
- [x] Maintain `.env.example` files with placeholders.
- [x] Avoid exposing secrets in logs or API responses.
- [x] Check tracked files for accidentally committed credentials.

**Task 5: Implement basic API rate limiting**

- [x] Understand rate limiting.
- [x] Identify sensitive endpoints, including seller login.
- [x] Configure request limits and time windows.
- [x] Return an appropriate response when limits are exceeded.
- [x] Test repeated requests.

**Task 6: Perform a security review**

The review covered authentication and JWT verification, seller ownership and authorization, input validation, database query handling, sensitive data exposure, password and secret storage, webhook request handling, API rate limiting, error handling, and configuration.

| Affected area | Risk identified | Fix implemented | Verification |
|---|---|---|---|
| `shiphub-backend/middleware/authMiddleware.js`, protected REST routes | Missing or weak JWT verification could expose protected resources | Verify the Bearer token, signature, expiration, `HS256` algorithm, role, and seller identity | Missing, invalid, and expired token checks rejected |
| `shiphub-backend/server.js`, GraphQL context | GraphQL operations could be performed without consistent authentication or seller checks | Require valid JWT authentication and verify active sellers or configured admin identity | Unauthenticated and invalid GraphQL requests rejected |
| GraphQL resolvers and REST order services | One seller could access another seller's resources | Enforce seller ownership checks for orders, shipments, and tracking events | Cross-seller ownership tests passed |
| `shiphub-backend/controllers/authController.js` | Missing fields, invalid formats, unexpected fields, or oversized passwords could reach authentication or database logic | Validate required fields, types, email format, password length and byte length, and reject unexpected fields | Missing and malformed input tests passed |
| `shiphub-backend/server.js` | Large or malformed JSON bodies and internal errors could be exposed or rejected inconsistently | Set a 1 MB JSON limit, handle malformed JSON and oversized bodies, and return controlled generic errors | Oversized and malformed request handling verified |
| `.gitignore`, backend and frontend `.env.example` | Real secrets could be committed or missing configuration could be unclear | Ignore real `.env` files and document placeholder environment variables | Tracked files contain only `.env.example` placeholders |
| `shiphub-backend/routes/webhookRoutes.js` | An unauthenticated or weakly compared webhook secret could allow forged tracking events | Require the shared secret and compare equal-length values with `timingSafeEqual` | Missing and invalid webhook secrets rejected |
| `shiphub-backend/routes/authRoutes.js` | Repeated login or registration attempts could enable brute force activity | Add separate Express rate limiters to login and registration endpoints | Login limit of 10 attempts per 15 minutes verified |
| `shiphub-backend/server.js` | Security headers and browser connections could use insecure defaults | Disable `x-powered-by`, apply Helmet, and restrict CORS to configured origins and methods | Helmet and CORS configuration reviewed |

**Task 7: Test and document**

- [x] Test missing and invalid inputs.
- [x] Test cross-seller access.
- [x] Test invalid and expired tokens.
- [x] Verify that secrets are not committed.
- [x] Test rate limiting.
- [x] Verify that sensitive information is not exposed.
- [x] Retest existing ShipHub functionality.
- [x] Document identified issues, fixes, and test results.

This completes the security review for the relevant shipped surfaces. It is not a substitute for an independent penetration test or future security testing.

---

## 15. Request Validation and Error Handling

The backend validates incoming requests and handles invalid input.

Examples of validation scenarios include:

- Missing required fields.
- Invalid seller or carrier data types.
- Invalid order IDs.
- Non-existing records.
- Invalid order status.
- Invalid shipment status.
- Invalid shipment status transitions.
- Invalid pagination values.
- Invalid tracking URL.
- Duplicate idempotency keys.
- Malformed JSON request bodies.
- Carrier API failures.
- Carrier API timeouts.
- Invalid webhook authentication.
- Invalid tracking event information.
- Unknown shipment tracking events.
- Missing authentication tokens.
- Invalid or expired authentication tokens.
- Unauthorized seller access.
- Database connection failures.

Appropriate HTTP status codes and GraphQL errors are returned for validation errors, authentication failures, authorization failures, conflicts, missing resources, and service availability errors.

---

## 16. Database Schema

### 16.1 PostgreSQL Tables

The PostgreSQL database contains three main tables.

**Sellers**

Stores seller information, including:

- Seller code.
- Name.
- Contact email.
- City.
- Pickup pincode.
- Active status.

**Carriers**

Stores carrier information, including:

- Carrier code.
- Name.
- Tracking URL template.
- Active status.

**Seller_Carriers**

Maintains relationships between sellers and carriers using foreign keys.

### 16.2 SQL Schema File

The schema is available at:

```text
shiphub-backend/database/schema.sql
```

It includes:

- CREATE TABLE statements.
- Primary key constraints.
- Foreign key constraints.
- Sample INSERT statements.
- SQL JOIN queries.
- SQL GROUP BY queries.

### 16.3 MongoDB Models

MongoDB stores:

- Orders.
- Shipments.
- Manifests.
- Tracking events.

Mongoose models define the document structures and database operations.

---

## 17. Database Verification

After performing API requests, verify that records are stored correctly.

### 17.1 MongoDB

Connect to MongoDB:

```bash
docker compose exec mongodb mongosh
```

Select the database:

```javascript
use shiphub
show collections
```

Inspect orders:

```javascript
db.orders.find().pretty()
```

Inspect shipments:

```javascript
db.shipments.find().pretty()
```

Inspect manifests:

```javascript
db.manifests.find().pretty()
```

Inspect tracking events:

```javascript
db.trackingevents.find().pretty()
```

The exact collection names depend on the Mongoose model configuration.

### 17.2 PostgreSQL

Connect to PostgreSQL:

```bash
docker compose exec postgres psql -U shiphub -d shiphub
```

Verify seller records:

```sql
SELECT * FROM sellers;
```

Verify carrier records:

```sql
SELECT * FROM carriers;
```

Verify seller-carrier relationships:

```sql
SELECT * FROM seller_carriers;
```

Exit PostgreSQL:

```text
\q
```

---

## 18. Testing

The backend includes automated API and database integration tests.

Additional application workflows were verified through REST requests, GraphQL operations, webhook requests, and Docker Compose testing.

### 18.1 Start the Test Environment

Navigate to the backend folder:

```bash
cd shiphub-backend
```

Start the backend and databases using the test Docker Compose override:

```bash
docker compose -f docker-compose.yaml -f docker-compose.test.yaml up -d
```

Check the containers:

```bash
docker compose -f docker-compose.yaml -f docker-compose.test.yaml ps
```

The test configuration exposes database ports only on localhost:

| Database | Host |
|---|---|
| MongoDB | `127.0.0.1:27017` |
| PostgreSQL | `127.0.0.1:5433` |

### 18.2 Prepare the PostgreSQL Test Database

Create the test database once:

```bash
docker compose exec postgres psql -U shiphub -d postgres -c "CREATE DATABASE shiphub_test;"
```

Initialize its tables and sample data:

```bash
docker compose exec -T postgres psql -U shiphub -d shiphub_test < database/schema.sql
```

The PostgreSQL tests use `shiphub_test`, keeping test data separate from the main `shiphub` database.

These initial setup commands need to be performed only when preparing the test database for the first time.

### 18.3 Run the Backend Test Suite

The latest complete backend test run was executed using the test Docker Compose configuration.

```bash
docker compose -f docker-compose.yaml -f docker-compose.test.yaml up -d

npm test
```

Verified result:

- Test suites: 12 passed, 12 total.
- Tests: 141 passed, 141 total.
- Failed tests: 0.

The test environment exposes MongoDB on `127.0.0.1:27017` and PostgreSQL on `127.0.0.1:5433` for local test execution.

### 18.4 Test Types and Automated Test Coverage

**Test Pyramid**

- **Unit Testing:** Tests individual business logic and services independently using mocked dependencies.
- **Integration Testing:** Tests how application components work together, including APIs, databases and external services.
- **End-to-End Testing:** Tests complete business workflows from beginning to end. Covered separately in Day 20.

**Automated Test Cases and Their Purpose**

| Test File | Purpose |
|---|---|
| `orderService.test.js` | Order creation, validation, idempotency, updates and shipping-rate selection |
| `shipmentService.test.js` | Label generation, shipment updates, status transitions and manifest validation |
| `shipmentStateMachine.test.js` | Valid and invalid shipment status transitions |
| `carrierRateService.test.js` | Rate retrieval, timeout, carrier failures and invalid responses |
| `webhook.test.js` | Webhook processing, duplicate events and retry handling |
| `order.test.js` | MongoDB order persistence, retrieval, validation and seller ownership |
| `seller.test.js` | PostgreSQL seller database operations |
| `carrier.test.js` | PostgreSQL carrier database operations |
| `auth.test.js` | Login, password verification and JWT validation |
| `graphqlOwnership.test.js` | Cross-seller GraphQL access restrictions |
| `webhookAuth.test.js` | Webhook authentication and HTTP request handling |

Tests cover successful operations, invalid input, missing records, duplicate requests, database operations, authentication failures and external service failures.

### 18.5 Additional Application Verification

**Day 13 – Shipment fulfilment**

- Label generation.
- Duplicate label request protection.
- Manifest creation.
- Valid and invalid shipment status transitions.
- Order status synchronization.
- Persistence after backend restart.

**Day 14 – Tracking and reliability**

- Successful tracking webhook delivery.
- Duplicate tracking event handling.
- Webhook retry behavior.
- Exponential backoff.
- Circuit breaker state changes.
- Circuit breaker recovery.
- Automatic tracking event generation and processing.

**Day 15 – Authentication and authorization**

- Seller registration and login.
- Password verification.
- JWT validation.
- Protected API access.
- Seller ownership checks.

**Day 16 – Security**

- Login rate limiting.
- Missing, invalid, and expired JWT rejection.
- Cross-seller resource access protection.
- Invalid webhook-secret rejection.
- Frontend production build.

### 18.6 Verified Results

The following results were confirmed during the project verification:

| Verification | Result |
|---|---|
| Backend automated tests | 117 passed across 11 suites; 0 failed |
| Missing, invalid, and expired JWT checks | Passed |
| Cross-seller GraphQL ownership tests | Passed |
| Login rate limiting | Passed |
| Frontend TypeScript compilation | Passed |
| Frontend Vite production build | Passed |
| Tracking and circuit breaker workflows | Tested |

---


### 18.7 Day 20 – End-to-End Testing

**Objective:** Verify that important ShipHub business workflows work correctly from beginning to end.

#### Types of Testing

- **Unit testing:** Tests an individual function or component independently.
- **Integration testing:** Tests whether multiple modules or services work together correctly.
- **End-to-end (E2E) testing:** Tests a complete business workflow across the application and its dependencies.

#### Main ShipHub Workflow

The main workflow tested is:

**Order Creation → Shipping-Rate Retrieval → Carrier Selection → Label Generation → Shipment Tracking**

The E2E test starts the backend and mock carrier service and uses the test databases. It verifies that data created at each stage is correctly used by the next stage.

#### E2E Scenarios Covered

- Create an order and verify its details.
- Reject invalid order details.
- Retrieve available shipping rates.
- Handle cases where no carrier rates are available.
- Handle carrier API unavailability.
- Select an available shipping rate.
- Handle shipping label generation failure.
- Retry label generation successfully.
- Create a manifest.
- Process tracking events and reject duplicate event processing.
- Verify separately submitted carrier events through delivery.
- Verify the final shipment and order statuses.

#### Test Isolation and Repeatability

- Uses dedicated test databases.
- Starts a separate backend and mock carrier for the E2E test.
- Creates unique test records.
- Removes only records created by the test during cleanup.
- Does not depend on manually created records or modify the development database.

#### Running the Tests

Run regular backend tests:

```bash
PG_HOST=127.0.0.1 PG_PORT=5433 PG_DATABASE=shiphub_test npm test -- --runInBand
```

Run the E2E shipping workflow test:

```bash
npm run test:e2e
```

#### Verified Day 20 Results

| Test Type | Result |
|---|---|
| Regular backend tests | 117 passed across 11 suites |
| E2E shipping workflow | 1 passed |
| Complete workflow through delivery | Passed |
| Failure scenarios | Passed |
| Final order and shipment status verification | Passed |

The E2E test uses the actual backend application and database operations with a separate mock carrier service rather than mocking the entire application.

## 19. Frontend Production Build

Navigate to the frontend folder:

```bash
cd shiphub-frontend
```

Run the production build:

```bash
npm run build
```

The frontend uses TypeScript compilation and Vite to generate the production build.

The frontend displays data received from the backend, while the backend handles API requests, authentication, authorization, and database operations.

### 19.1 Frontend Features

The frontend includes:

- Seller registration and login.
- Protected application routes.
- Logout.
- Seller and carrier management pages.
- Order creation.
- Order listing.
- Individual order details.
- Loading messages while fetching data.
- Error messages when API requests fail.
- Handling for routes that do not exist.
- Shipping rate comparison.
- Shipping service selection.
- Shipping label generation and viewing.
- Shipment and manifest information.
- Carrier tracking events.
- Authentication and authorization error handling.

## 21. Day 22 – CI Pipeline and Migration/Rollback Concepts

### Objective

Configure an automated CI pipeline for ShipHub to validate code quality, builds, tests, and database migrations.

### 21.1 Continuous Integration (CI) and Continuous Deployment (CD)

- **Continuous Integration (CI):** Automatically checks code whenever changes are pushed or a pull request is created.
- **Continuous Deployment (CD):** Automates releasing and deploying validated application changes.

ShipHub currently implements a CI pipeline using GitHub Actions.

### 21.2 GitHub Actions CI Pipeline

Workflow file: `.github/workflows/ci.yml`

The pipeline runs automatically on:
- Push events.
- Pull request events.

The pipeline includes these stages:

1. Checkout the repository.
2. Set up Node.js 22.
3. Install backend, frontend, and carrier mock dependencies.
4. Initialize the PostgreSQL test database schema.
5. Run backend and frontend lint checks.
6. Build the frontend for production.
7. Run carrier mock tests.
8. Run backend unit and integration tests.
9. Run end-to-end shipping workflow tests.
10. Create an isolated migration test database.
11. Execute and validate the database migration twice.

If a required step fails, GitHub Actions marks the workflow as failed.

### 21.3 Environment Variables and Secrets

The CI pipeline uses environment variables for database connections and application configuration.

Examples:
- `MONGO_URI`
- `PG_HOST`
- `PG_PORT`
- `PG_DATABASE`
- `PG_USER`
- `PG_PASSWORD`
- `JWT_SECRET`
- `CARRIER_WEBHOOK_SECRET`
- `CARRIER_API_URL`

The workflow uses test-only credentials. Real production credentials must not be committed to Git and should be stored securely using GitHub Secrets when needed.

### 21.4 Database Migration

A database migration changes the database schema when application requirements change.

ShipHub includes the migration:

`shiphub-backend/migrations/add-seller-password.js`

It adds the `password_hash` column to the `sellers` table.

The migration uses:

`ADD COLUMN IF NOT EXISTS`

This makes the migration idempotent, meaning it can be executed more than once without failing because the column already exists.

Migration command:

```bash
npm run migrate:seller-password
```

The CI pipeline creates a separate migration test database, runs the migration twice, and verifies that the `password_hash` column exists with the expected data type.

### 21.5 Forward Migration and Rollback Strategy

- **Forward migration:** Applies a database schema change, such as adding a new column.
- **Rollback:** Reverts an application deployment or database change when a problem occurs.

For the seller password migration, the `password_hash` column is an additive and backward-compatible change.

If a deployment fails after this migration:
1. Roll back the application to the previous stable version.
2. Keep the newly added database column.
3. Investigate and fix the application issue.
4. Deploy the corrected application version.

The column should not be dropped automatically because it may contain password hashes.

This approach avoids unnecessary data loss during deployment rollback.

### 21.6 Verified Local Results

| Verification | Result |
|---|---|
| Backend lint | Passed |
| Frontend lint | Passed |
| Frontend production build | Passed |
| Carrier mock tests | 4 passed |
| Backend unit and integration tests | 120 passed across 11 suites |
| End-to-end shipping workflow | 1 passed |
| Forward migration | Passed |
| Migration executed twice | Passed |
| Migration column verification | Passed |
| Git whitespace check | Passed |

The local checks passed. The hosted GitHub Actions execution remains to be verified.

## 22. Day 23 – Carrier Events on Real AWS Infrastructure (SQS and IAM)

### 22.1 Objective

Decouple carrier tracking-event processing from the webhook request by using a real AWS SQS queue and a separate background worker.

The webhook validates incoming events and publishes them to SQS. The worker consumes messages asynchronously, processes tracking events, updates shipment status and deletes messages after successful processing.

### 22.2 AWS Resources

The following AWS resources were configured in the sandbox account.

| Resource | Configuration |
|---|---|
| AWS Region | `ap-south-2` |
| Main SQS Queue | `shiphub-dev-carrier-tracking-events` |
| Dead Letter Queue | `shiphub-dev-carrier-tracking-dlq` |
| Visibility Timeout | 60 seconds |
| Message Retention | 4 days |
| Long Polling | 20 seconds |
| Maximum Receive Count | 3 |
| Server-Side Encryption | SSE-SQS |

**Main Queue URL:**

`https://sqs.ap-south-2/<AWS_ACCOUNT_ID>/shiphub-dev-carrier-tracking-events`

**Main Queue ARN:**

`arn:aws:sqs:ap-south-2:<AWS_ACCOUNT_ID>:shiphub-dev-carrier-tracking-events`

**DLQ ARN:**

`arn:aws:sqs:ap-south-2:<AWS_ACCOUNT_ID>:shiphub-dev-carrier-tracking-dlq`

Messages that repeatedly fail processing are automatically moved to the DLQ after the configured maximum receive count.

### 22.3 IAM Permissions and Security

A dedicated IAM application user named `shiphub-sqs-app` was created for the ShipHub application.

The identity policy `ShipHubCarrierTrackingSQSAccess` grants only the following permissions on the main tracking queue:

- `sqs:SendMessage`
- `sqs:ReceiveMessage`
- `sqs:DeleteMessage`
- `sqs:GetQueueAttributes`

The policy restricts access to the main queue ARN instead of using wildcard resources.

The application user does not have permission to access the DLQ.

**IAM verification:**

An attempt to receive messages from the DLQ using `shiphub-sqs-app` returned `AccessDenied`. This verified that access outside the application's permitted resource is refused.

MFA was enabled on the AWS sandbox login user.

### 22.4 Environment Configuration

AWS configuration is supplied through environment variables rather than hardcoded credentials.

Required variables:

| Variable | Purpose |
|---|---|
| `AWS_REGION` | AWS sandbox region |
| `AWS_ACCESS_KEY_ID` | IAM application access key |
| `AWS_SECRET_ACCESS_KEY` | IAM application secret key |
| `SQS_QUEUE_URL` | Main SQS queue URL |

The AWS SDK uses these environment variables to authenticate and communicate with SQS.

Actual credentials and secrets must never be committed to Git or copied into the README.

The `.env` file is excluded through `.gitignore` and `.dockerignore`. The `.env.example` file can contain variable names and placeholder values only.

### 22.5 Webhook-to-SQS Processing Flow

1. The carrier sends a tracking webhook to the ShipHub backend.
2. The webhook verifies the shared secret and validates the event payload.
3. The backend sends the validated event to the main SQS queue.
4. The webhook responds with HTTP 202 after successful queue submission.
5. The separate carrier tracking worker receives the message.
6. The worker processes the event and updates the shipment in MongoDB.
7. Successfully processed, duplicate or permanently rejected messages are deleted according to the worker's processing rules.
8. Retryable failures are not deleted and are made available for another attempt.
9. Messages exceeding the configured receive count are moved to the DLQ.

### 22.6 Separate Docker Worker

The carrier tracking worker runs as its own Docker Compose service.

Start or rebuild the worker:

```bash
docker compose up -d --build carrier-tracking-worker
```

Check worker status:

```bash
docker compose ps
```

View worker logs:

```bash
docker compose logs -f carrier-tracking-worker
```

The worker connects to MongoDB and polls the SQS queue independently of the backend webhook request.

### 22.7 Logging and Retry Handling

The worker records structured JSON logs for processing outcomes.

Log entries include:

- Timestamp
- Event ID
- Shipment ID
- SQS message ID
- Attempt number
- Processing outcome
- Error details when applicable

The worker records outcomes such as:

- `RECEIVED`
- `PROCESSED`
- `DUPLICATE`
- `IGNORED`
- `REJECTED`
- `RETRY`
- `WORKER_STARTED`

Retryable errors leave the message in the queue for another attempt. The SQS visibility timeout controls when the message becomes available again.

### 22.8 Queue vs SNS Topic

**Amazon SQS Queue:**

SQS stores messages until a consumer receives and processes them. It is useful for decoupling services and distributing work to background workers.

**Amazon SNS Topic:**

SNS publishes a message to multiple subscribers. It is useful when the same event must notify multiple independent systems.

**Why ShipHub uses SQS:**

ShipHub uses an SQS queue because carrier tracking events need to be processed asynchronously by a separate worker. The queue provides message buffering, retry handling and dead-letter queue support.

If ShipHub later needs to notify multiple independent services about the same tracking event, SNS can be combined with SQS to distribute events to multiple queues.

### 22.9 Verification and Testing

The following scenarios were tested:.

**1. Successful tracking event**

- Sent a tracking event through the carrier mock API.
- Verified that the webhook accepted the event.
- Verified that the worker consumed the message.
- Confirmed that the shipment status was updated in MongoDB.

**2. Retry and DLQ handling**

- Sent an event referencing a nonexistent shipment.
- Verified retryable processing failures in worker logs.
- Verified three receive attempts for the controlled retry-log test.
- Previously verified that a failed test message reached the DLQ.

**3. Worker downtime and backlog**

- Stopped the carrier tracking worker.
- Sent multiple tracking events.
- Confirmed that messages waited in the SQS queue.
- Restarted the worker.
- Confirmed that waiting messages were processed.
- Verified the final shipment status in MongoDB.

**4. Logging verification**

Verified that retry logs included the event ID, shipment ID, SQS message ID, attempt number, timestamp and outcome.

**5. IAM restriction**

Verified that the application IAM user received `AccessDenied` when attempting to read the DLQ.

**6. Environment security**

Verified that `.env` is ignored by Git, excluded from the Docker build context and not present inside the backend and worker containers.

### 22.10 Final Outcome

Carrier tracking events are now decoupled from the webhook request through a real AWS SQS queue.

A separate Docker Compose worker processes events asynchronously, updates shipment information in MongoDB, handles retries and uses a DLQ for repeatedly failing messages.

The application uses a dedicated least-privilege IAM identity, and structured logs record processing outcomes.

## 23.  Day 24: Reliable Carrier Tracking Events

### Delivery guarantees

- SQS Standard queues provide at-least-once delivery. Duplicate messages are possible.
- Exactly-once processing is not guaranteed by SQS.
- ShipHub uses durable event IDs and MongoDB unique constraints to prevent duplicate event application.
- Atomic event claiming prevents concurrent workers from processing the same event simultaneously.
- Duplicate and ignored events are acknowledged without applying another shipment update.

### Retry configuration

| Setting | Value |
|---|---|
| Main queue visibility timeout | 60 seconds |
| Maximum receive count | 3 |
| Long polling | 20 seconds |
| DLQ visibility timeout | 30 seconds |
| Message retention | 4 days |

Temporary failures, such as database errors, are not acknowledged. SQS makes the message visible again after the visibility timeout.

Permanent failures, such as invalid payloads and unknown shipments, are rejected and acknowledged. Invalid shipment transitions are recorded as ignored without changing shipment status.

### Dead-letter queue

Main queue: `shiphub-dev-carrier-tracking-events`

DLQ: `shiphub-dev-carrier-tracking-dlq`

The main queue's redrive policy sends messages to the DLQ after the configured maximum receive count of 3.

### DLQ inspection and recovery

1. Inspect DLQ messages and identify their event IDs and failure reasons.
2. Check application logs and the corresponding tracking event in MongoDB.
3. Fix the underlying issue before replaying.
4. If the original payload is valid, use SQS redrive to move messages back to the source queue.
5. If the payload itself is invalid, publish a corrected message with an appropriate event ID instead of replaying the invalid body.
6. Verify successful processing and shipment status before removing any remaining failed messages.

Example redrive command:

```bash
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
aws sqs start-message-move-task \
  --source-arn "arn:aws:sqs:ap-south-2:${AWS_ACCOUNT_ID}:shiphub-dev-carrier-tracking-dlq" \
  --destination-arn "arn:aws:sqs:ap-south-2:${AWS_ACCOUNT_ID}:shiphub-dev-carrier-tracking-events" \
  --region ap-south-2
```

### Verification

- Automated test suites: 12 passed.
- Automated tests: 137 passed.
- Main queue redrive policy verified.
- DLQ existence and source queue association verified.
- Two messages confirmed in the DLQ.
- Duplicate event handling and concurrent processing protection tested.

## 24. Day 25 – Graceful Failure Handling

### 24.1 Objective

Improve ShipHub's reliability when external carrier services become slow, unavailable, or return invalid responses.

The goal is to ensure that one failing carrier does not bring down the entire shipping-rate workflow.

### 24.2 Failure Scenarios

External services can fail in different ways:

- Carrier API returns a server error.
- Carrier API takes too long to respond.
- Carrier API becomes temporarily unavailable.
- Carrier API returns malformed rate data.
- Multiple carriers become unavailable simultaneously.

ShipHub uses failure handling to provide predictable responses instead of allowing these failures to interrupt the application.

### 24.3 Mock Carrier Failure Injection

The mock carrier service supports configurable failure injection for testing.

The supported modes are:

| Mode | Behaviour |
|---|---|
| `off` | Normal carrier response |
| `server_error` | Returns a configured server error |
| `slow` | Delays the carrier response |
| `intermittent` | Fails according to the configured frequency |
| `malformed` | Returns invalid rate data |

Failure injection can be configured independently for `MOCK_EXPRESS` and `SWIFT_POST`.

The admin endpoints are:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/failure-injection` | View failure-injection configuration |
| POST | `/admin/failure-injection` | Configure failure behaviour |

These endpoints require the configured admin token through the `x-admin-token` header.

Failure injection is disabled by default.

### 24.4 Carrier Request Timeouts and Retries

ShipHub uses a configurable carrier request timeout.

| Setting | Value |
|---|---|
| Carrier request timeout | 2500 ms by default |
| Maximum rate request attempts | 2 |

Timeout and temporary carrier availability failures can be retried with a short backoff.

Retries are limited to eligible rate requests. Operations such as shipping label generation must not be blindly retried because they may create duplicate shipments.

### 24.5 Circuit Breaker

A circuit breaker prevents ShipHub from repeatedly calling a carrier that is consistently failing.

ShipHub maintains a separate circuit breaker for each carrier.

The circuit breaker has three states:

| State | Meaning |
|---|---|
| CLOSED | Carrier requests are allowed normally |
| OPEN | Requests to the failing carrier are temporarily blocked |
| HALF_OPEN | A recovery request is allowed to test the carrier |

Configuration:

| Setting | Value |
|---|---|
| Failure threshold | 3 failures |
| Open duration | 15 seconds |
| Recovery probe | One request |

**Circuit breaker flow:**

```text
       CLOSED
          |
          v
   Repeated Failures
          |
          v
         OPEN
          |
     Wait 15 Seconds
          |
          v
      HALF_OPEN
        /     \
   Success   Failure
      |         |
      v         v
   CLOSED      OPEN
```

When a recovery probe succeeds, the circuit returns to CLOSED. If the probe fails, it returns to OPEN.

Circuit breaker state changes are recorded in application logs.

### 24.6 Partial Carrier Rate Results

ShipHub processes carrier rate requests independently.

If one carrier fails but another carrier responds successfully, the successful carrier's rates are still returned.

The GraphQL response uses `ShippingRatesResult`, which contains:

- `rates`: Available shipping rates.
- `unavailableCarriers`: Carriers that could not provide rates.

Example response:

```json
{
  "data": {
    "shippingRates": {
      "rates": [
        {
          "carrierCode": "SWIFT_POST",
          "price": 348
        }
      ],
      "unavailableCarriers": [
        {
          "carrierCode": "MOCK_EXPRESS",
          "message": "Carrier service is unavailable."
        }
      ]
    }
  }
}
```

This allows the seller to use available carrier options even when another carrier is unavailable.

If all carriers are unavailable, ShipHub returns a meaningful service-unavailable error instead of an empty successful result.

### 24.7 Failure Handling Flow

```text
Seller Requests Shipping Rates
             |
             v
     Backend Calls Carriers
             |
       +-----+-----+
       |           |
       v           v
   Carrier A    Carrier B
       |           |
    Success      Failure
       |           |
       v           v
  Return Rates  Record Failure
       |           |
       |      Check Circuit Breaker
       |           |
       +-----+-----+
             |
             v
     Combine Results
             |
             v
   Return Available Rates
   and Unavailable Carriers
```

If every carrier fails, the backend returns a service-unavailable error.

### 24.8 Failure Verification

The following scenarios were manually tested:

| Scenario | Observed Result |
|---|---|
| Both carriers working | Rates returned from both carriers |
| One carrier returns a server error | Other carrier's rates still returned |
| Both carriers unavailable | Meaningful service-unavailable error returned |
| Repeated carrier failures | Circuit breaker opened |
| Recovery probe fails | Circuit breaker returned to OPEN |
| Carrier becomes available again | Circuit breaker recovered to CLOSED |
| Successful recovery | Rates returned again from both carriers |

The backend remained running during the tested carrier failure scenarios.

### 24.9 Automated Testing

The carrier rate service tests cover:

- Successful carrier rate retrieval.
- Carrier request timeouts.
- Carrier service failures.
- Invalid carrier responses.
- Partial rate results.
- All-carriers-unavailable behaviour.
- Circuit breaker failure handling.
- Circuit breaker recovery.

### 24.10 Day 25 Verified Results

| Verification | Result |
|---|---|
| MongoDB test connection | Passed |
| PostgreSQL test connection | Passed |
| Backend test suites | 12 passed |
| Backend automated tests | 141 passed |
| Failed tests | 0 |
| Carrier rate service tests | Passed |
| Circuit breaker tests | Passed |
| Partial rate handling tests | Passed |

The latest complete backend test run passed all 141 tests across 12 test suites.

### 24.11 Final Outcome

ShipHub can handle individual carrier failures without unnecessarily interrupting the entire rate-shopping workflow.

Timeouts, limited retries, independent circuit breakers, partial rate responses, and meaningful service-unavailable errors make carrier integration more predictable and reliable.
## Evidence

| Requirement | Evidence | Status |
|---|---|---|
| SQS message consumption | Worker logs showing `RECEIVED` and `PROCESSED` outcomes | Completed |
| SQS redrive configuration | Main queue attributes showing DLQ ARN and `maxReceiveCount: 3` | Completed |
| IAM permission restriction | AWS CLI `AccessDenied` response for unauthorized `sqs:ListQueues` action | Completed |
| Docker services | Docker Compose output confirming backend, worker, carrier API, LocalStack, MongoDB and PostgreSQL are running | Completed |

### Implementation Verification

- Backend worker is connected to the AWS SQS queue `shiphub-dev-carrier-tracking-events`.
- SQS visibility timeout is configured to 60 seconds.
- Main queue has a redrive policy with `maxReceiveCount: 3`.
- Worker logs demonstrate successful message processing.
- IAM restricts the application user from listing all SQS queues.
- Docker Compose services are running.


### Dead Letter Queue (DLQ) Retry Test

Verified the SQS retry and dead-letter queue behaviour by temporarily stopping MongoDB while the carrier tracking worker was running.

**Test event ID:** `dlq-test-613a57c9-ce94-445b-ba6e-e87777fa363f`

**Test results:**
- Attempt 1: `RETRY` — MongoDB unavailable.
- Attempt 2: `RETRY` — MongoDB unavailable.
- Attempt 3: `RETRY` — MongoDB unavailable.
- The worker did not delete the message.
- SQS moved the message to the configured Dead Letter Queue after the maximum receive count was reached.

**DLQ verification:**

The test event was successfully retrieved from the DLQ.

- Message ID: `0db00e5e-d2a7-4efb-bf22-aab0f99f7b45`
- Event ID: `dlq-test-613a57c9-ce94-445b-ba6e-e87777fa363f`

MongoDB was restarted after the test and its health status was verified.

## Day 26 – Realtime Updates and Seller Isolation

ShipHub uses Socket.IO to send live shipment status updates to the seller dashboard without requiring a page refresh.

### Connection authentication

- The frontend sends its JWT through `socket.handshake.auth.token`.
- The backend verifies the JWT using `JWT_SECRET` and the HS256 algorithm.
- Only authenticated sellers with a valid seller ID can connect.
- Missing or invalid tokens are rejected with an `Unauthorized` error.

### Seller-specific updates

- Each authenticated seller joins a room named `seller:<sellerId>`.
- The backend emits `shipment:status_updated` only to the room belonging to the shipment's seller.
- The internal realtime endpoint is protected by `REALTIME_INTERNAL_SECRET`.
- Seller ownership is determined by the backend using the related tracking event, shipment, and order records.
- This prevents one seller from receiving another seller's shipment updates.

### Automated security tests

Test file: `shiphub-backend/tests/realtimeService.test.js`

The tests verify:
1. Connections with invalid JWTs are rejected.
2. Shipment updates reach the correct seller and are not broadcast to another seller.

Run from the backend directory:

`npm test -- --runInBand tests/realtimeService.test.js`

**Result:** 2 tests passed, 0 failed.

### Day 29 Environment Variables

| Variable | Purpose |
|---|---|
| `AWS_REGION` | AWS region used by the application |
| `AWS_ACCESS_KEY_ID` | IAM application access key |
| `AWS_SECRET_ACCESS_KEY` | IAM application secret key |
| `SQS_QUEUE_URL` | Existing carrier tracking events queue |
| `ORDER_TO_TRACKING_QUEUE_URL` | Queue for Order Service events |
| `S3_BUCKET_NAME` | Private S3 bucket for PDF storage |
| `TRACKING_MONGO_URI` | Tracking Service MongoDB connection |
| `TRACKING_PORT` | Tracking Service host port |
| `REALTIME_INTERNAL_SECRET` | Protects internal realtime communication |

The AWS credentials belong to the dedicated application IAM identity. They must not be replaced with personal AWS credentials.

The backend requires S3 upload and download permissions for the configured bucket. The Tracking Service requires the SQS permissions needed to consume its order event queue.

## 29. Conclusion

ShipHub demonstrates a full-stack shipping management system using React, Node.js, Express, GraphQL, MongoDB, and PostgreSQL.

The project covers:

- REST API development.
- GraphQL integration.
- Relational and NoSQL database operations.
- Seller and carrier management.
- Authentication and authorization using JWT.
- Password hashing using bcrypt.
- Seller ownership validation.
- Idempotency and request validation.
- Automated testing.
- Docker-based application setup.
- Third-party REST API communication.
- Mock carrier services.
- Shipping rate calculation and comparison.
- Carrier selection.
- Shipping label generation.
- Shipment and tracking management.
- Manifest creation.
- Shipment status lifecycle management.
- Carrier tracking webhooks.
- Duplicate tracking event prevention.
- Webhook retry mechanisms with exponential backoff.
- Circuit breaker implementation and recovery.
- Database persistence across backend restarts.
- Security hardening and error handling.
- The CI pipeline automates code validation and helps identify issues before application changes are merged or deployed. Migration validation and a backward-compatible rollback strategy help protect database changes during application updates.

The application provides a foundation for managing orders, sellers, carriers, shipping fulfilment, authentication, and reliable shipment tracking workflows.
## Day 33 – Structured Logging Across Services

ShipHub uses structured JSON logging to make application behavior easier to monitor and debug.

Both the Order service and Tracking service produce logs with common fields such as timestamp, level, service, and message. Additional fields include correlation IDs, event IDs, order IDs, shipment IDs, outcomes, durations, and error details where relevant.

Correlation IDs are propagated through HTTP requests and SQS events. This makes it possible to follow a request across service boundaries and identify where processing succeeded or failed.

The application uses:
- `info` for normal operations and successful processing.
- `warn` for duplicate events and permanent rejections.
- `error` for failures and retryable errors.

See `docs/CONFIGURATION.md` for the complete log-field reference, correlation flow, log-search examples, and security rules.

## Day 34 – Application Metrics

### Objective
Measure ShipHub's application health and behaviour using Prometheus metrics.

### Tools Used
- **Prometheus:** Collects and stores application metrics.
- **Grafana:** Provides dashboards for visualizing metrics (optional).
- **@prometheus-io/client:** Registers and exposes metrics in Prometheus format.

### Metrics Implemented

| Metric | Type | Labels | Description |
|---|---|---|---|
| `shiphub_orders_created_total` | Counter | None | Counts successfully created orders. |
| `shiphub_webhook_processing_duration_seconds` | Histogram | None | Measures the time taken to process carrier webhook messages. |
| `shiphub_errors_total` | Counter | None | Counts errors handled by the backend Express error middleware. |
| `shiphub_webhook_processing_errors_total` | Counter | None | Counts failed carrier webhook processing attempts. |
| `shiphub_sqs_queue_depth` | Gauge | None | Tracks the approximate number of visible messages waiting in the carrier tracking SQS queue. |

### Metrics Endpoints

- Backend: `http://localhost:3000/metrics`
- Carrier Tracking Worker: `http://localhost:9101/metrics`

Both endpoints expose metrics in Prometheus format.

### Metric Types

- **Counter:** A cumulative value that increases over time, such as the number of created orders or errors.
- **Gauge:** A value that can increase or decrease, such as SQS queue depth.
- **Histogram:** Measures observations such as webhook processing duration and groups them into configurable buckets.

### Error Rate and Order Creation Rate

Prometheus `rate()` can calculate the per-second rate of counter increases over a selected time window.

Example:

```promql
rate(shiphub_orders_created_total[5m])
```

### Low-Cardinality Labels

No order IDs, user IDs or correlation IDs are used as metric labels. This prevents unnecessary metric-series growth.

### Outcome

Implemented application metrics for order creation, webhook processing latency, application errors and SQS queue depth. Backend and worker expose separate Prometheus metrics endpoints.


## Day 35 – Distributed Tracing with OpenTelemetry

### Objective

Trace a single request across the Order Service and Tracking Service using OpenTelemetry and Jaeger.

### What I implemented

1. Added OpenTelemetry tracing to both Order Service and Tracking Service.
2. Configured automatic Node.js instrumentation to capture application operations.
3. Configured the OTLP HTTP exporter to send traces to Jaeger.
4. Added Jaeger to Docker Compose for collecting and viewing distributed traces.
5. Added trace context propagation through Amazon SQS using message attributes.
6. Updated the Tracking Service consumer to extract the trace context and continue the same trace.
7. Included trace IDs in service logs to connect logs with Jaeger traces.

### Traces, Spans and Context Propagation

- **Trace:** Represents the complete journey of a request across services.
- **Span:** Represents an individual operation within a trace.
- **Trace ID:** A unique identifier shared by all spans belonging to the same trace.
- **Context propagation:** Transfers trace information between services.
- **Correlation ID:** Identifies a business request across services. It complements the trace ID, which is used for distributed tracing.

### Request Flow

1. The Order Service receives a request.
2. OpenTelemetry creates trace information.
3. The Order Service publishes an order fulfilment event to SQS.
4. The trace context is added to SQS message attributes.
5. The Tracking Service receives the message and extracts the trace context.
6. The Tracking Service creates its processing span under the same trace.
7. Both services export their spans to Jaeger.

### Running Jaeger

Start the services from the `shiphub-backend` directory:

```bash
docker compose up -d --build
```

Jaeger UI:

http://localhost:16686

OTLP HTTP endpoint:

```text
http://jaeger:4318/v1/traces
```

### Finding a Trace in Jaeger

1. Open `http://localhost:16686`.
2. Select the Order Service or Tracking Service.
3. Search using the Trace ID found in the application logs.
4. Open the trace to view its timeline and spans.
5. Check the spans belonging to both services to understand where the request spends its time.

### Verification

Successfully tested an order fulfilment event across both services.

The Order Service published the event, and the Tracking Service processed it using the same trace context.

Example verification from application logs:

```text
Correlation ID:
461071e5-1bb7-4eea-b923-4132811b81fb

Trace ID:
d8e3a885f43158d507dad5a1d1b75886

Order ID:
ORD-763aa2e4-7afa-488e-a22f-c6ca73a6f418
```

The logs showed:

- Order Service: `PUBLISHED`
- Tracking Service: `PROCESSED`
- Tracking event processing duration: `15.74 ms`

The same trace was visible in Jaeger with both `shiphub-order-service` and `shiphub-tracking-service`.

### Expected Outcome

Successfully implemented distributed tracing across the Order Service and Tracking Service. Trace IDs are available in application logs, and Jaeger provides a visual timeline of the request across both services.

## Day 36 – Health Checks, CloudWatch Alarms and SLOs

### 1. Health Checks
- Backend `/health` checks MongoDB, PostgreSQL, carrier tracking queue and order tracking queue.
- Tracking service `/health` checks MongoDB and order tracking queue.
- Both services return HTTP 200 when dependencies are connected and service status is ready.

### 2. CloudWatch Alarms
- `ShipHub-Carrier-Queue-Depth`: monitors visible messages in the carrier tracking SQS queue. Alarm threshold: more than 5 messages.
- `ShipHub-DLQ-Has-Messages`: monitors the dead-letter queue. Alarm threshold: 1 or more messages.
- DLQ alarm transition from ALARM to OK was verified.
- Main queue alarm is configured and currently OK. Its manual test was blocked by missing IAM permission for `cloudwatch:SetAlarmState`.

### 3. Tracking SLO
- SLI: Percentage of successfully processed order events received within 30 seconds of their `occurredAt` timestamp.
- Target: 99%.
- Measurement window: 7 days.
- Prometheus metrics:
  - `shiphub_tracking_events_processed_total`
  - `shiphub_tracking_events_within_slo_total`
  - `shiphub_tracking_event_processing_duration_seconds`

### 4. Monitoring
Prometheus scrapes the backend, carrier worker and tracking service metrics endpoints. CloudWatch alarms monitor SQS queue depth and DLQ messages.

## Day 37 – Cache Rate Lookups with Redis

### Overview
Redis is used to cache carrier rate-shopping results, reducing repeated carrier API calls and improving response time.

### Cache Configuration
- **Cache key:** `shiphub:rates:v1:<hash>` — generated using rate-shopping request inputs.
- **TTL:** 5 minutes (300 seconds) to balance performance and rate freshness.
- Failed and partial results are not cached.
- If Redis is unavailable, the application fetches rates directly from carriers.

### Cache Invalidation
Cached results are invalidated when:
- Carrier rates are updated.
- A carrier is disabled for a seller.
### Metrics and Tracing

Prometheus metrics track cache performance:

- `shiphub_rate_cache_hits_total`
- `shiphub_rate_cache_misses_total`

OpenTelemetry traces represent three cache outcomes:

- `shiphub.rate_cache.hit` – Cached rates are returned.
- `shiphub.rate_cache.miss` – Rates are fetched from carriers.
- `shiphub.rate_cache.unavailable` – Redis errors are recorded and carrier API fallback is used.

### Verification

- Repeated rate requests use cached results.
- Redis keys are verified using `redis-cli`.
- Cache hit and miss metrics are verified.
- Rate changes trigger cache invalidation.
- Rate shopping works when Redis is unavailable.
- Redis reconnection and recovery are manually verified.
- Automated Redis cache tests pass (3/3).
- Carrier rate service tests pass (13/13).


## Day 38 
1. CQRS: Separating write operations from read operations. ShipHub writes orders and shipments through its existing services, while the dashboard reads from order_status_view.
2. Event sourcing vs tracking events: ShipHub's tracking events record carrier updates for shipment processing. They are not a complete event-sourced record of every business-state change. CQRS projections consume events to maintain a read-optimized view.
3. When CQRS is useful: When read traffic is high, dashboard queries are complex, or read and write workloads need independent scaling. It adds projection lag and eventual consistency, so it is not necessary for every application.
