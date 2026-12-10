# Day 28 – Service Boundary Decision Record

> **Status:** This document describes the target service boundary. The current implementation is documented separately below.

## Current implementation

The target architecture is not fully implemented yet. The current code has
the following responsibilities:

- The existing `shiphub-backend` handles order management and still handles
  shipment, shipping-label and manifest operations.
- The existing backend also contains the current carrier-tracking and
  Socket.IO dashboard functionality.
- The separate `shiphub-tracking` application currently exposes a health
  endpoint and consumes `OrderReadyForShipment` messages from Amazon SQS.
- The Tracking Service validates these messages and stores received-event
  records in its `ReceivedEvent` collection.
- The current SQS event flow is from the Order Service to the Tracking
  Service. The planned Tracking-to-Order shipment-status event flow is not
  yet established in the inspected implementation.
- The Order Service and Tracking Service use separate logical MongoDB
  databases: `shiphub` and `shiphub_tracking`.

The following sections describe the intended target architecture, not a
claim that every responsibility or communication path is already migrated.

## Target decision

ShipHub will be divided into two business services:

1. **Order Service** – responsible for order creation, order details and order management.
2. **Tracking Service** – responsible for shipment fulfilment, shipping labels, manifests and carrier tracking.

The split will be based on business responsibilities and data ownership, rather than simply dividing the existing code into separate folders.

## 1. Target responsibilities that stay in the Order Service

The Order Service will own:

- Creating orders and generating order IDs.
- Retrieving and listing orders.
- Updating permitted order details.
- Validating order information and seller ownership.
- Storing customer and product information.
- Storing delivery addresses and package dimensions.
- Storing the selected shipping rate.
- Maintaining the order's business status.

The Order Service will remain the source of truth for order records.

## 2. Target responsibilities that move to the Tracking Service

The Tracking Service will own:

- Creating and managing shipments.
- Generating shipping labels through carrier integrations.
- Creating and managing manifests.
- Receiving carrier tracking webhooks.
- Validating carrier tracking events.
- Publishing tracking events to Amazon SQS.
- Processing queued events using a background worker.
- Handling duplicate events and retryable failures.
- Maintaining shipment status and status history.
- Managing tracking-event processing records.
- Sending live shipment updates to the seller dashboard.

The Tracking Service will be the source of truth for shipment and tracking records.

## 3. Target data ownership

| Data | Owner | Storage |
|---|---|---|
| Orders and order details | Order Service | MongoDB |
| Customer and product information | Order Service | MongoDB |
| Delivery address and package details | Order Service | MongoDB |
| Selected shipping rate | Order Service | MongoDB |
| Order business status | Order Service | MongoDB |
| Shipments and shipment status | Tracking Service | MongoDB |
| Shipment status history | Tracking Service | MongoDB |
| Tracking events and processing attempts | Tracking Service | MongoDB |
| Manifests | Tracking Service | MongoDB |
| Seller accounts and pickup-address data | Existing Seller/Platform responsibility | PostgreSQL |
| Carrier registry and seller-carrier configuration | Existing Carrier/Platform responsibility | PostgreSQL |

The Seller and Carrier data are not being moved as part of this decision. The Tracking Service will obtain the seller pickup information and carrier configuration through an agreed API or integration, rather than directly modifying another service's database.

Each service must own writes to its own data. The Tracking Service must not directly update the Order Service's MongoDB records.

## 4. Target communication between services

### Order Service to Tracking Service

The Order Service will communicate with the Tracking Service through synchronous REST APIs when a shipment operation is required.

Examples:

- Requesting shipment creation.
- Requesting shipping-label generation.
- Retrieving shipment information.

The caller will receive the API response so it can handle success or failure.

### Tracking Service to Order Service

When a shipment status changes, the Tracking Service will publish a shipment-status event.

The Order Service will consume that event and update the order's business status in its own database.

For example:

- `LABEL_CREATED` can result in order status `PROCESSING`.
- `PICKED_UP` or `IN_TRANSIT` can result in order status `SHIPPED`.
- `DELIVERED` can result in order status `DELIVERED`.
- `CANCELLED` can result in order status `CANCELLED`.

This communication will be asynchronous so tracking-event processing does not need to wait for the Order Service to update its record.

### Carrier to Tracking Service

Carriers will send tracking webhooks to the Tracking Service.

The Tracking Service will validate the webhook, publish the event to SQS and process it through a background worker.

### Tracking Service to Seller Dashboard

The Tracking Service will send authenticated, seller-specific Socket.IO notifications when shipment updates are available.

## 5. Reasons for the target decision

1. **Different business responsibilities:** Order management and shipment tracking are separate parts of the ecommerce process.
2. **Independent scaling:** Tracking receives carrier events and background jobs. It may need to scale independently from normal order operations.
3. **Failure isolation:** A temporary carrier outage or tracking-event processing failure should not prevent sellers from creating or viewing orders.
4. **Independent deployment:** Tracking changes, such as adding a carrier integration, can be deployed without requiring an Order Service deployment.
5. **Clear data ownership:** Each service is responsible for its own database records, reducing direct database dependencies.
6. **Better maintainability:** Carrier integrations, retries, duplicate-event handling and shipment state transitions remain together in the Tracking Service.
7. **Independent reliability:** SQS retries and dead-letter queue handling can operate without coupling the Order Service to carrier processing.

## 6. Target design considerations

- The Tracking Service must not write directly to the Order Service database.
- The Order Service must treat shipment-status events as updates from the Tracking Service and process them idempotently.
- Events should contain a unique event ID so duplicate delivery does not cause repeated updates.
- The system must handle temporary service failures and retry asynchronous messages safely.
- The Order Service and Tracking Service may temporarily show different status information while an asynchronous event is being processed. This is eventual consistency.
- Authentication and authorization must be enforced between services.
- A future implementation should consider reliable event publishing, such as the transactional outbox pattern, to avoid losing status-change events.

## 7. Target decision summary

ShipHub will keep order creation and order data in the Order Service. Shipment creation, labels, manifests, carrier webhooks, tracking events, background processing and shipment status history will move to the Tracking Service.

The services will communicate through synchronous REST APIs for shipment requests and asynchronous messages for shipment-status updates.

This boundary gives each service a clear responsibility, independent data ownership and the ability to scale and fail independently.