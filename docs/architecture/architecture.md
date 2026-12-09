
# ShipHub – Iteration 6 Architecture

## Architecture Diagram

```mermaid
flowchart TB

    Seller["Seller"]

    subgraph FRONTEND["Frontend"]
        React["React Application<br/>Seller Dashboard"]
    end

    subgraph BACKEND["Backend Services"]
        API["Backend API<br/>Express / GraphQL / REST"]
        Socket["Socket.IO Server<br/>Authenticated Seller Rooms"]
        Worker["Carrier Tracking Worker"]
    end

    subgraph CARRIER["Carrier Integration"]
        Mock["Mock Carrier Service"]
    end

    subgraph AWS["AWS Infrastructure"]
        SQS["SQS Tracking Queue"]
        DLQ["SQS Dead Letter Queue"]
        IAM["Dedicated ShipHub IAM Identity<br/>Least-Privilege SQS Permissions"]
    end

    subgraph DATABASES["Databases"]
        Mongo[("MongoDB<br/>Orders, Shipments,<br/>Tracking Events")]
        Postgres[("PostgreSQL<br/>Sellers, Authentication,<br/>Carrier Configurations")]
    end

    Seller -->|"Uses dashboard"| React

    React -->|"Synchronous HTTP / GraphQL"| API

    API -->|"Synchronous carrier requests"| Mock
    Mock -->|"Rates / Label response"| API

    API -->|"Read / write order data"| Mongo
    API -->|"Read / write seller data"| Postgres

    Mock -->|"Tracking webhook (HTTP)"| API

    API -->|"Validate and publish message"| SQS

    SQS -->|"Asynchronous message delivery"| Worker

    Worker -->|"Read / update shipment and event data"| Mongo
    Worker -->|"Delete message after successful processing"| SQS

    SQS -.->|"Redrive after max receive attempts"| DLQ

    Worker -->|"Internal authenticated notification"| API

    API -->|"Emit shipment update"| Socket
    Socket -->|"WebSocket / Socket.IO event"| React

    IAM -.->|"Authorizes queue access"| API
    IAM -.->|"Authorizes queue access"| Worker
```

## Communication Types

| Communication | Type |
|---|---|
| React → Backend API | Synchronous |
| Backend → Carrier | Synchronous |
| Carrier → Webhook API | Synchronous HTTP request |
| Backend → SQS | Synchronous message publishing |
| SQS → Worker | Asynchronous |
| Worker → MongoDB | Database operation |
| Worker → Backend notification | Synchronous internal HTTP |
| Socket.IO → React | Real-time push |
| SQS → DLQ | Automatic redrive after configured receive limit |

## Component Responsibilities

### React Frontend
Provides the seller dashboard, order creation, rate selection, label generation and live shipment status updates.

### Backend API
Handles authentication, order operations, carrier integration, webhook signature verification, event validation and SQS message publishing.

### Mock Carrier Service
Simulates external shipping carriers. Provides shipping rates, generates labels and sends tracking webhooks.

### SQS Tracking Queue
Temporarily stores tracking events until the worker processes them. This decouples webhook reception from event processing.

### Carrier Tracking Worker
Consumes messages, checks for duplicate events, validates shipment state transitions, updates MongoDB and handles retryable failures.

### Dead Letter Queue
Stores messages that exceed the configured maximum receive attempts, so they can be inspected and recovered separately.

### MongoDB
Stores order, shipment and tracking-event information.

### PostgreSQL
Stores relational seller, authentication and carrier configuration information.

### IAM Identity
A dedicated application identity with only the required permissions to interact with the ShipHub SQS queues.

### Socket.IO
Pushes shipment status changes to authenticated seller dashboard connections. Seller-specific rooms prevent cross-seller updates.
```
