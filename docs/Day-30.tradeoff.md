# Day 30 – Distributed-System Trade-offs in ShipHub

## 1. Introduction

ShipHub was initially designed with most backend responsibilities handled by the Order Service.

As the application grew, the Tracking Service was introduced to separate tracking-related responsibilities from order management.

The two services communicate using Amazon SQS.

This separation provides benefits such as independent deployment, responsibility separation and independent service scaling. However, it also introduces distributed-system challenges.

This document explains the trade-offs introduced by splitting ShipHub into two services and how the architecture handles them.

## 2. Consistency, Availability and Latency

### 2.1 Consistency

Consistency means that the data presented by different services reflects the latest accepted changes.

In a distributed system, different services maintain their own databases. Therefore, updates may not become visible in every service at exactly the same time.

### 2.2 Availability

Availability means that a service can continue responding to requests.

With separate services, one service can remain available even when another service is unavailable.

However, operations that depend on the unavailable service may be delayed or temporarily unavailable.

### 2.3 Latency

Latency is the time taken to complete an operation or receive a response.

Communication between services introduces additional steps, such as publishing messages, receiving events and updating databases.

As a result, distributed communication can take longer than communication inside a single application.

## 3. Trade-offs in ShipHub

### 3.1 Temporary Differences in Service Statuses

**Trade-off:**

The Order Service and Tracking Service maintain separate data. When an event is published, the receiving service may not process it immediately.

For example, the Order Service may show an order as shipped while the Tracking Service has not yet processed the corresponding event.

This creates temporary differences in the information maintained by the two services.

**How ShipHub handles it:**

- The Order Service uses the `shiphub` MongoDB database.
- The Tracking Service uses the `shiphub_tracking` MongoDB database.
- These are separate logical databases; this does not necessarily mean separate MongoDB servers.
- Amazon SQS transfers events between the services.
- The current Tracking Service consumer validates and stores received-event records. Further tracking-data processing is part of the intended service evolution.
- Temporary differences are accepted until event processing completes.

This approach is known as eventual consistency.

### 3.2 Independent Service Availability

**Trade-off:**

One service can be unavailable while the other service continues running.

For example, if the Tracking Service is unavailable, the Order Service may continue handling order-related requests. However, tracking-related processing may be delayed.

**How ShipHub handles it:**

- The Order Service and Tracking Service run as separate applications.
- The Tracking Service exposes a `/health` endpoint that checks its MongoDB connection.
- Amazon SQS provides message buffering while the consumer is unavailable.
- The Tracking Service can process pending messages after it recovers.

This improves service isolation, although operations that depend on the unavailable service may still be affected.

### 3.3 Delayed and Duplicate Events

**Trade-off:**

Messages sent through a queue may be delayed or delivered more than once.

For example, the Tracking Service may receive the same `OrderReadyForShipment` event again.

Processing the same event multiple times without protection could result in duplicate operations.

**How ShipHub handles it:**

- Events contain a unique `eventId`, event name and version.
- The Tracking Service stores received-event information using its `ReceivedEvent` model.
- A unique constraint on `eventId` prevents duplicate event records.
- The current consumer ignores duplicate-key errors when an event has already been recorded.
- SQS retry and Dead Letter Queue handling depend on the queue's configured redrive policy.

This protects received-event storage from duplicate records. It should not be confused with implementing idempotency for every future tracking business operation.

### 3.4 Increased Latency

**Trade-off:**

Communication between services introduces additional processing time.

For example, an Order Service event must pass through SQS before the Tracking Service can consume and process it.

Therefore, an asynchronous tracking update may not be immediately visible.

**How ShipHub handles it:**

- Amazon SQS is used for asynchronous communication.
- Independent processing avoids requiring both services to finish work in one request.
- Existing synchronous GraphQL operations are retained during the transition.
- Correlation IDs help trace operations across services.

### 3.5 Increased Operational Complexity

**Trade-off:**

Maintaining two services requires more configuration and monitoring than maintaining a single service.

Both services need their own environment configuration, health checks, database connections, logs and deployment configuration.

The message queue also introduces another component to monitor.

**How ShipHub handles it:**

- Docker Compose manages the application services.
- Each service has a separate health endpoint.
- Environment variables keep service configuration outside application code.
- Structured logs include correlation IDs.
- IAM permissions restrict access to the required AWS resources.

## 4. Synchronous vs Asynchronous Communication

ShipHub uses both communication styles.

### Synchronous communication

The caller waits for the response before continuing.

Example:

A seller sends a GraphQL request to the Order Service to retrieve order information.

The Order Service processes the request and returns the result.

### Asynchronous communication

The sender publishes an event and the consumer processes it separately.

Example:

The Order Service publishes an `OrderReadyForShipment` event to Amazon SQS. The Tracking Service receives and processes that event independently.

This reduces direct dependency between services but means the receiving service may not reflect the change immediately.

## 5. Conclusion

Separating ShipHub into the Order Service and Tracking Service improves responsibility separation and allows the services to operate independently.

However, the split introduces temporary data inconsistencies, delayed or duplicate events, additional latency and increased operational complexity.

ShipHub addresses these challenges through Amazon SQS, separate logical MongoDB databases, the Tracking Service health endpoint, event identifiers, versioned event contracts, correlation IDs and restricted IAM permissions.

The current Tracking Service consumes and records order events. The wider migration of shipment and tracking responsibilities is still in progress.

The architecture accepts eventual consistency for asynchronous workflows in exchange for better service independence and separation of responsibilities.