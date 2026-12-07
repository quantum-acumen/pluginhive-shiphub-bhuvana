# ShipHub – Shipping Management System

ShipHub is a full-stack shipping management application that helps manage customer orders, sellers, shipping carriers, and shipment fulfilment.

The application provides an interface to create and manage orders, manage sellers and carriers, compare shipping rates, generate shipping labels, create manifests, and track shipment progress through carrier webhooks.

It also includes authentication, authorization, database persistence, automated testing, and Docker-based deployment.

---

## Table of Contents

1. [Features](#features)
2. [Technology Stack](#technology-stack)
3. [Application Architecture](#application-architecture)
4. [Database Responsibilities](#database-responsibilities)
5. [API Architecture](#api-architecture)
6. [Prerequisites](#prerequisites)
7. [Environment Configuration](#environment-configuration)
8. [Running the Application](#running-the-application)
9. [REST API Documentation](#rest-api-documentation)
10. [GraphQL API Integration](#graphql-api-integration)
11. [Authentication and Authorization – Day 15](#authentication-and-authorization--day-15)
12. [Security Review and Application Hardening – Day 16](#security-review-and-application-hardening--day-16)
12. [Carrier Integration and Shipping Rate Shopping – Day 12](#carrier-integration-and-shipping-rate-shopping--day-12)
13. [Shipping Label Generation and Shipment Fulfilment – Day 13](#shipping-label-generation-and-shipment-fulfilment--day-13)
14. [Tracking Webhooks and Reliability – Day 14](#tracking-webhooks-and-reliability--day-14)
15. [Request Validation and Error Handling](#request-validation-and-error-handling)
16. [Database Schema](#database-schema)
17. [Database Verification](#database-verification)
18. [Testing](#testing)
19. [Frontend Production Build](#frontend-production-build)
20. [Conclusion](#conclusion)

---

# Features

## 1. Order Management

- Create new shipping orders.
- View all orders.
- View individual order details.
- Filter orders by status.
- Paginate order records.
- Use idempotency keys to prevent duplicate order creation.
- Generate unique order IDs.
- Update existing orders.
- Associate orders with sellers.
- Store delivery addresses and package information.
- Store selected shipping services.

## 2. Seller Management

- Create sellers.
- View all sellers.
- View seller information.
- Update seller details.
- Delete sellers.
- Manage seller active/inactive status.
- Associate sellers with available carriers.

## 3. Carrier Management

- Create carriers.
- View all carriers.
- View carrier information.
- Update carrier details.
- Delete carriers.
- Manage carrier active/inactive status.
- Store tracking URL templates.
- Manage seller-carrier relationships.

## 4. Authentication and Authorization

- Register sellers.
- Authenticate sellers using email and password.
- Hash passwords using bcrypt.
- Generate JSON Web Tokens (JWT).
- Protect backend REST and GraphQL operations.
- Validate JWTs on protected requests.
- Associate authenticated requests with the logged-in seller.
- Restrict sellers to their own orders and shipments.
- Store authentication information on the frontend.
- Attach JWT tokens to API requests.
- Protect frontend routes.
- Support logout and session cleanup.

## 5. Carrier Rate Shopping

- Integrate a separate mock carrier REST API.
- Retrieve shipping rates based on pickup and delivery locations.
- Calculate rates using package weight and dimensions.
- Support multiple carrier options and shipping services.
- Display carrier names, service types, prices, and estimated delivery times.
- Allow sellers to compare available shipping options.
- Allow sellers to select a preferred shipping service.
- Store the selected shipping service with the corresponding order.
- Handle unavailable services, carrier failures, and API timeouts.

## 6. Shipping Label and Shipment Management – Day 13

- Generate shipping labels using the selected shipping rate.
- Integrate with the mock carrier API for label generation.
- Generate tracking numbers and label references.
- Store shipment information in MongoDB.
- Prevent duplicate shipment and label creation for repeated requests.
- Maintain shipment status history.
- Validate shipment status transitions.
- Create manifests for shipments.
- Associate shipments with their respective manifests.
- Update order status based on shipment progress.
- Handle invalid shipment status transitions.
- Preserve shipment and tracking information across backend restarts.

## 7. Tracking Webhooks and Reliability – Day 14

- Receive shipment tracking events from the mock carrier API through webhooks.
- Validate incoming tracking event information.
- Authenticate webhook requests using a shared secret.
- Process `PICKED_UP`, `IN_TRANSIT`, and `DELIVERED` tracking events.
- Identify shipments using shipment ID, carrier code, and tracking number.
- Store received tracking events in MongoDB.
- Prevent duplicate event processing using unique event IDs.
- Handle unknown shipments and invalid status transitions.
- Retry failed webhook deliveries.
- Implement exponential backoff with retry delays of 1, 2, 4, and 8 seconds.
- Limit webhook delivery to five attempts.
- Implement a circuit breaker with `CLOSED`, `OPEN`, and `HALF_OPEN` states.
- Test circuit breaker recovery when the backend becomes available again.

## 8. Database Management

- MongoDB stores order, package, selected shipping rate, shipment, manifest, and tracking event information.
- PostgreSQL stores sellers, carriers, and seller-carrier relationships.
- Primary key and foreign key constraints maintain relational integrity.
- SQL JOIN and GROUP BY queries demonstrate relational data retrieval.
- Docker volumes preserve database data across container restarts.

## 9. Pagination and Filtering

- Display orders page by page.
- Select the number of records per page.
- Filter orders using their status.
- Navigate between pages.

## 10. Docker

- Run the backend with MongoDB and PostgreSQL using Docker Compose.
- Run the mock carrier API as a separate service.
- Use Docker volumes for database persistence.
- Automatically initialize the PostgreSQL schema when using a fresh database volume.
- Configure services using environment variables.

---

# Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express.js |
| Authentication | JWT, bcrypt |
| Order and Shipment Database | MongoDB, Mongoose |
| Relational Database | PostgreSQL |
| API Communication | REST API, GraphQL |
| GraphQL Server | Apollo Server |
| Testing | Jest |
| Containerization | Docker, Docker Compose |
| Version Control | Git, GitHub |
| Mock Carrier Service | Node.js, Express.js |

---

# Application Architecture

```text
                  React Frontend
                       |
                       v
                GraphQL Backend
                       |
          +------------+------------+
          |            |            |
          v            v            v
       MongoDB     PostgreSQL   Carrier Rate
       Orders      Sellers      and Shipment
       Shipments   Carriers     Services
       Manifests      |            |
       Tracking       |            v
       Events         |      Mock Carrier API
                      |            |
                      +------------+
```

## Carrier Integration Architecture

```text
             React Frontend
                   |
                   v
             GraphQL Backend
                   |
                   v
          Carrier Rate Service
                   |
             HTTP REST Request
                   |
                   v
          Mock Carrier API
                   |
             Shipping Rates
                   |
                   v
          Carrier Rate Service
                   |
                   v
             GraphQL Backend
                   |
                   v
              Frontend
```

## Responsibilities

- **Frontend:** Allows sellers to create shipment orders, compare rates, select a shipping service, and view shipment information.
- **GraphQL Backend:** Handles order, seller, carrier, rate-shopping, label-generation, shipment-management, and authenticated application operations.
- **Carrier Rate Service:** Communicates with the mock carrier API and handles timeouts and errors.
- **Shipment Service:** Handles label generation, shipment creation, manifest creation, status transitions, and shipment persistence.
- **Authentication Middleware:** Validates JWT tokens and identifies the authenticated seller.
- **Mock Carrier API:** Generates shipping rates, simulates carrier responses, and sends shipment tracking webhooks.
- **MongoDB:** Stores order details, package information, delivery address, selected shipping service, shipment details, manifest information, and tracking events.
- **PostgreSQL:** Stores seller information, carrier information, and seller-carrier relationships.

---

# Database Responsibilities

## MongoDB

- Stores order information.
- Stores delivery address and package details.
- Stores selected shipping service information.
- Stores shipment records.
- Stores tracking numbers and label references.
- Stores shipment status history.
- Stores manifest information and shipment associations.
- Stores carrier tracking event information and processing status.
- Uses Mongoose schemas.
- Supports order and shipment creation, retrieval, and updates.
- Uses unique idempotency keys to prevent duplicate order creation.
- Uses unique tracking event IDs to prevent duplicate event processing.

## PostgreSQL

- Stores seller information.
- Stores carrier information.
- Stores seller-carrier relationships.
- Uses primary keys and foreign keys.
- Supports SQL JOIN and GROUP BY queries.

## Database Mapping

| Resource | Database |
|---|---|
| Orders | MongoDB |
| Shipments | MongoDB |
| Manifests | MongoDB |
| Tracking Events | MongoDB |
| Sellers | PostgreSQL |
| Carriers | PostgreSQL |
| Seller-carrier relationships | PostgreSQL |

---

# API Architecture

## REST API

- Provides endpoints for orders, sellers, and carriers.
- Handles HTTP requests through Express controllers.
- Uses service functions to perform business operations.
- Provides a webhook endpoint to receive carrier tracking events.
- Uses authentication middleware for protected operations.

## GraphQL API

- Provides a single `/graphql` endpoint.
- Uses Apollo Server to process GraphQL queries and mutations.
- Uses resolvers to connect GraphQL operations to existing service functions.
- Retrieves orders from MongoDB and sellers and carriers from PostgreSQL.
- Allows clients to request only the fields they need.
- Supports carrier rate shopping and shipment fulfilment operations.
- Validates authentication and seller ownership for protected operations.

Both REST and GraphQL share the same underlying services and database records where applicable.

---

# Prerequisites

Install the following before running the application:

- Node.js 22 or newer
- npm
- Docker
- Docker Compose
- Git

---

# Environment Configuration

## Backend

Navigate to the backend folder:

```bash
cd shiphub-backend
```

Create the environment file:

```bash
cp .env.example .env
```

Configure the required environment variables in `.env` according to `.env.example`.

The backend configuration includes database connection details, JWT configuration, carrier API configuration, and webhook authentication settings.

Example carrier configuration:

```env
CARRIER_API_URL=http://carrier-api:4000
CARRIER_API_TIMEOUT_MS=2500
MOCK_CARRIER_FAIL=false
MOCK_CARRIER_DELAY_MS=0
```

The webhook URL and shared secret are configured for communication between the mock carrier and backend.

```env
SHIPHUB_WEBHOOK_URL=http://backend:3000/webhooks/carrier
CARRIER_WEBHOOK_SECRET=your-configured-secret
```

Configure the JWT secret using the variable name expected by the backend application. Use a strong secret and never commit actual secrets to GitHub.

## Frontend

Navigate to the frontend folder:

```bash
cd shiphub-frontend
```

Create the frontend environment file:

```bash
cp .env.example .env
```

Configure the frontend API URL according to the provided environment example.

---

# Running the Application

## Running with Docker Compose

Navigate to the backend folder:

```bash
cd shiphub-backend
```

Build and start the application:

```bash
docker compose up --build -d
```

Docker Compose starts the following four services:

- Backend API
- MongoDB
- PostgreSQL
- Mock Carrier API

Check running containers:

```bash
docker compose ps
```

View application logs:

```bash
docker compose logs -f
```

View backend logs:

```bash
docker compose logs backend --tail=50
```

To stop the services:

```bash
docker compose down
```

Named Docker volumes are used to preserve database data across container restarts.

**Important:** Do not use `docker compose down -v` when you want to preserve database data. The `-v` option removes named volumes and can permanently delete stored database records.

## PostgreSQL Schema Initialization

The PostgreSQL database schema is automatically initialized when the PostgreSQL container starts with a new, empty database volume.

Docker Compose mounts the schema file:

```yaml
volumes:
  - postgres_data:/var/lib/postgresql/data
  - ./database/schema.sql:/docker-entrypoint-initdb.d/01-schema.sql:ro
```

During the first initialization, PostgreSQL executes `01-schema.sql` and creates the required tables:

- `sellers`
- `carriers`
- `seller_carriers`

The schema file also contains sample data and SQL queries.

**Important:** PostgreSQL initialization scripts run only when the database data directory is empty. If the database volume already exists, the initialization script will not run again automatically.

To initialize the database from scratch:

```bash
docker compose down -v
docker compose up --build -d
```

**Warning:** The `down -v` command deletes existing Docker volume data. Use it only when you intentionally want to recreate the database.

To preserve existing database data:

```bash
docker compose up --build -d
```

## Running the Frontend

Open another terminal:

```bash
cd shiphub-frontend
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the application:

```text
http://localhost:5173
```

Make sure the backend and databases are running before using the frontend.

---

# REST API Documentation

**Base URL:**

```text
http://localhost:3000
```

Protected endpoints require an authentication token in the request header:

```http
Authorization: Bearer <JWT_TOKEN>
```

The webhook endpoint uses its own shared-secret authentication header.

## 1. Orders API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/orders` | Create an order |
| GET | `/orders` | Get all orders |
| GET | `/orders/:id` | Get an order by ID |
| PATCH | `/orders/:id` | Update an existing order |

### Create an Order

**Endpoint:** `POST http://localhost:3000/orders`

The request requires an `Idempotency-Key` header to prevent duplicate order creation.

**Request headers:**

```http
Content-Type: application/json
Idempotency-Key: unique-request-key
Authorization: Bearer <JWT_TOKEN>
```

**Request body:**

```json
{
  "customer": "John Smith",
  "product": "Laptop"
}
```

**Example using curl:**

```bash
curl -X POST http://localhost:3000/orders \
-H "Content-Type: application/json" \
-H "Authorization: Bearer <JWT_TOKEN>" \
-H "Idempotency-Key: unique-request-key" \
-d '{"customer":"John Smith","product":"Laptop"}'
```

### Response Examples

**201 Created – New order created successfully**

```json
{
  "success": true,
  "message": "Order created successfully",
  "data": {
    "orderId": "ORD-generated-uuid",
    "customer": "John Smith",
    "product": "Laptop",
    "status": "PENDING"
  }
}
```

**200 OK – Duplicate request with the same key and same data**

The existing order is returned instead of creating another order.

```json
{
  "success": true,
  "message": "Duplicate request. Existing order returned.",
  "data": {
    "orderId": "ORD-generated-uuid",
    "customer": "John Smith",
    "product": "Laptop",
    "status": "PENDING"
  }
}
```

**409 Conflict – Same key used with different request data**

```json
{
  "success": false,
  "message": "Idempotency key already used with different request data"
}
```

**400 Bad Request – Validation errors**

Missing customer:

```json
{
  "success": false,
  "message": "Customer name is required"
}
```

Missing product:

```json
{
  "success": false,
  "message": "Product name is required"
}
```

Missing idempotency key:

```json
{
  "success": false,
  "message": "Idempotency-Key header is required"
}
```

Idempotency key exceeding 100 characters:

```json
{
  "success": false,
  "message": "Idempotency-Key cannot exceed 100 characters"
}
```

### Get All Orders

**Endpoint:**

```http
GET /orders
```

Order filtering example:

```text
GET /orders?status=PENDING
```

Pagination example:

```text
GET /orders?page=1&limit=10
```

### Get an Order by ID

**Endpoint:**

```http
GET /orders/:id
```

Example:

```text
GET /orders/ORD-generated-uuid
```

Returns the requested order if it exists and the authenticated seller is authorized to access it.

### Update an Order

**Endpoint:**

```http
PATCH /orders/:id
```

Example:

```bash
curl -X PATCH http://localhost:3000/orders/ORD-generated-uuid \
-H "Content-Type: application/json" \
-H "Authorization: Bearer <JWT_TOKEN>" \
-d '{"customer":"Updated Customer"}'
```

Updates the specified order if it exists and belongs to the authenticated seller.

### Idempotency Behavior

- A new idempotency key allows a new order to be created.
- Reusing the same key with the same request data returns the existing order.
- Reusing the same key with different request data returns `409 Conflict`.
- Idempotency prevents duplicate orders when clients retry requests after network failures.

## 2. Sellers API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/sellers` | Create a seller |
| GET | `/sellers` | Get all sellers |
| GET | `/sellers/:id` | Get seller by ID |
| PUT | `/sellers/:id` | Update seller |
| DELETE | `/sellers/:id` | Delete seller |

Example create seller request:

```json
{
  "seller_code": "SELL-006",
  "name": "Example Seller",
  "contact_email": "seller@example.com",
  "city": "Bengaluru",
  "pickup_pincode": "560001",
  "is_active": true
}
```

## 3. Carriers API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/carriers` | Create a carrier |
| GET | `/carriers` | Get all carriers |
| GET | `/carriers/:id` | Get carrier by ID |
| PUT | `/carriers/:id` | Update carrier |
| DELETE | `/carriers/:id` | Delete carrier |

Example create carrier request:

```json
{
  "carrier_code": "TEST-CARRIER",
  "name": "Test Carrier",
  "tracking_url_template": "https://example.com/track/{trackingNumber}",
  "is_active": true
}
```

---

# GraphQL API Integration

## 1. Overview

GraphQL was integrated into the existing ShipHub backend using Apollo Server.

It allows clients to retrieve and modify order, seller, carrier, and shipment information through a single GraphQL endpoint.

GraphQL works alongside the existing REST APIs without replacing them.

## 2. GraphQL Configuration

**Endpoint:**

```text
POST http://localhost:3000/graphql
```

**Request headers:**

```http
Content-Type: application/json
Authorization: Bearer <JWT_TOKEN>
```

GraphQL was configured using:

- `@apollo/server`
- `graphql`
- `@as-integrations/express5`

## 3. GraphQL Architecture

```text
Client Request
      |
      v
GraphQL Endpoint
      |
      v
Apollo Server
      |
      v
GraphQL Resolvers
      |
      v
Existing Service Functions
      |
      +--------------------+
      |                    |
      v                    v
   MongoDB              PostgreSQL
 Orders, Shipments      Sellers and
 and Manifests          Carriers
```

Resolvers call existing service functions instead of directly accessing the database. This avoids duplicating business logic.

## 4. GraphQL Schema

The schema defines the available types, queries, and mutations.

**Main Types:**

| Type | Description |
|---|---|
| `Order` | Represents an order |
| `Seller` | Represents a seller |
| `Carrier` | Represents a shipping carrier |
| `ShippingAddress` | Represents shipping address details |
| `PackageDetails` | Represents parcel dimensions and weight |
| `SelectedShippingRate` | Represents the selected shipping service |
| `OrderPage` | Represents paginated order results |
| `Shipment` | Represents shipment and tracking information |
| `Manifest` | Represents a carrier manifest |
| `OrderStatus` | Defines valid order statuses |
| `ShipmentStatus` | Defines valid shipment statuses |
| `ShippingAddressInput` | Input for shipping address information |
| `UpdateOrderInput` | Input for updating an order |

## 5. GraphQL Queries

Queries retrieve data without modifying database records.

| Query | Description |
|---|---|
| `orders` | Retrieves orders with pagination and optional status filtering |
| `order(id)` | Retrieves a specific order |
| `sellers` | Retrieves sellers |
| `seller(id)` | Retrieves a specific seller |
| `carriers` | Retrieves carriers |
| `carrier(id)` | Retrieves a specific carrier |
| `shippingRates(orderId)` | Retrieves available shipping rates |
| `trackingEvents(shipmentId)` | Retrieves shipment tracking events |

### Retrieve Orders

```graphql
{
  orders(page: 1, limit: 10) {
    data {
      id
      customer
      product
      status
    }
  }
}
```

### Retrieve a Specific Order

```graphql
{
  order(id: "ORD-123") {
    id
    customer
    product
    status
  }
}
```

### Retrieve Sellers

```graphql
{
  sellers {
    id
    name
    city
    sellerCode
  }
}
```

### Retrieve a Specific Seller

```graphql
{
  seller(id: "1") {
    id
    name
    city
    sellerCode
  }
}
```

## 6. GraphQL Mutations

Mutations are used to create and modify records.

| Mutation | Description |
|---|---|
| `createOrder` | Creates a new order |
| `updateOrder` | Updates an existing order |
| `selectShippingRate` | Selects a shipping service |
| `generateShippingLabel` | Generates a shipping label and creates a shipment |
| `updateShipmentStatus` | Updates shipment status |
| `createManifest` | Creates a manifest for shipments |

### Create an Order

```graphql
mutation {
  createOrder(
    customer: "Test Customer"
    product: "Laptop"
    sellerId: "1"
    idempotencyKey: "graphql-example-001"
  ) {
    id
    customer
    product
    status
    sellerId
  }
}
```

The create order mutation validates the seller ID and checks whether the seller exists in PostgreSQL before creating the order.

### Update an Order

```graphql
mutation {
  updateOrder(
    id: "ORD-123"
    input: {
      customer: "Updated Customer"
    }
  ) {
    id
    customer
    product
    status
  }
}
```

## 7. Error Handling

GraphQL handles invalid input and missing records.

Examples:

- Invalid IDs return a `BAD_USER_INPUT` error.
- Missing records return `null` where applicable.
- Empty update inputs are rejected.
- Nonexistent sellers are rejected during order creation.
- Invalid shipment transitions are rejected.
- Unauthenticated requests are rejected.
- Unauthorized seller access is rejected.
- Meaningful error messages are returned for invalid operations.

## 8. REST and GraphQL Integration

Both APIs access the same underlying services and databases.

The following integration scenarios were tested:

1. Retrieved orders through REST and GraphQL.
2. Retrieved sellers through REST and GraphQL.
3. Updated an order through GraphQL and verified the changes through REST.
4. Updated an order through REST and verified the changes through GraphQL.
5. Verified that GraphQL retrieves seller information from PostgreSQL.
6. Verified that GraphQL retrieves order information from MongoDB.

These tests confirmed that changes made through one API are reflected when the same records are retrieved through the other API.

## 9. GraphQL Testing

GraphQL operations were tested using HTTP POST requests with curl.

Example:

```bash
curl -X POST http://localhost:3000/graphql \
-H "Content-Type: application/json" \
-H "Authorization: Bearer <JWT_TOKEN>" \
-d '{"query":"{ sellers { id name city sellerCode } }"}'
```

The endpoint returns seller information from PostgreSQL.

## 10. GraphQL Benefits

- Retrieves multiple related resources in one request.
- Allows clients to select the required fields.
- Uses a defined schema and type system.
- Supports queries and mutations.
- Reuses existing backend service functions.
- Works alongside REST APIs.

---

# Authentication and Authorization – Day 15

## 1. Overview

Day 15 introduces authentication and authorization to ShipHub.

Authentication verifies the identity of a seller, while authorization determines which resources that seller is allowed to access.

The application uses JSON Web Tokens (JWT) to authenticate requests and protect backend operations.

Passwords are hashed using bcrypt before being stored.

## 2. Authentication Flow

```text
Seller Registration
        |
        v
Password Hashing
        |
        v
Seller Information Stored
        |
        v
Seller Login
        |
        v
Password Verification
        |
        v
JWT Generated
        |
        v
Token Sent to Frontend
        |
        v
Protected API Request
        |
        v
JWT Validation
        |
        v
Authenticated Seller Identified
        |
        v
Authorization Check
        |
        v
Access Granted or Rejected
```

## 3. Seller Registration

A seller registers using the required account information.

The backend:

1. Validates the registration details.
2. Checks whether the seller account already exists.
3. Hashes the password using bcrypt.
4. Stores the seller information.
5. Assigns the appropriate seller role.

Passwords are not stored as plain text.

## 4. Seller Login

A registered seller logs in using their credentials.

The backend:

1. Retrieves the seller account.
2. Compares the submitted password with the stored password hash.
3. Rejects invalid credentials.
4. Generates a signed JWT for successful authentication.
5. Returns the authentication information to the frontend.

## 5. JWT Authentication

A JSON Web Token is a signed token that carries information about an authenticated user.

The frontend includes the token in protected API requests:

```http
Authorization: Bearer <JWT_TOKEN>
```

The backend authentication middleware:

- Checks whether the token is present.
- Verifies the token signature.
- Checks token validity and expiration.
- Extracts the authenticated seller information.
- Makes the seller identity available to protected operations.

Requests with missing, invalid, or expired tokens are rejected.

## 6. Authorization and Seller Ownership

Authentication alone does not mean a seller can access every record.

ShipHub also checks seller ownership.

For example:

- Seller A can access their own orders.
- Seller A can access shipments belonging to their orders.
- Seller A cannot access Seller B's private orders or shipments.
- The backend uses the authenticated seller identity when checking ownership.

This prevents one seller from accessing another seller's resources by changing an order ID or shipment ID.

## 7. Frontend Authentication

The React frontend includes authentication handling.

The frontend:

- Provides a seller registration and login interface.
- Stores authentication information for the active session.
- Attaches the JWT to API requests.
- Protects authenticated application routes.
- Redirects unauthenticated users to the login page.
- Supports logout.
- Clears session authentication information during logout.

The backend remains responsible for validating the token and checking seller ownership.

## 8. Authentication vs Authorization

| Authentication | Authorization |
|---|---|
| Verifies who the user is. | Determines what the user can access. |
| Uses login credentials. | Uses roles and ownership checks. |
| Generates and validates JWTs. | Checks permissions for requested resources. |
| Example: Seller logs in. | Example: Seller can access only their own shipment. |

## 9. Security Considerations

- Passwords are hashed using bcrypt.
- JWT secrets are configured through environment variables.
- Authentication tokens are sent using the Bearer authorization header.
- Protected backend operations validate JWTs.
- Seller ownership is checked before accessing private resources.
- Authentication secrets should never be committed to GitHub.

**Note:** The implemented authentication flow uses JWT-based authentication. It should not be described as a complete OAuth 2.0 authorization-server implementation.

---

# Carrier Integration and Shipping Rate Shopping – Day 12

## 1. Overview

A carrier integration feature was implemented to allow sellers to compare shipping options from different carriers before selecting a preferred shipping service.

A separate mock carrier API was created to simulate third-party shipping carrier communication.

The backend communicates with this service through REST API requests, while the frontend uses GraphQL to retrieve and select shipping rates.

## 2. Architecture

```text
React Frontend
      |
      v
GraphQL Backend
      |
      v
Carrier Rate Service
      |
      v
Mock Carrier REST API
      |
      v
Shipping Rate Response
      |
      v
GraphQL Backend
      |
      v
React Frontend
```

The carrier API is maintained separately from the main backend application.

This keeps external API communication separate from the order business logic.

## 3. Mock Carrier API

A separate folder named `shiphub-carrier-mock` was created at the project root.

The mock carrier service provides an API to retrieve shipping rates.

**Responsibilities:**

- Accept shipment information.
- Validate pickup and delivery locations.
- Validate package weight and dimensions.
- Return available carrier services.
- Generate different shipping prices and delivery estimates.
- Simulate carrier failures and delays.

The mock carrier service uses Express.js and exposes REST API endpoints.

**Health Check Endpoint:**

```http
GET /health
```

**Shipping Rates Endpoint:**

```http
POST /api/rates
```

The shipping rate request includes:

- Pickup city and pincode.
- Delivery city and pincode.
- Package weight.
- Package length.
- Package width.
- Package height.
- Available carrier codes.

The response contains:

- Carrier code.
- Carrier name.
- Service type.
- Shipping price.
- Currency.
- Estimated delivery days.

## 4. Multiple Carrier Options

The mock service supports multiple carrier options and returns different shipping prices and delivery estimates.

Example:

| Carrier | Service | Price | Estimated Delivery |
|---|---|---:|---|
| Swift Post | Standard | INR 51.00 | 2 days |
| Mock Express | Express | Based on rate response | Based on rate response |

The actual available options depend on active carrier configuration and shipment information.

## 5. Backend Integration

A separate carrier rate service was implemented in the backend.

Its responsibility is to communicate with the mock carrier API.

The backend:

- Retrieves the order from MongoDB.
- Retrieves seller pickup information from PostgreSQL.
- Uses the delivery address and package dimensions stored with the order.
- Retrieves eligible carrier codes.
- Sends shipment information to the mock carrier API.
- Processes the returned shipping rates.

External API communication is handled separately from the order service.

## 6. Rate Shopping with GraphQL

The following GraphQL operations were added.

**Query: `shippingRates`**

Retrieves available shipping rates for an order.

```graphql
query {
  shippingRates(orderId: "ORD-generated-uuid") {
    carrierCode
    carrierName
    serviceType
    price
    currency
    estimatedDeliveryDays
  }
}
```

**Mutation: `selectShippingRate`**

Allows the seller to select a preferred carrier service.

```graphql
mutation {
  selectShippingRate(
    orderId: "ORD-generated-uuid"
    carrierCode: "SWIFT_POST"
    serviceType: "Standard"
  ) {
    id
    carrier
    selectedShippingRate {
      carrierCode
      carrierName
      serviceType
      price
      currency
      estimatedDeliveryDays
      selectedAt
    }
  }
}
```

The backend retrieves the available rates again before saving the selection. This prevents the client from submitting an arbitrary shipping price or unavailable carrier service.

## 7. Order and Package Information

Orders support additional shipment information.

**Delivery Address**

- Street
- City
- State
- Postal code
- Country

**Package Details**

- Weight in kilograms
- Length in centimetres
- Width in centimetres
- Height in centimetres

**Selected Shipping Service**

- Carrier code
- Carrier name
- Service type
- Price
- Currency
- Estimated delivery days
- Selection timestamp

The selected shipping service is stored with the corresponding order in MongoDB.

## 8. Error Handling

The carrier integration handles external service failures.

The following scenarios are supported:

- Invalid shipment information.
- Missing pickup or delivery details.
- Invalid package dimensions.
- No available carrier services.
- Carrier API unavailable.
- Carrier API timeout.
- Invalid carrier service selection.

Environment variables are used to configure the mock carrier failure simulation and API timeout.

## 9. Docker Compose Integration

The mock carrier service was added as a separate service in the existing Docker Compose configuration.

The application includes:

- MongoDB
- PostgreSQL
- Backend
- Mock Carrier API

The backend communicates with the mock carrier service using its Docker Compose service name and internal port.

The carrier API has a health check, and the backend is configured to wait for the carrier service to become healthy before starting.

## 10. Testing and Verification

The following scenarios were tested:

1. Created a new order with seller, delivery address, and package dimensions.
2. Retrieved shipping rates for the created order.
3. Compared available carrier prices and delivery estimates.
4. Selected a preferred carrier service.
5. Verified that the selected shipping service appeared in the order details.
6. Verified active carrier configuration.
7. Tested carrier failure and timeout simulation.
8. Verified the frontend production build.
9. Ran the backend automated test suite.

## 11. Result

The carrier rate-shopping feature was integrated into ShipHub.

Sellers can create shipment orders, retrieve available shipping options, compare carrier prices and delivery estimates, and select a preferred shipping service.

The selected shipping service is associated with the correct order and stored in MongoDB.

The mock carrier API runs independently and communicates with the backend through Docker Compose networking.

---

# Shipping Label Generation and Shipment Fulfilment – Day 13

## 1. Overview

After selecting a shipping service, the next step in the shipping process is shipment fulfilment.

Day 13 introduces shipping label generation, shipment tracking, manifest creation, and shipment status management.

The selected shipping rate is used to generate a shipping label through the mock carrier API.

The backend stores the resulting shipment information in MongoDB and maintains the shipment lifecycle.

## 2. Understanding the Fulfilment Process

The shipping fulfilment process follows these steps:

```text
Order Created
     |
     v
Shipping Rates Retrieved
     |
     v
Shipping Service Selected
     |
     v
Shipping Label Generated
     |
     v
Shipment Created
     |
     v
Manifest Created
     |
     v
Shipment Picked Up
     |
     v
In Transit
     |
     v
Delivered
```

### Important Shipping Concepts

**Order:** Represents the customer's purchase and the details of the items to be shipped.

**Shipment:** Represents the physical parcel being transported by a carrier.

**Shipping Label:** Contains shipping and tracking information required to identify and process the parcel.

**Tracking Number:** A unique reference used to identify and track the shipment.

**Manifest:** A document or record that groups shipments for carrier handover and collection.

An order and a shipment are related, but they are not the same thing. An order represents the customer's purchase, while a shipment represents the parcel moving through the delivery process.

## 3. Shipment Status Lifecycle

The shipment lifecycle uses defined statuses to control the movement of a parcel.

The supported shipment statuses are:

| Status | Description |
|---|---|
| `PENDING` | Shipment has been created but the label is not yet generated |
| `LABEL_CREATED` | Shipping label has been generated successfully |
| `LABEL_FAILED` | Label generation failed |
| `MANIFESTED` | Shipment has been added to a manifest |
| `PICKED_UP` | Carrier has collected the shipment |
| `IN_TRANSIT` | Shipment is moving through the delivery network |
| `DELIVERED` | Shipment has reached its destination |
| `CANCELLED` | Shipment has been cancelled |

### Valid Status Transitions

```text
PENDING
   |
   +------> LABEL_CREATED
   |
   +------> LABEL_FAILED
   |
   +------> CANCELLED

LABEL_FAILED
   |
   +------> LABEL_CREATED
   |
   +------> CANCELLED

LABEL_CREATED
   |
   +------> MANIFESTED
   |
   +------> CANCELLED

MANIFESTED
   |
   +------> PICKED_UP
   |
   v
IN_TRANSIT
   |
   v
DELIVERED
```

The backend validates status transitions before updating shipment records.

Invalid transitions are rejected with a GraphQL `BAD_USER_INPUT` error.

For example:

- A shipment cannot move directly from `LABEL_CREATED` to `PICKED_UP`.
- A delivered shipment cannot return to `IN_TRANSIT`.
- A cancelled shipment cannot continue through the delivery process.

This prevents invalid changes to shipment history.

## 4. Order and Shipment Status Relationship

Order status is updated based on shipment progress.

| Shipment Status | Corresponding Order Status |
|---|---|
| `PENDING` | `PENDING` |
| `LABEL_CREATED` | `PROCESSING` |
| `LABEL_FAILED` | `PROCESSING` |
| `MANIFESTED` | `PROCESSING` |
| `PICKED_UP` | `SHIPPED` |
| `IN_TRANSIT` | `SHIPPED` |
| `DELIVERED` | `DELIVERED` |
| `CANCELLED` | `CANCELLED` |

This keeps the order status consistent with the shipment lifecycle.

## 5. Shipping Label Generation

The label-generation process uses the shipping service selected during Day 12.

The backend:

1. Retrieves the order from MongoDB.
2. Checks that a shipping service has been selected.
3. Sends the shipment details and selected service to the mock carrier API.
4. Receives the tracking number and label information.
5. Creates a shipment record.
6. Stores the shipment information in MongoDB.
7. Updates the order's shipment relationship and status.

The shipment stores information such as:

- Order ID
- Carrier code
- Carrier name
- Service type
- Shipping price
- Currency
- Estimated delivery days
- Tracking number
- Label reference
- Label URL
- Shipment status
- Status history
- Label error information
- Manifest ID
- Creation and update timestamps

### GraphQL Mutation: `generateShippingLabel`

```graphql
mutation {
  generateShippingLabel(
    orderId: "ORD-generated-uuid"
  ) {
    id
    orderId
    carrierCode
    carrierName
    serviceType
    trackingNumber
    labelReference
    labelUrl
    status
    labelError
    createdAt
  }
}
```

### Duplicate Request Protection

Repeated requests to generate a label for the same order must not create duplicate shipments.

The backend checks whether a shipment already exists for the order and returns the existing shipment information when appropriate.

This prevents accidental duplicate label generation from repeated requests.

## 6. Shipment Status Updates

The backend provides a mutation to update shipment status.

### GraphQL Mutation: `updateShipmentStatus`

```graphql
mutation {
  updateShipmentStatus(
    shipmentId: "shipment-id"
    status: PICKED_UP
  ) {
    id
    orderId
    status
    trackingNumber
    statusHistory {
      status
      timestamp
    }
  }
}
```

The backend:

- Retrieves the shipment.
- Checks its current status.
- Validates the requested transition.
- Updates the shipment status.
- Adds the new status to status history.
- Updates the corresponding order status.

Invalid transitions are rejected instead of silently updating the shipment.

## 7. Manifest Creation

A manifest groups shipments that are ready for carrier handover.

The manifest records carrier information and the shipments included in the handover.

### GraphQL Mutation: `createManifest`

```graphql
mutation {
  createManifest(
    shipmentIds: ["shipment-id"]
  ) {
    id
    manifestReference
    carrierCode
    carrierName
    shipmentCount
    trackingNumbers
    createdAt
  }
}
```

The manifest contains:

- Manifest ID
- Manifest reference
- Carrier code
- Carrier name
- Shipment count
- Tracking numbers
- Creation timestamp

After successful manifest creation:

- The manifest is stored in MongoDB.
- The included shipments are associated with the manifest.
- The shipment status changes to `MANIFESTED`.

## 8. Database Persistence

MongoDB stores shipment and manifest information.

The shipment record is associated with its order using the order ID.

The manifest record is associated with the shipments included in it.

This allows the backend to retrieve:

- Order information.
- Shipment information.
- Tracking details.
- Label information.
- Shipment status history.
- Manifest information.

Shipment information remains available after the backend process or container is restarted because the records are stored in MongoDB and Docker volumes preserve database data.

## 9. Testing and Verification

The following Day 13 scenarios were tested:

1. Generated a shipping label for an order with a selected shipping service.
2. Retrieved the generated shipment information.
3. Verified the tracking number and label reference.
4. Repeated the label-generation request and confirmed that the existing shipment was returned.
5. Tested an invalid shipment status transition.
6. Created a manifest for the shipment.
7. Verified the manifest reference and tracking number.
8. Confirmed that the shipment status changed to `MANIFESTED`.
9. Updated the shipment through `PICKED_UP`.
10. Updated the shipment through `IN_TRANSIT`.
11. Updated the shipment to `DELIVERED`.
12. Verified that the order status also changed to `DELIVERED`.
13. Attempted an invalid reverse transition from `DELIVERED` to `IN_TRANSIT` and confirmed that it was rejected.
14. Restarted the backend container.
15. Queried the order again through GraphQL and confirmed that the shipment, tracking number, label reference, and manifest ID were still available.

### Verified Persistence Example

The following information was confirmed after restarting the backend:

| Field | Verified Value |
|---|---|
| Customer | Chethana |
| Order status | `DELIVERED` |
| Shipment ID | `6b1589e9ba44f45370c7243b` |
| Shipment status | `DELIVERED` |
| Tracking number | `TRK-0DD0AE12-D26` |
| Label reference | `LBL-A6617745-00B` |
| Manifest ID | `6b158a71ba44f45370c7243c` |

This confirmed that shipment and manifest information persisted across a backend restart.

## 10. Result

The Day 13 backend fulfilment workflow was implemented and its main lifecycle operations were verified.

The application can generate shipping labels, create shipment records, maintain tracking information, create manifests, validate shipment status transitions, and update order status based on shipment progress.

The shipment and manifest information is persisted in MongoDB and remains available after a backend restart.

---

# Tracking Webhooks and Reliability – Day 14

## 1. Overview

Day 14 introduces reliable shipment tracking updates through webhooks.

After a carrier collects a parcel, its tracking status changes as it moves through the delivery network.

Instead of the backend continuously asking the carrier for tracking updates, the carrier can send notifications to the backend whenever a tracking event occurs.

These notifications are called **webhooks**.

The mock carrier API sends tracking events to the ShipHub backend, and the backend processes those events to update the corresponding shipment status.

The implementation also handles duplicate events, temporary delivery failures, retries, and backend availability using a circuit breaker.

## 2. Understanding Webhooks

A webhook is an HTTP request sent automatically by one application to another when a particular event occurs.

In ShipHub:

- The mock carrier API acts as the webhook sender.
- The ShipHub backend acts as the webhook receiver.
- The carrier sends tracking information to the backend.
- The backend validates the event and updates shipment information.

### API Request vs Webhook

| API Request | Webhook |
|---|---|
| The client requests information or an operation. | The sender notifies another application about an event. |
| The client initiates the request. | The event source initiates the notification. |
| Example: Backend requests available shipping rates. | Example: Carrier notifies backend that a shipment was picked up. |

### Webhook Flow

```text
Mock Carrier API
       |
       | Shipment Tracking Event
       v
ShipHub Backend
       |
       v
Webhook Receiver
       |
       v
Validate Webhook
       |
       v
Identify Shipment
       |
       v
Process Tracking Event
       |
       v
Update Shipment Status
       |
       v
Update Order Status
```

## 3. Tracking Events

The mock carrier API supports the following tracking event types:

| Event Type | Description |
|---|---|
| `PICKED_UP` | Carrier has collected the shipment |
| `IN_TRANSIT` | Shipment is moving through the carrier network |
| `DELIVERED` | Shipment has reached its destination |

Each tracking event contains information such as:

- Event ID
- Shipment ID
- Tracking number
- Carrier code
- Event type
- Event timestamp

### Example Tracking Event

```json
{
  "eventId": "EVT-example-001",
  "shipmentId": "shipment-id",
  "trackingNumber": "TRK-example",
  "carrierCode": "SWIFT_POST",
  "eventType": "PICKED_UP",
  "timestamp": "2026-12-06T17:00:00.000Z"
}
```

The unique event ID helps identify individual webhook notifications and prevent duplicate processing.

## 4. Backend Webhook Receiver

The backend provides the following webhook endpoint:

```http
POST /webhooks/carrier
```

The mock carrier sends tracking events to this endpoint.

The backend performs the following operations:

1. Receives the webhook request.
2. Checks whether the webhook secret is configured.
3. Validates the shared webhook secret.
4. Validates the tracking event fields.
5. Checks the event type and timestamp.
6. Identifies the shipment using shipment ID, carrier code, and tracking number.
7. Checks whether the event has already been processed.
8. Validates the shipment status transition.
9. Updates the shipment and corresponding order when the transition is valid.
10. Records the event processing result.

### Webhook Authentication

The mock carrier sends the shared secret using the following HTTP header:

```http
x-webhook-secret: configured-webhook-secret
```

The backend compares the received secret with its configured secret.

An invalid secret is rejected with HTTP `401 Unauthorized`.

If the webhook secret is not configured, the receiver returns HTTP `503 Service Unavailable`.

The secret is configured through environment variables and should not be exposed in source code or public documentation.

## 5. Tracking Event Persistence

Tracking events are stored in MongoDB using a dedicated tracking event model.

The stored information includes:

- Event ID
- Carrier code
- Shipment ID
- Tracking number
- Event type
- Event timestamp
- Processing status
- Number of processing attempts
- Last processing error
- Ignored reason
- Received timestamp
- Processed timestamp

### Processing Statuses

| Status | Description |
|---|---|
| `RECEIVED` | Event has been received |
| `PROCESSING` | Backend is processing the event |
| `PROCESSED` | Event was processed successfully |
| `IGNORED` | Event was not applied, for example because the shipment status transition was invalid |
| `FAILED` | Event processing failed |

A unique event ID is used to prevent the same tracking event from being processed more than once.

## 6. Idempotent Webhook Processing

Webhook senders may deliver the same event more than once.

This can happen when:

- The sender does not receive a response.
- The network connection fails.
- The sender retries a request.
- A delivery operation is repeated.

The backend uses the unique tracking event ID to identify duplicate events.

If an event has already been received, the backend identifies it as a duplicate and prevents the same event from being processed again.

This prevents duplicate status history entries and repeated processing of the same tracking event.

### Example

```text
First Request
     |
     v
Event Stored and Processed
     |
     v
Second Request with Same Event ID
     |
     v
Existing Event Identified
     |
     v
Duplicate Processing Prevented
```

## 7. Shipment Status Synchronization

The webhook service uses the existing shipment service to update shipment status.

The supported tracking events correspond to the shipment lifecycle:

| Tracking Event | Shipment Status |
|---|---|
| `PICKED_UP` | `PICKED_UP` |
| `IN_TRANSIT` | `IN_TRANSIT` |
| `DELIVERED` | `DELIVERED` |

The backend validates the transition before updating the shipment.

If the event cannot be applied because the shipment is already in a later or terminal state, the event is marked as `IGNORED`.

For valid transitions:

- Shipment status is updated.
- Shipment status history is maintained.
- Corresponding order status is updated.

Unknown shipments are not processed and result in an appropriate not-found response.

## 8. Automatic Tracking Event Generation

The mock carrier API can automatically generate tracking events after a manifest has been created.

The automatic tracking sequence is:

```text
Manifest Created
       |
       v
PICKED_UP Event
       |
       v
IN_TRANSIT Event
       |
       v
DELIVERED Event
```

The mock carrier schedules these events and sends them to the backend through the webhook endpoint.

This simulates the carrier notifying ShipHub as a parcel progresses through the delivery process.

## 9. Webhook Retry Mechanism

A webhook delivery can fail because of temporary network problems or backend unavailability.

To handle temporary failures, the mock carrier API retries webhook delivery.

The implementation supports:

- Maximum of five delivery attempts.
- Retry delays of 1, 2, 4, and 8 seconds.
- A request timeout of 5 seconds for each webhook attempt.
- Retries for network errors, HTTP 5xx responses, and HTTP 429 responses.
- No retry for other permanent HTTP 4xx responses.

### Exponential Backoff

Exponential backoff increases the waiting time between consecutive retry attempts.

| Attempt | Retry Delay |
|---|---:|
| 1 | Initial request |
| 2 | 1 second |
| 3 | 2 seconds |
| 4 | 4 seconds |
| 5 | 8 seconds |

### Retry Flow

```text
Send Webhook
     |
     v
Did Delivery Succeed?
     |
  +--+--+
  |     |
 Yes    No
  |     |
  v     v
Return  Check Error
Success |
        v
  Is Error Temporary?
        |
     +--+--+
     |     |
    Yes    No
     |     |
     v     v
  Retry   Stop
     |
     v
Wait Using
Exponential Backoff
     |
     v
Next Attempt
```

If all five attempts fail, the mock carrier records the failed delivery and returns an error response.

The mock carrier also provides a delivery inspection endpoint:

```http
GET /api/tracking-events/:eventId/delivery
```

This endpoint returns the recorded delivery attempts for an event.

## 10. Circuit Breaker

Repeatedly sending webhook requests to an unavailable backend wastes time and resources.

To prevent repeated requests during an outage, the mock carrier API implements a circuit breaker.

The circuit breaker temporarily blocks webhook delivery after repeated failures.

The implementation uses three states.

### CLOSED

- Normal webhook delivery is allowed.
- The carrier sends webhook requests to the backend.
- Failed delivery batches increase the failure count.
- Three failed delivery batches open the circuit.

### OPEN

- Webhook delivery is temporarily blocked.
- New webhook requests are rejected without attempting delivery.
- The circuit remains open for 15 seconds.
- After the waiting period, the circuit allows a recovery test.

### HALF_OPEN

- The circuit allows one recovery test request.
- Other requests are blocked while the test is running.
- If the test succeeds, the circuit returns to `CLOSED`.
- If the test fails, the circuit returns to `OPEN`.

### Circuit Breaker Flow

```text
             CLOSED
                |
                |
       3 Failed Delivery Batches
                |
                v
              OPEN
                |
                |
          Wait 15 Seconds
                |
                v
            HALF_OPEN
                |
          Recovery Test
           /        \
          /          \
      Success       Failure
        |              |
        v              v
      CLOSED          OPEN
```

### Circuit Breaker Configuration

| Setting | Value |
|---|---:|
| Failure threshold | 3 failed delivery batches |
| Open duration | 15 seconds |
| Normal delivery attempts | Maximum 5 |
| Recovery test attempts | 1 |

The circuit breaker state and delivery records are maintained in memory by the mock carrier service. They reset when the mock carrier process restarts.

### Circuit Breaker Status Endpoint

```http
GET /api/circuit-breaker
```

Example response:

```json
{
  "state": "CLOSED",
  "failureCount": 0,
  "failureThreshold": 3,
  "openDurationMs": 15000,
  "probeInProgress": false
}
```

## 11. Docker Compose Integration

The mock carrier API sends webhooks to the backend using the Docker Compose service name.

The webhook URL is configured as:

```text
http://backend:3000/webhooks/carrier
```

The backend and mock carrier communicate over the Docker Compose network.

The mock carrier uses the following environment variables:

```env
SHIPHUB_WEBHOOK_URL=http://backend:3000/webhooks/carrier
CARRIER_WEBHOOK_SECRET=your-configured-secret
```

The backend uses the same configured webhook secret to authenticate incoming requests.

The secret value should be kept in the environment configuration and must not be committed to the public repository.

## 12. Testing and Verification

The Day 14 webhook and reliability implementation was verified using curl requests, MongoDB queries, and Docker Compose.

### Test 1: Successful Tracking Event Delivery

A tracking event was sent from the mock carrier API to the backend.

The event was successfully delivered with HTTP `200 OK`.

The shipment status history showed the tracking lifecycle:

```text
PENDING
   |
   v
LABEL_CREATED
   |
   v
MANIFESTED
   |
   v
PICKED_UP
   |
   v
IN_TRANSIT
   |
   v
DELIVERED
```

### Test 2: Duplicate Event Processing

The same event ID was sent more than once.

The backend identified the existing event and prevented duplicate processing.

The duplicate request did not create another tracking event record or another shipment status history entry.

### Test 3: Retry Mechanism

The backend container was temporarily stopped to simulate backend unavailability.

A tracking event was sent from the mock carrier API.

All five delivery attempts failed with network errors.

The recorded attempt timestamps confirmed the exponential backoff delays:

- Approximately 1 second.
- Approximately 2 seconds.
- Approximately 4 seconds.
- Approximately 8 seconds.

This verified the maximum retry limit and exponential backoff implementation.

### Test 4: Circuit Breaker CLOSED State

Initially, the circuit breaker status endpoint returned:

```json
{
  "state": "CLOSED",
  "failureCount": 0,
  "failureThreshold": 3,
  "openDurationMs": 15000,
  "probeInProgress": false
}
```

Webhook delivery was allowed.

### Test 5: Circuit Breaker OPEN State

The backend was stopped, and three separate webhook delivery batches were attempted.

Each delivery batch failed after five attempts.

The failure count increased from 0 to 1, then 2, and finally 3.

The circuit breaker changed to:

```json
{
  "state": "OPEN",
  "failureCount": 3,
  "failureThreshold": 3,
  "openDurationMs": 15000,
  "probeInProgress": false
}
```

This verified that the circuit breaker opens after three failed delivery batches.

### Test 6: Circuit Breaker Recovery

The backend was restarted after the circuit breaker entered the `OPEN` state.

After the 15-second waiting period, a new tracking event was sent.

The mock carrier allowed one recovery test request.

The backend returned HTTP `200 OK`, and the circuit breaker returned to `CLOSED`.

The final webhook response confirmed:

```json
{
  "success": true,
  "message": "Tracking event delivered",
  "circuitState": "CLOSED"
}
```

The event was accepted by the backend. Its shipment transition was evaluated independently by the shipment state machine.

### Test 7: Automatic Tracking Event Processing

A new order was created, a shipping label was generated, and a manifest was created.

After manifest creation, the mock carrier automatically generated:

- `PICKED_UP`
- `IN_TRANSIT`
- `DELIVERED`

The backend received all three webhook events.

MongoDB verification confirmed that all three events had:

```text
processingStatus: PROCESSED
attempts: 1
ignoredReason: null
```

The frontend was also checked to confirm that the tracking events appeared in the order details.

This verified automatic tracking-event delivery and backend processing.

## 13. Result

The Day 14 tracking webhook and reliability functionality was implemented and verified.

The mock carrier API can send shipment tracking events to the backend.

The backend validates incoming webhook requests, identifies shipments, prevents duplicate event processing, and updates shipment and order statuses when valid.

The mock carrier API also supports retry delivery with exponential backoff and a circuit breaker to handle backend unavailability.

The circuit breaker was tested through its `CLOSED`, `OPEN`, and recovery behavior, including successful return to `CLOSED` after the backend became available again.

---


---

# Security Review and Application Hardening – Day 16

## 1. Overview

Day 16 focuses on reviewing and improving the security of the ShipHub application.

The objective is to protect seller accounts, application APIs, database operations, and sensitive configuration information.

The security review considers common web application security risks, including the OWASP Top 10.

The backend is responsible for enforcing security rules. The frontend displays appropriate messages when authentication or API requests fail.

## 2. OWASP Top 10 Security Considerations

The application security review considers the following common risks:

| Security Risk | Description | ShipHub Protection |
|---|---|---|
| Broken Access Control | Users access resources they are not authorized to access | JWT authentication and seller ownership checks |
| Cryptographic Failures | Sensitive information is not adequately protected | bcrypt password hashing and environment-based secrets |
| Injection | Untrusted input is used unsafely in database operations | Parameterized SQL queries and validated database inputs |
| Security Misconfiguration | Application security settings are missing or incorrect | Helmet security headers and controlled CORS configuration |
| Authentication Failures | Login and authentication mechanisms can be abused | JWT verification and login rate limiting |
| Security Logging and Monitoring Failures | Security-related errors are not handled appropriately | Controlled error logging and generic client-facing errors |

These controls address selected risks relevant to the current ShipHub implementation. They do not represent a certification of complete OWASP Top 10 compliance.

## 3. Input Validation

Backend validation is important because frontend validation alone cannot protect an API.

A client can send requests directly to the backend without using the frontend.

ShipHub validates incoming authentication requests before processing them.

The validation includes:

- Required fields.
- Correct data types.
- Valid email format.
- Password length requirements.
- Maximum password byte length for bcrypt compatibility.
- Valid seller information.
- Rejection of unexpected fields.

The application also uses a JSON request body size limit to reduce the risk of excessively large request bodies.

Invalid input is rejected with appropriate error responses.

## 4. Authentication and Authorization

ShipHub uses JWT-based authentication.

The authentication process includes:

1. A seller submits login credentials.
2. The backend retrieves the seller account.
3. bcrypt compares the submitted password with the stored password hash.
4. The backend generates a signed JWT after successful authentication.
5. The frontend stores the authentication information for the active session.
6. The frontend sends the JWT with protected API requests.
7. The backend verifies the JWT before granting access.

JWT verification checks the signature, expiration, permitted signing algorithm, seller role, and seller ID.

Missing, invalid, or expired tokens are rejected.

## 5. Seller Ownership Protection

Authentication identifies the logged-in seller. Authorization determines which records that seller can access.

ShipHub checks seller ownership before allowing access to private resources.

Examples:

- A seller can access their own orders.
- A seller can access shipments belonging to their orders.
- A seller cannot access another seller's private orders.
- A seller cannot access another seller's shipments by changing an ID in a request.

The backend uses the authenticated seller identity when performing ownership checks.

This helps prevent broken access control and unauthorized resource access.

## 6. Password and Secret Management

Passwords are hashed using bcrypt before being stored.

Plain-text passwords are not returned in API responses.

Sensitive configuration values are maintained through environment variables.

Important configuration includes:

- JWT signing secret.
- Database credentials.
- Carrier webhook shared secret.
- Database connection settings.

Actual secrets must not be committed to GitHub.

The project uses:

- `.env` for local environment configuration.
- `.env.example` for placeholder configuration documentation.
- `.gitignore` to exclude actual environment files.

The example environment file must contain placeholders rather than real credentials or signing secrets.

If a real secret has been exposed, it must be rotated.

## 7. API Rate Limiting

Login endpoints can be targeted by repeated automated requests.

ShipHub uses Express rate limiting to restrict repeated authentication attempts.

The login rate-limit configuration is:

| Setting | Value |
|---|---|
| Maximum login attempts | 10 |
| Time window | 15 minutes |
| HTTP response after limit | 429 Too Many Requests |

Seller registration also has a separate rate limit.

The webhook endpoint has a separate request limit to reduce excessive incoming requests.

### Login Rate-Limit Flow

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

The frontend displays the backend's error message when the login rate limit is reached.

## 8. Webhook Security

The mock carrier API sends tracking events to the ShipHub backend.

The webhook endpoint is:

```http
POST /webhooks/carrier
```

The backend authenticates webhook requests using a shared secret.

The secret is sent through the `x-webhook-secret` request header.

The backend:

1. Checks whether the webhook secret is configured.
2. Validates the received secret.
3. Uses timing-safe comparison.
4. Rejects requests with an invalid secret.
5. Validates the tracking event before processing it.

Webhook authentication prevents unauthorized clients from submitting tracking updates.

## 9. Secure Error Handling

The backend handles invalid requests and unexpected failures without unnecessarily exposing internal implementation details.

Security improvements include:

- Generic messages for unexpected server errors.
- Controlled error logging.
- Handling malformed JSON requests.
- Handling oversized request bodies.
- Handling database and validation errors.
- Avoiding sensitive query strings in request logs.
- Avoiding exposure of internal shipment processing errors.

The application also uses Helmet to configure common HTTP security headers.

## 10. Frontend Security Error Handling

The React frontend handles login failures returned by the backend.

The login page displays appropriate messages for:

| Situation | Frontend Message |
|---|---|
| Invalid credentials | Invalid email or password |
| Too many login attempts | Too many login attempts. Please try again after 15 minutes. |
| Backend unavailable | Unable to connect to ShipHub. Please try again. |
| Other login failures | Appropriate backend error message |

The frontend does not replace backend security checks. Authentication and authorization are always enforced by the backend.

## 11. Security Testing and Verification

The following security-related checks were performed during Day 16.

### Test 1: Login Rate Limiting

Repeated login requests were sent using curl.

After restarting the backend to reset the in-memory rate limiter, the following results were observed:

| Attempt | HTTP Status | Result |
|---|---:|---|
| 1–10 | 401 | Requests reached authentication and invalid credentials were rejected |
| 11–12 | 429 | Further login attempts were blocked |

This confirmed that the configured limit of 10 login attempts per 15 minutes was working.

### Test 2: Frontend Production Build

The frontend production build was executed:

```bash
cd shiphub-frontend
npm run build
```

The build completed successfully.

The TypeScript compilation and Vite production build both passed.

### Additional Security Verification Checklist

The following checks should also be verified and recorded before final security sign-off:

- [ ] Protected orders endpoint rejects requests without a JWT.
- [ ] Protected sellers endpoint rejects requests without a JWT.
- [ ] Invalid and expired JWTs are rejected.
- [ ] Cross-seller order access is rejected.
- [ ] Cross-seller shipment access is rejected.
- [ ] Webhook requests without a valid secret are rejected.
- [ ] Invalid request bodies are rejected.
- [ ] Actual environment files are excluded from Git.
- [ ] No real secrets are committed to the repository.
- [ ] Existing backend automated tests pass.
- [ ] Existing application functionality still works.

## 12. Result

Day 16 introduced security hardening measures across the ShipHub backend and frontend.

The implementation includes JWT verification, seller ownership checks, authentication input validation, password hashing, environment-based secret configuration, login rate limiting, webhook authentication, controlled error handling, and security headers.

The frontend was updated to display meaningful login errors, including rate-limit responses.

The frontend production build passed, and the login rate-limit test confirmed that the first ten attempts reached authentication while subsequent attempts were blocked with HTTP 429.

The remaining security checklist items should be verified before declaring the complete security review finished.

---

# Request Validation and Error Handling

The backend validates incoming requests and handles invalid input.

Examples of validation scenarios:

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

Appropriate HTTP status codes and GraphQL errors are returned for validation errors, authentication failures, authorization failures, conflicts, missing resources, and database availability errors.

---

# Database Schema

The PostgreSQL database contains three main tables.

## Sellers

Stores seller information, including:

- Seller code
- Name
- Contact email
- City
- Pickup pincode
- Active status

## Carriers

Stores carrier information, including:

- Carrier code
- Name
- Tracking URL template
- Active status

## Seller_Carriers

Maintains relationships between sellers and carriers using foreign keys.

The SQL schema file is available at:

```text
shiphub-backend/database/schema.sql
```

It includes:

- CREATE TABLE statements.
- Primary and foreign key constraints.
- Sample INSERT statements.
- SQL JOIN queries.
- SQL GROUP BY queries.

MongoDB stores orders, shipments, manifests, and tracking events using Mongoose models.

---

# Database Verification

After performing API requests, verify that records are stored correctly.

## MongoDB

Connect to MongoDB:

```bash
docker compose exec mongodb mongosh
```

Select the database and inspect collections:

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

## PostgreSQL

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

# Testing

The backend uses Jest for automated API and database integration tests.

## 1. Start the Test Environment

Navigate to the backend folder:

```bash
cd shiphub-backend
```

Start the backend and databases using the test Docker Compose override:

```bash
docker compose -f docker-compose.yaml -f docker-compose.test.yaml up -d
```

Check that the containers are running and the databases are healthy:

```bash
docker compose -f docker-compose.yaml -f docker-compose.test.yaml ps
```

The test configuration exposes database ports only on localhost:

- MongoDB: `127.0.0.1:27017`
- PostgreSQL: `127.0.0.1:5433`

## 2. Prepare the PostgreSQL Test Database

Create the test database once:

```bash
docker compose exec postgres psql -U shiphub -d postgres -c "CREATE DATABASE shiphub_test;"
```

Initialize its tables and sample data:

```bash
docker compose exec -T postgres psql -U shiphub -d shiphub_test < database/schema.sql
```

The PostgreSQL tests use `shiphub_test`, keeping test data separate from the main `shiphub` database.

## 3. Run the Test Suite

Run all backend tests:

```bash
npm test -- --runInBand
```

To check for open handles:

```bash
npm test -- --runInBand --detectOpenHandles
```

## 4. Test Coverage

The automated tests cover:

- Order creation and retrieval.
- Order pagination and filtering.
- Idempotency and duplicate request handling.
- Seller API operations.
- Carrier API operations.
- Request validation and error handling.
- MongoDB and PostgreSQL database integration.

Additional Day 13 and Day 14 scenarios were verified through GraphQL operations, webhook requests, and Docker Compose testing.

These included:

- Label generation and duplicate label request protection.
- Manifest creation.
- Valid and invalid shipment status transitions.
- Order status synchronization.
- Persistence after backend restart.
- Successful tracking webhook delivery.
- Duplicate tracking event handling.
- Webhook retry behavior and exponential backoff.
- Circuit breaker state changes and recovery.
- Automatic tracking event generation and processing.

Authentication and authorization scenarios include:

- Seller registration and login.
- Password verification.
- JWT validation.
- Protected API access.
- Seller ownership checks.

**Note:** Start the test environment and prepare the PostgreSQL test database before running the tests. The test database setup commands need to be performed only during initial setup.

---

# Frontend Production Build

Navigate to the frontend folder:

```bash
cd shiphub-frontend
```

Run the production build:

```bash
npm run build
```

The frontend displays data received from the backend, while the backend handles API requests, authentication, authorization, and database operations.

## Frontend Features

- Seller registration and login.
- Protected application routes.
- Logout.
- Create new orders.
- View the list of orders.
- Open individual orders to view their details.
- Display loading messages while fetching data.
- Show error messages when API requests fail.
- Handle requests for routes that do not exist.
- Compare available shipping rates.
- Select a preferred shipping service.
- Generate and view shipping labels.
- View shipment and manifest information.
- View carrier tracking events.

## Environment Configuration

ShipHub uses environment variables to manage configuration across development, testing, and Docker environments.

### Configuration Files

- `shiphub-backend/.env` – Backend configuration and credentials.
- `shiphub-backend/.env.example` – Backend environment variable template.
- `shiphub-frontend/.env` – Frontend API configuration.
- `shiphub-frontend/.env.example` – Frontend environment variable template.
- `CONFIGURATION.md` – Detailed environment configuration documentation.

### Setup

1. Copy the example environment files:

   ```bash
   cp shiphub-backend/.env.example shiphub-backend/.env
   cp shiphub-frontend/.env.example shiphub-frontend/.env
   ```

2. Update the backend `.env` with your local database credentials and strong random secrets. Never commit actual secrets.

3. Start the Docker services:

   ```bash
   cd shiphub-backend
   docker compose up -d
   ```

4. Check the running containers:

   ```bash
   docker compose ps
   ```

5. View service logs:

   ```bash
   docker compose logs --tail=50 backend carrier-api
   ```

### Security Practices

- Actual `.env` files are excluded from Git.
- `.env.example` files contain placeholders, not actual credentials.
- Frontend `VITE_` variables are public and must never contain secrets.
- Backend credentials are supplied through runtime environment variables.
- Docker `.dockerignore` files prevent environment files from being copied into images.
- Production environments should use separate credentials and a secure secrets-management solution.

For detailed environment variables and Docker networking information, see [`CONFIGURATION.md`](CONFIGURATION.md).

---

# Conclusion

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

The application provides a foundation for managing orders, sellers, carriers, shipping fulfilment, authentication, and reliable shipment tracking workflows.
