# ShipHub Architecture Walkthrough
## 1. Architecture Overview

ShipHub is a shipping management application built with React, Node.js, Express, MongoDB, PostgreSQL, AWS SQS, and Socket.IO.

The system uses synchronous communication for immediate API operations and asynchronous communication for carrier tracking-event processing.

### Architecture Diagram

```mermaid
flowchart TB
    Seller["Seller"]
    Frontend["React Frontend"]
    Backend["Backend API<br/>Node.js + Express"]
    Worker["Carrier Tracking Worker"]
    Carrier["Mock Carrier Service"]
    Tracking["Tracking Service"]

    Mongo[("MongoDB<br/>Orders, Shipments,<br/>Tracking Events, Manifests")]
    TrackingMongo[("MongoDB<br/>OrderStatusView")]
    OpenSearch[("OpenSearch<br/>Tracking Search Index")]
    Postgres[("PostgreSQL<br/>Sellers, Carriers,<br/>Seller-Carrier Relationships")]

    SQS["AWS SQS<br/>Carrier Tracking Queue"]
    DLQ["AWS SQS<br/>Dead Letter Queue"]
    ProjectionQueue["AWS SQS<br/>Order-to-Tracking Queue"]

    Socket["Socket.IO<br/>Seller Dashboard"]

    IAM["IAM Identity<br/>shiphub-sqs-app"]

    Seller --> Frontend

    Frontend <-->|"HTTP REST / GraphQL"| Backend
    Frontend <-->|"Socket.IO connection"| Socket
    Backend --- Socket

    Backend <-->|"MongoDB queries"| Mongo
    Backend <-->|"PostgreSQL queries"| Postgres

    Carrier -->|"Signed tracking webhook"| Tracking
    Tracking -->|"Verify HMAC, SendMessage"| SQS

    SQS -->|"ReceiveMessage"| Worker
    Worker -->|"ShipmentStatusChanged"| Backend
    Backend -->|"Validate transition, update"| Mongo
    Backend -->|"Status projection"| ProjectionQueue
    ProjectionQueue --> Tracking
    Tracking --> TrackingMongo
    Tracking --> OpenSearch

    Worker -->|"Internal realtime HTTP request"| Backend
    Worker -->|"DeleteMessage after handling"| SQS

    SQS -->|"After configured receive limit"| DLQ

    IAM -.->|"Queue permissions"| Backend
    IAM -.->|"Queue permissions"| Worker

    Socket -->|"Live shipment updates"| Frontend
```

## 2. Responsibilities of Each Component

### React Frontend

- Provides the seller dashboard.
- Allows sellers to manage orders and shipments.
- Communicates with the backend using REST APIs and GraphQL.
- Establishes a Socket.IO connection to receive live shipment updates.
- Sends the seller's JWT during the Socket.IO connection.

### Backend API

- Handles REST and GraphQL requests.
- Authenticates users and checks authorization.
- Manages orders, shipments, sellers, and carrier operations.
- Validates internal order and shipment operations.
- Publishes order and shipment status projections to the order-to-tracking SQS queue.
- Provides an internal endpoint for realtime notifications.

### Tracking Service

- Receives carrier-specific tracking webhooks.
- Verifies the HMAC signature against the raw request body.
- Validates carrier identity and event data, then publishes accepted events to the carrier tracking SQS queue.
- Consumes the separate order projection queue to maintain the `OrderStatusView` read model and OpenSearch index.

### Mock Carrier Service

- Simulates external shipping carriers.
- Provides carrier-related operations such as shipping labels and manifests.
- Sends individual tracking webhook events to the Tracking Service when the carrier reports them or when an operator explicitly simulates one.
- Does not generate tracking events on a timer after manifest creation.
- Supports simulated carrier failures and delays for testing.

### Carrier Tracking Worker

- Runs as a separate background process.
- Polls AWS SQS for tracking events.
- Processes events independently of the original webhook request.
- Sends a `ShipmentStatusChanged` event to the Order Service.
- Requests realtime notifications after successful status changes.

## 3. Database Ownership

ShipHub uses MongoDB and PostgreSQL for different types of data.

### MongoDB

MongoDB stores the main order and shipment workflow data.

Collections include:

| Collection | Responsibility |
|---|---|
| orders | Customer orders, seller ID, order status and shipping details |
| shipments | Carrier details, tracking number, shipment status and status history |
| trackingevents | Incoming carrier events, processing status, attempts and failure details |
| manifests | Manifest references and associated shipments |

MongoDB is the source of truth for order and shipment tracking information.

The tracking event model uses a unique event ID to prevent duplicate event records.

### PostgreSQL

PostgreSQL stores relational seller and carrier information.

Tables defined in the database schema include:

| Table | Responsibility |
|---|---|
| sellers | Seller details, contact information, password hash and active status |
| carriers | Carrier codes, names and tracking URL templates |
| seller_carriers | Relationship between sellers and their enabled carriers |

PostgreSQL is used for relational data that benefits from primary keys, foreign keys, unique constraints and SQL queries.

### Relationship Between the Databases

The MongoDB order document stores a numeric seller ID.

The seller record itself is stored in PostgreSQL.

The application uses these identifiers to associate orders with sellers. There is no cross-database foreign key constraint between MongoDB and PostgreSQL.

## 4. Tracking Event: Complete Request Lifecycle

Consider a carrier reporting that a shipment has moved to IN_TRANSIT.

### Step 1: Carrier sends a webhook

The mock or external carrier sends a POST request to the Tracking Service:

`POST /webhooks/carrier/:carrier`

The request includes:

- Event ID
- Carrier code
- Shipment ID
- Tracking number
- Event type
- Event timestamp

The Tracking Service authenticates the raw request body using an HMAC signature and `CARRIER_WEBHOOK_SECRET`.

It validates the body and confirms that the carrier in the URL matches the event.

Invalid authentication returns HTTP 401. Invalid event data returns HTTP 400.

### Step 2: Tracking Service publishes the event to SQS

After validation, the Tracking Service publishes the event to the carrier tracking queue.

The Tracking Service uses `SendMessageCommand` to publish the event to the configured tracking queue.

After successful publishing, the Tracking Service returns HTTP 202 Accepted with the SQS message ID.

The webhook caller does not wait for the shipment to finish processing.

### Step 3: Worker receives the event

The carrier tracking worker independently polls SQS.

Its current configuration includes:

- Long polling: 20 seconds
- Maximum messages per receive: 1
- Visibility timeout: 60 seconds

The worker parses the message and sends a versioned `ShipmentStatusChanged` event to the Order Service's authenticated internal endpoint.

### Step 4: Event validation and duplicate prevention

The Order Service validates the event, then creates a tracking event record in MongoDB.

The event ID has a unique database index.

The Order Service then attempts to claim the event using an atomic database operation.

The claim contains:

- A unique claim token
- Processing status
- A lease expiration time
- An incremented attempt count

The processing lease is 70 seconds, longer than the worker's 60-second SQS visibility timeout.

Only the process holding the current claim token can update the event's processing result.

Already processed, ignored or rejected events are not applied again.

### Step 5: Order Service applies the shipment status update

The Order Service calls its shipment tracking service.

The service verifies:

- Shipment ID
- Carrier code
- Tracking number
- Existing shipment status
- Whether the event ID has already been applied

It checks the allowed shipment state transitions.

For example:

`PICKED_UP -> IN_TRANSIT -> DELIVERED`

The shipment update uses a conditional MongoDB update. It checks the previous status and event ID before changing the status and adding an entry to status history.

This helps prevent concurrent workers from applying the same event twice.

### Step 6: Order status and tracking projection update

After the shipment status changes, the corresponding order status is updated.

The mapping includes:

| Shipment status | Order status |
|---|---|
| LABEL_CREATED | PROCESSING |
| MANIFESTED | PROCESSING |
| PICKED_UP | SHIPPED |
| IN_TRANSIT | SHIPPED |
| DELIVERED | DELIVERED |
| CANCELLED | CANCELLED |

After applying the transition, the Order Service publishes the resulting status projection to the separate order-to-tracking queue. The Tracking Service consumes that projection and updates `OrderStatusView` and OpenSearch. The carrier tracking event is recorded as processed in the Order Service's MongoDB.

### Step 7: Realtime notification

When a tracking event is successfully applied, the worker calls:

`POST /internal/realtime/shipment-status`

The request includes the event ID and shipment ID and is authenticated using `REALTIME_INTERNAL_SECRET`.

The backend verifies the processed tracking event, finds the shipment and related order, and determines the seller ID from the order record.

It then emits:

`shipment:status_updated`

The Socket.IO server sends the update to the room belonging to that seller:

`seller:<sellerId>`

The seller's dashboard receives the update without requiring a page refresh.

### Step 8: SQS message acknowledgement

After successful processing, the worker deletes the SQS message.

Duplicate and ignored events are also acknowledged and deleted.

Temporary failures are not deleted, allowing SQS to make the message available again after its visibility timeout.

## 5. Synchronous and Asynchronous Communication

### Synchronous communication

Synchronous communication means the caller waits for the immediate response.

Examples:

1. React frontend to backend REST and GraphQL APIs.
2. Backend to PostgreSQL and MongoDB queries.
3. Backend to mock carrier API requests.
4. Carrier webhook request to Tracking Service validation and SQS publishing.
5. Worker to backend internal realtime endpoint.
6. Socket.IO connection authentication.

### Asynchronous communication

Asynchronous communication means the original caller does not wait for the complete background operation.

Example:

1. Tracking Service publishes a carrier event to SQS.
2. Tracking Service returns HTTP 202.
3. Worker receives the event later.
4. Worker processes the event and updates the databases.
5. Worker requests a realtime notification.
6. Dashboard receives the update through Socket.IO.

This design keeps the webhook response independent of the time required for shipment processing.

## 6. Failure Handling and Reliability

### Invalid webhook

- Missing or incorrect webhook secret is rejected.
- Invalid event data is rejected.
- Rate limiting protects the webhook endpoint.

### Duplicate event

- Unique event ID prevents duplicate tracking event records.
- Claim tokens prevent multiple workers from owning the same processing attempt.
- Shipment status history records applied event IDs.
- Already applied events are treated as duplicates.

### Invalid shipment transition

If an event cannot be applied to the current shipment status, the event is marked as ignored rather than repeatedly retried.

### Temporary processing failure

If processing encounters a temporary error:

- The tracking event is marked RETRYABLE when possible.
- The SQS message is not deleted.
- SQS makes the message visible again after the visibility timeout.
- The worker gets another opportunity to process it.

### Dead Letter Queue

SQS uses a configured redrive policy to move messages to the Dead Letter Queue after the configured maximum receive count.

The DLQ helps isolate messages that repeatedly fail processing.

The DLQ can be inspected to investigate failures and decide whether a message should be corrected and replayed.

### Realtime notification failure

If the realtime notification request fails, the worker logs `REALTIME_NOTIFICATION_FAILED`.

The worker still deletes the successfully processed SQS message.

This prevents a dashboard notification failure from causing the shipment event itself to be processed repeatedly.

The shipment and order data remain stored in MongoDB, but that particular live notification can be lost.

## 7. IAM and AWS SQS Configuration

The application uses a dedicated IAM identity:

`shiphub-sqs-app`

This identity is used by the backend and tracking worker for their required SQS operations.

The backend needs permission to publish messages.

The worker needs permission to receive and delete messages and access the queue attributes required by its operation.

The application receives AWS credentials through environment variables:

- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_REGION`
- `SQS_QUEUE_URL`

The personal AWS credentials directory is not mounted into the application containers.

The IAM policy should follow least-privilege access and grant only the required actions on the relevant queue resources.

## 8. Configuration

Important configuration variables include:

| Variable | Purpose |
|---|---|
| MONGO_URI | MongoDB connection |
| PG_HOST | PostgreSQL host |
| PG_PORT | PostgreSQL port |
| PG_DATABASE | PostgreSQL database |
| PG_USER | PostgreSQL username |
| PG_PASSWORD | PostgreSQL password |
| AWS_REGION | AWS region |
| AWS_ACCESS_KEY_ID | Dedicated application access key |
| AWS_SECRET_ACCESS_KEY | Dedicated application secret key |
| SQS_QUEUE_URL | Tracking event queue URL |
| CARRIER_WEBHOOK_SECRET | Authenticates carrier webhooks |
| REALTIME_INTERNAL_SECRET | Authenticates worker-to-backend realtime requests |
| REALTIME_BACKEND_URL | Backend URL used by the worker |
| JWT_SECRET | Verifies seller JWTs |
| FRONTEND_URL | Configures frontend CORS origin |
| CARRIER_API_URL | Mock carrier API URL |

Actual secret values must be stored in the local `.env` file or an appropriate secrets manager.

The `.env` file must not be committed to Git.

The project also supports Docker Compose for starting MongoDB, PostgreSQL, the mock carrier, the backend and the tracking worker.

## 9. Known Limitations and Future Improvements

1. **Database consistency:** Shipment and order status updates are separate MongoDB operations. They are not currently wrapped in a single MongoDB transaction. A failure between the two operations can leave their statuses temporarily inconsistent.

2. **Realtime delivery:** Realtime notification failures are logged, but there is no durable notification outbox or independent retry mechanism. The dashboard may miss a live notification.

3. **DLQ recovery:** Messages reaching the DLQ require investigation and an appropriate replay or correction process.

4. **At-least-once delivery:** SQS may deliver a message more than once. The application uses event IDs and idempotency checks to prevent duplicate business updates; this is not exactly-once message delivery.

5. **Monitoring:** Production deployment should include monitoring and alerts for queue depth, DLQ messages, worker failures and processing delays.

6. **Cross-database relationships:** MongoDB and PostgreSQL do not share database-level foreign key constraints. The application must maintain the relationship between seller IDs and orders.

7. **Live dashboard recovery:** If a dashboard is disconnected or misses a notification, it should retrieve the latest persisted order and shipment state from the backend.

## 10. Conclusion

ShipHub separates immediate API operations from background tracking-event processing.

The backend accepts and queues carrier events, while a dedicated worker processes them independently.

MongoDB stores order and shipment workflow data, PostgreSQL stores relational seller and carrier data, and SQS provides asynchronous message delivery with retry and DLQ handling.

Socket.IO provides seller-specific live shipment updates.

Together, these components provide a foundation for a shipping system that supports asynchronous processing, duplicate protection, failure handling and realtime dashboard updates.
