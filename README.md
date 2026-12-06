# ShipHub – Shipping Management System

ShipHub is a full-stack shipping management application that helps manage customer orders, sellers, and shipping carriers.

The application provides an interface to create and view orders, manage seller and carrier information, and maintain relationships between sellers and their available carriers.

## Features

### 1. Order Management
- Create new shipping orders.
- View all orders.
- View individual order details.
- Filter orders by status.
- Paginate order records.
- Use idempotency keys to prevent duplicate order creation.
- Generate unique order IDs.
- Update existing orders.

### 2. Seller Management
- Create sellers.
- View all sellers.
- View seller information.
- Update seller details.
- Delete sellers.
- Manage seller active/inactive status.

### 3. Carrier Management
- Create carriers.
- View all carriers.
- View carrier information.
- Update carrier details.
- Delete carriers.
- Manage carrier active/inactive status.
- Store tracking URL templates.

### 4. Carrier Rate Shopping
- Integrate a separate mock carrier REST API.
- Retrieve shipping rates based on pickup and delivery locations.
- Calculate rates using package weight and dimensions.
- Support multiple carrier options and shipping services.
- Display carrier names, service types, prices, and estimated delivery times.
- Allow sellers to compare available shipping options.
- Allow sellers to select a preferred shipping service.
- Store the selected shipping service with the corresponding order.
- Handle unavailable services, carrier failures, and API timeouts.


### 5. Database Management
- MongoDB stores order information.
- PostgreSQL stores sellers, carriers, and seller-carrier relationships.
- Primary key and foreign key constraints maintain relational integrity.
- SQL JOIN and GROUP BY queries demonstrate relational data retrieval.

### 6. Pagination and Filtering
- Display orders page by page.
- Select the number of records per page.
- Filter orders using their status.
- Navigate between pages.

### 7. Docker
- Run the backend with MongoDB and PostgreSQL using Docker Compose.
- Use Docker volumes for database persistence.
- Automatically initialize the PostgreSQL schema when using a fresh database volume.
- Configure services using environment variables.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express.js |
| Order Database | MongoDB, Mongoose |
| Relational Database | PostgreSQL |
| API Communication | REST API, GraphQL |
| GraphQL Server | Apollo Server |
| Testing | Jest |
| Containerization | Docker, Docker Compose |
| Version Control | Git, GitHub |
| Mock Carrier Service | Node.js, Express.js, REST API |


### Carrier Integration Architecture

The carrier rate-shopping feature uses a separate mock carrier service.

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

**Responsibilities:**

- **Frontend:** Allows sellers to create shipment orders, compare rates, and select a shipping service.
- **GraphQL Backend:** Handles rate-shopping queries and carrier selection.
- **Carrier Rate Service:** Communicates with the external carrier API and handles timeouts and errors.
- **Mock Carrier API:** Generates shipping rates based on shipment details and provides simulated carrier responses.
- **MongoDB:** Stores order details, package information, delivery address, and selected shipping service.
- **PostgreSQL:** Stores seller information, carrier information, and seller-carrier relationships.

### Database Responsibilities

**MongoDB**
- Stores order information.
- Uses Mongoose schemas.
- Supports order creation, retrieval, and updates.
- Uses a unique idempotency key to prevent duplicate order creation.

**PostgreSQL**
- Stores seller information.
- Stores carrier information.
- Stores seller-carrier relationships.
- Uses primary keys and foreign keys.
- Supports SQL JOIN and GROUP BY queries.

### API Responsibilities

**REST API**
- Provides endpoints for orders, sellers, and carriers.
- Handles HTTP requests through Express controllers.
- Uses service functions to perform business operations.

**GraphQL API**
- Provides a single `/graphql` endpoint.
- Uses Apollo Server to process GraphQL queries and mutations.
- Uses resolvers to connect GraphQL operations to existing service functions.
- Retrieves orders from MongoDB and sellers from PostgreSQL.
- Allows clients to request only the fields they need.

Both REST and GraphQL share the same underlying services and database records.

## Prerequisites

Install the following before running the application:

- Node.js 22 or newer
- npm
- Docker
- Docker Compose

---

## Environment Configuration

### Backend

Navigate to the backend folder:

```bash
cd shiphub-backend
```

Create the environment file:

```bash
cp .env.example .env
```

Configure the required environment variables in `.env` according to `.env.example`.

### Frontend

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

## Running the Application with Docker Compose

Navigate to the backend folder:

```bash
cd shiphub-backend
```

Build and start the backend and database services:

```bash
docker compose up --build -d
```

Docker Compose starts the configured services:

- Backend API
- MongoDB
- PostgreSQL

Check running containers:

```bash
docker compose ps
```

View application logs:

```bash
docker compose logs -f
```
To stop the services:

```bash
docker compose down
```

Named Docker volumes are used to preserve database data across container restarts.

**Note:** Do not use `docker compose down -v` when you want to preserve database data.

---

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

To initialize the database from scratch, run:

```bash
docker compose down -v
docker compose up --build -d
```

**Warning:** The `down -v` command deletes existing Docker volume data. Use it only when you intentionally want to recreate the database.

To preserve existing database data, run:

```bash
docker compose up --build -d
```

---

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


Make sure the backend and databases are running before using the frontend.

### 1. Orders API

**Base URL:**

```text
http://localhost:3000
```

| Method | Endpoint | Description |
|---|---|---|
| POST | `/orders` | Create an order |
| GET | `/orders` | Get all orders |
| GET | `/orders/:id` | Get an order by ID |
| PATCH | `/orders/:id` | Update an existing order |

#### Create an Order

**Endpoint:** `POST http://localhost:3000/orders`

The request requires an `Idempotency-Key` header to prevent duplicate order creation.

**Request headers:**

```http
Content-Type: application/json
Idempotency-Key: unique-request-key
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
-H "Idempotency-Key: unique-request-key" \
-d '{"customer":"John Smith","product":"Laptop"}'
```

#### Response Examples

**1. 201 Created – New order created successfully**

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

**2. 200 OK – Duplicate request with the same key and same data**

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

**3. 409 Conflict – Same key used with different request data**

```json
{
  "success": false,
  "message": "Idempotency key already used with different request data"
}
```

**4. 400 Bad Request – Validation errors**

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

#### Get All Orders

**Endpoint:** `GET http://localhost:3000/orders`

Returns the list of orders.

**Order filtering example:**

```text
GET /orders?status=PENDING
```

**Pagination example:**

```text
GET /orders?page=1&limit=10
```

#### Get an Order by ID

**Endpoint:**

```text
GET http://localhost:3000/orders/:id
```

Example:

```text
GET http://localhost:3000/orders/ORD-generated-uuid
```

Returns the requested order if it exists.

**404 Not Found:** Returned when the requested order does not exist.

#### Update an Order

**Endpoint:** `PATCH http://localhost:3000/orders/:id`

Example:

```bash
curl -X PATCH http://localhost:3000/orders/ORD-generated-uuid \
-H "Content-Type: application/json" \
-d '{"customer":"Updated Customer"}'
```

Updates the specified order if it exists.

#### Idempotency Behavior

- A new idempotency key allows a new order to be created.
- Reusing the same key with the same request data returns the existing order.
- Reusing the same key with different request data returns `409 Conflict`.
- Idempotency prevents duplicate orders when clients retry requests after network failures.

### 2. Sellers API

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

### 3. Carriers API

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

## GraphQL API Integration

### 1. Overview

GraphQL was integrated into the existing ShipHub backend using Apollo Server.

It allows clients to retrieve and modify order and seller information through a single GraphQL endpoint.

GraphQL works alongside the existing REST APIs without replacing them.

### 2. GraphQL Configuration

**Endpoint:**

```text
POST http://localhost:3000/graphql
```

**Request Header:**

```http
Content-Type: application/json
```

GraphQL was configured using:

- `@apollo/server`
- `graphql`
- `@as-integrations/express5`

### 3. GraphQL Architecture

The GraphQL implementation follows this flow:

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
      --------------------
      |                  |
      v                  v
   MongoDB           PostgreSQL
    Orders       Sellers and Carriers
```

Resolvers call existing service functions instead of directly accessing the database. This avoids duplicating business logic.

### 4. GraphQL Schema

The schema defines the available types, queries, and mutations.

**Main Types:**

| Type | Description |
|---|---|
| `Order` | Represents an order |
| `Seller` | Represents a seller |
| `ShippingAddress` | Represents shipping address details |
| `OrderPage` | Represents paginated order results |
| `OrderStatus` | Defines valid order statuses |
| `ShippingAddressInput` | Input for shipping address information |
| `UpdateOrderInput` | Input for updating an order |

The Order type also supports a relationship with Seller through `sellerId` and the nested `seller` field.

### Database Mapping

| GraphQL Resource | Database |
|---|---|
| Orders | MongoDB |
| Sellers | PostgreSQL |

### 5. GraphQL Queries

Queries retrieve data without modifying database records.

| Query | Description |
|---|---|
| `orders` | Retrieves orders with pagination and optional status filtering |
| `order(id)` | Retrieves a specific order |
| `sellers` | Retrieves all sellers |
| `seller(id)` | Retrieves a specific seller |

#### Retrieve Orders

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

#### Retrieve a Specific Order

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

#### Retrieve Sellers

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

#### Retrieve a Specific Seller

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

### 6. GraphQL Mutations

Mutations are used to create and modify records.

| Mutation | Description |
|---|---|
| `createOrder` | Creates a new order |
| `updateOrder` | Updates an existing order |

#### Create an Order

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

#### Update an Order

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

### 7. Error Handling

GraphQL handles invalid input and missing records.

Examples:

- Invalid IDs return a `BAD_USER_INPUT` error.
- Missing records return `null`.
- Empty update inputs are rejected.
- Nonexistent sellers are rejected during order creation.
- Meaningful error messages are returned for invalid operations.

### 8. REST and GraphQL Integration

Both APIs access the same underlying services and databases.

The following integration scenarios were tested:

1. Retrieved orders through REST and GraphQL.
2. Retrieved sellers through REST and GraphQL.
3. Updated an order through GraphQL and verified the changes through REST.
4. Updated an order through REST and verified the changes through GraphQL.
5. Verified that GraphQL retrieves seller information from PostgreSQL.
6. Verified that GraphQL retrieves order information from MongoDB.

These tests confirmed that changes made through one API are reflected when the same records are retrieved through the other API.

### 9. GraphQL Testing

GraphQL operations were tested using HTTP POST requests with curl.

Example:

```bash
curl -X POST http://localhost:3000/graphql \
-H "Content-Type: application/json" \
-d '{"query":"{ sellers { id name city sellerCode } }"}'
```

The endpoint returned the expected seller information from PostgreSQL.

### 10. GraphQL Benefits

- Retrieves multiple related resources in one request.
- Allows clients to select the required fields.
- Uses a defined schema and type system.
- Supports queries and mutations.
- Reuses existing backend service functions.
- Works alongside REST APIs.
---


---

## Carrier Integration and Shipping Rate Shopping – Day 12

### 1. Overview

A carrier integration feature was implemented to allow sellers to compare shipping options from different carriers before selecting a preferred shipping service.

A separate mock carrier API was created to simulate third-party shipping carrier communication.

The backend communicates with this service through REST API requests, while the frontend uses GraphQL to retrieve and select shipping rates.

### 2. Architecture

The carrier integration follows this communication flow:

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

### 3. Mock Carrier API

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

### 4. Multiple Carrier Options

The mock service supports multiple carrier options and returns different shipping prices and delivery estimates.

For example, the application can display:

| Carrier | Service | Price | Estimated Delivery |
|---|---|---:|---|
| Swift Post | Standard | INR 51.00 | 2 days |
| Mock Express | Express | Based on rate response | Based on rate response |

The actual available options depend on active carrier configuration and the shipment information.

### 5. Backend Integration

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

### 6. Rate Shopping with GraphQL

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

### 7. Order and Shipment Information

Orders support additional shipment information:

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

### 8. Error Handling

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

### 9. Docker Compose Integration

The mock carrier service was added as a separate service in the existing Docker Compose configuration.

The application now includes:

- MongoDB
- PostgreSQL
- Backend
- Mock Carrier API

The backend communicates with the mock carrier service using its Docker Compose service name and internal port.

The carrier API has a health check, and the backend waits for the carrier service to become healthy before starting.

### 10. Environment Configuration

The following environment variables are used for carrier integration:

```env
CARRIER_API_URL=http://carrier-api:4000
CARRIER_API_TIMEOUT_MS=2500
MOCK_CARRIER_FAIL=false
MOCK_CARRIER_DELAY_MS=0
```

These settings configure the carrier API URL, request timeout, failure simulation, and simulated response delay.

### 11. Testing and Verification

The following scenarios were tested:

1. Created a new order with seller, delivery address, and package dimensions.
2. Retrieved shipping rates for the created order.
3. Compared available carrier prices and delivery estimates.
4. Selected a preferred carrier service.
5. Verified that the selected shipping service appeared in the order details.
6. Verified active carrier configuration.
7. Tested carrier failure and timeout simulation.
8. Verified that the frontend production build completed successfully.
9. Ran the backend automated test suite and confirmed that all test cases passed.

### 12. Result

The carrier rate-shopping feature was integrated into ShipHub.

Sellers can create shipment orders, retrieve available shipping options, compare carrier prices and delivery estimates, and select a preferred shipping service.

The selected shipping service is associated with the correct order and stored in MongoDB.

The mock carrier API runs independently and communicates with the backend through Docker Compose networking.


## Request Validation and Error Handling

The backend validates incoming requests and handles invalid input.

Examples of validation scenarios:

- Missing required fields.
- Invalid seller or carrier data types.
- Invalid order IDs.
- Non-existing records.
- Invalid order status.
- Invalid pagination values.
- Invalid tracking URL.
- Duplicate idempotency keys.
- Malformed JSON request bodies.

Appropriate HTTP status codes are returned for validation errors, conflicts, missing resources, and database availability errors.

---

## Database Schema

The PostgreSQL database contains three main tables.

### Sellers

Stores seller information, including:
- Seller code
- Name
- Contact email
- City
- Pickup pincode
- Active status

### Carriers

Stores carrier information, including:
- Carrier code
- Name
- Tracking URL template
- Active status

### Seller_Carriers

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

---

## Database Verification

After performing API requests, verify that records are stored correctly.

### MongoDB

Connect to MongoDB:

```bash
docker compose exec mongodb mongosh
```

Select the database and inspect collections:

```javascript
use shiphub
show collections
```

### PostgreSQL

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

## Testing

The backend uses Jest for automated API and database integration tests.

### 1. Start the test environment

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

### 2. Prepare the PostgreSQL test database

Create the test database once:

```bash
docker compose exec postgres psql -U shiphub -d postgres -c "CREATE DATABASE shiphub_test;"
```

Initialize its tables and sample data:

```bash
docker compose exec -T postgres psql -U shiphub -d shiphub_test < database/schema.sql
```

The PostgreSQL tests use `shiphub_test`, keeping test data separate from the main `shiphub` database.

### 3. Run the test suite

Run all backend tests:

```bash
npm test -- --runInBand
```

To check for open handles:

```bash
npm test -- --runInBand --detectOpenHandles
```

### 4. Test coverage

The tests cover:

- Order creation and retrieval.
- Order pagination and filtering.
- Idempotency and duplicate request handling.
- Seller API operations.
- Carrier API operations.
- Request validation and error handling.
- MongoDB and PostgreSQL database integration.

Order tests use the MongoDB test database `shiphub_test`. Seller and carrier tests use the PostgreSQL test database `shiphub_test`.

**Note:** Start the test environment and prepare the PostgreSQL test database before running the tests. The test database setup commands need to be performed only during initial setup.


## Frontend Production Build

Navigate to the frontend folder:

```bash
cd shiphub-frontend
```

Run the production build:

```bash
npm run build
```

The frontend displays data received from the backend, while the backend handles API requests and database operations.

### Frontend Features

- Create new orders.
- View the list of orders.
- Open individual orders to view their details.
- Display loading messages while fetching data.
- Show error messages when API requests fail.
- Handle requests for routes that do not exist.

---

## Conclusion

ShipHub demonstrates a full-stack shipping management system using React, Node.js, Express, GraphQL, MongoDB, and PostgreSQL.

The project covers REST API development, GraphQL integration, relational and NoSQL database operations, seller and carrier management, idempotency, request validation, automated testing, and Docker-based application setup.

The carrier integration feature additionally demonstrates third-party REST API communication, mock carrier services, shipping rate calculation, rate comparison, carrier selection, timeout handling, and external service error handling.

The application provides a foundation for managing orders, sellers, carriers, and shipping fulfilment workflows.