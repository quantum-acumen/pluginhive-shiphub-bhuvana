# ShipHub Architecture Walkthrough

## 1. Architecture Overview

ShipHub is evolving from a single backend into two business services:

1. **Order Service** (`shiphub-backend`) – manages orders and currently handles several existing shipping workflows.
2. **Tracking Service** (`shiphub-tracking`) – independently consumes order events from SQS and stores received-event records.

The migration is gradual. The current implementation and the intended future responsibilities are distinguished below.

## 2. Architecture Diagram

```mermaid
flowchart TB
    Seller["Seller"]
    Frontend["React Frontend"]

    subgraph Order["Order Service - shiphub-backend"]
        API["Node.js + Express API"]
        GraphQL["GraphQL API"]
        CarrierWorker["Existing Carrier Tracking Worker"]
        Socket["Socket.IO Server"]
    end

    subgraph Tracking["Tracking Service - shiphub-tracking"]
        TrackingAPI["Express Service"]
        Health["Health Endpoint"]
        Consumer["Order Event Worker"]
        Received["ReceivedEvent Model"]
    end

    Carrier["Mock Carrier Service"]
    OrderMongo[("MongoDB - Order and existing platform data")]
    TrackingMongo[("MongoDB - Received event records")]
    PostgreSQL[("PostgreSQL - Sellers and carrier data")]
    OrderQueue["SQS - Order-to-Tracking Queue"]
    CarrierQueue["SQS - Carrier Tracking Queue"]
    DLQ["SQS - Dead Letter Queue"]
    S3[("Private S3 Bucket - Labels and manifests")]
    IAM["IAM identity - shiphub-sqs-app"]

    Seller --> Frontend
    Frontend <-->|"REST / GraphQL"| API
    API --> GraphQL

    API <-->|"Database queries"| OrderMongo
    API <-->|"SQL queries"| PostgreSQL

    API <-->|"Carrier requests"| Carrier
    Carrier -->|"Tracking webhook"| API

    API -->|"OrderReadyForShipment event<br/>includes correlationId"| OrderQueue
    OrderQueue -->|"Consume event"| Consumer
    Consumer --> Received
    Received --> TrackingMongo

    TrackingAPI --> Health

    API -->|"PDF uploads and signed URLs"| S3

    API --- Socket
    Socket -->|"Seller-specific live updates"| Frontend

    API -->|"Carrier tracking messages"| CarrierQueue
    CarrierQueue --> CarrierWorker
    CarrierWorker --> OrderMongo
    CarrierQueue -->|"Failed messages after redrive limit"| DLQ

    IAM -.-> API
    IAM -.-> Consumer
    IAM -.-> CarrierWorker

```

## 3. Responsibilities of Each Component

### React Frontend

- Provides the seller dashboard.
- Allows sellers to manage orders and view shipment information.
- Communicates with the backend using REST and GraphQL.
- Downloads shipping labels and manifests using signed URLs.
- Receives live shipment updates through Socket.IO.

### Order Service - shiphub-backend

The existing backend currently handles:

- Order creation, retrieval and updates.
- Seller authentication and authorization.
- GraphQL and REST APIs.
- Existing shipment and carrier operations.
- Existing shipping-label and manifest generation workflows.
- Uploading label and manifest PDFs to S3.
- Generating signed download URLs.
- Publishing OrderReadyForShipment events to SQS.
- Existing carrier tracking-event processing and Socket.IO notifications.

The existing backend is the current implementation of the Order Service and still contains functionality intended to move into the Tracking Service.

### Tracking Service - shiphub-tracking

The separate Tracking Service currently:

- Runs as an independent Express application.
- Exposes a `/health` endpoint.
- Connects to MongoDB.
- Consumes OrderReadyForShipment events from SQS.
- Validates the event name, version, event ID and correlation ID.
- Stores received events using the ReceivedEvent model.
- Prevents duplicate event records using a unique event ID.
- Logs event details, including the correlation ID.

**Current implementation limitation:** The inspected Tracking Service code does not yet demonstrate that it owns shipment creation, label generation, manifest generation or carrier tracking operations.

### Mock Carrier Service

- Simulates external carrier operations.
- Supports carrier-related requests.
- Sends tracking webhook events to the backend.

### MongoDB

MongoDB stores application workflow data.

The intended ownership is:

- Order Service: orders and order-related information.
- Tracking Service: received order events and, as the migration progresses, tracking-related records.

The exact physical database separation must be verified from the actual MongoDB connection configuration.

### PostgreSQL

PostgreSQL stores relational platform information, including:

- Sellers.
- Carriers.
- Seller-carrier relationships.

### Amazon SQS and DLQ

SQS provides asynchronous communication.

The Order Service publishes OrderReadyForShipment events to the order-to-tracking queue.

The Tracking Service consumes those events independently.

The existing carrier tracking workflow also uses SQS for background processing and a Dead Letter Queue for messages that exceed the configured retry limit.

### Private Amazon S3 Bucket

S3 stores generated shipping-label and manifest PDF files.

The existing backend uploads these files and provides signed download URLs through GraphQL.

The bucket is private so users access files through temporary signed URLs rather than public object access.

### Socket.IO

The existing backend uses Socket.IO to deliver seller-specific shipment updates to the frontend.

## 4. Correlation ID Flow

Correlation IDs help trace one operation across service boundaries.

The current order-event flow is:

1. The Order Service receives a request and establishes a correlation ID.
2. The Order Service includes that ID in the OrderReadyForShipment event.
3. The event is published to the order-to-tracking SQS queue.
4. The Tracking Service consumes the event.
5. The Tracking Service logs the same correlation ID with the event ID.

This allows developers to search both services' logs using the same correlation ID.

The Tracking Service also accepts an incoming `x-correlation-id` header for HTTP requests and generates an ID when a valid one is not provided.

## 5. Synchronous and Asynchronous Communication

### Synchronous communication

The caller waits for an immediate response.

Examples:

- React frontend to backend REST and GraphQL APIs.
- Backend to MongoDB and PostgreSQL.
- Backend to mock carrier API requests.
- Frontend Socket.IO connection and authentication.
- Frontend requesting signed download URLs.

### Asynchronous communication

The sender publishes a message and the consumer processes it separately.

Example:

1. Order Service publishes OrderReadyForShipment to SQS.
2. SQS stores the message.
3. Tracking Service receives it independently.
4. Tracking Service validates and stores the event.
5. The original order request does not wait for the Tracking Service to finish processing.

The existing carrier tracking workflow also uses SQS and a background worker.

## 6. Failure Handling

### Tracking Service unavailable

- The Order Service can publish events to SQS while the Tracking Service is unavailable, provided SQS is available.
- Messages remain queued until a consumer processes them.
- The Tracking Service can consume pending messages after recovery.

### Duplicate order event

- Each event contains a unique event ID.
- The ReceivedEvent model enforces uniqueness.
- Duplicate event records are ignored.

### Invalid event

- The Tracking Service validates the event contract.
- Invalid events are not stored as valid received-event records.
- Processing failures are logged, and the message is not deleted by the worker's error path.

### Carrier tracking processing failure

- The existing carrier tracking worker processes messages independently.
- Failed messages can be retried by SQS.
- Messages that exceed the configured redrive limit can reach the DLQ.

### S3 download

- The bucket remains private.
- The backend checks shipment or manifest ownership before returning a signed URL.
- Signed URLs provide temporary access to the requested PDF.

## 7. IAM and AWS Configuration

The application uses the dedicated IAM identity:

`shiphub-sqs-app`

The identity provides the AWS permissions required by the application components.

The application uses environment variables such as:

- `AWS_REGION`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `SQS_QUEUE_URL`
- `ORDER_TO_TRACKING_QUEUE_URL`

S3 configuration also includes the relevant bucket and region settings.

The application should use least-privilege IAM permissions. AWS credentials must not be committed to the repository or exposed in documentation.

## 8. Current Implementation vs Intended Architecture

The service split is being introduced gradually.

| Responsibility | Current implementation |
|---|---|
| Order management | Existing backend |
| Seller authentication | Existing backend |
| Publishing order events | Existing backend |
| Consuming OrderReadyForShipment | Tracking Service |
| Storing received order events | Tracking Service |
| Existing shipment operations | Existing backend |
| Existing label generation | Existing backend |
| Existing manifest generation | Existing backend |
| S3 uploads and signed download URLs | Existing backend |
| Existing carrier tracking worker | Existing backend |
| Seller-specific Socket.IO updates | Existing backend |

The long-term direction is to move shipment and tracking responsibilities into the Tracking Service while keeping order management in the Order Service.

The migration must be completed and tested before the documentation describes those responsibilities as fully transferred.

## 9. Conclusion

ShipHub is evolving towards two services with clearer business responsibilities.

The Order Service currently manages orders and continues to handle existing platform and shipping workflows.

The Tracking Service is independently deployed and currently consumes versioned order events through SQS, stores received-event records and logs correlation IDs.

Amazon SQS provides asynchronous communication, PostgreSQL stores relational seller and carrier data, MongoDB stores application workflow records, S3 stores private PDF files and Socket.IO delivers existing live dashboard updates.

This gradual migration provides a foundation for independent service ownership without claiming that functionality has moved before the implementation is complete.
