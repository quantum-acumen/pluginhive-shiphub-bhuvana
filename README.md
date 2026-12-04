# ShipHub – Shipping Management System

ShipHub is a full-stack shipping management application that helps manage customer orders, sellers, and shipping carriers.

The application provides an interface to create and view orders, manage seller and carrier information, and maintain the relationship between sellers and their available carriers.

## Features

### 1. Order Management
- Create new shipping orders.
- View all orders.
- View individual order details.
- Filter orders by status.
- Paginate order records.
- Use idempotency keys to prevent duplicate order creation.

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

### 4. Database Management
- MongoDB stores order information.
- PostgreSQL stores sellers, carriers, and seller-carrier relationships.
- Primary key and foreign key constraints maintain relational integrity.
- SQL JOIN and GROUP BY queries demonstrate relational data retrieval.

### 5. Pagination and Filtering
- Display orders page by page.
- Select the number of records per page.
- Filter orders using their status.
- Navigate between pages.

### 6. Docker
- Dockerize the backend application.
- Run the backend with MongoDB and PostgreSQL using Docker Compose.
- Use Docker volumes for database persistence.
- Configure services using environment variables.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express.js |
| Order Database | MongoDB, Mongoose |
| Relational Database | PostgreSQL |
| API Communication | REST API |
| Testing | Jest |
| Containerization | Docker, Docker Compose |
| Version Control | Git, GitHub |

---

## Architecture

ShipHub uses a separated frontend and backend architecture.

```text
                 User
                   |
                   v
          React + TypeScript
             Frontend
                   |
              REST APIs
                   |
                   v
           Node.js + Express
              Backend
                   |
          -------------------
          |                 |
          v                 v
       MongoDB          PostgreSQL
          |                 |
       Orders       Sellers and Carriers
                            |
                     Seller-Carriers
                      Relationship
```

### Database Responsibilities

**MongoDB**
- Stores orders.
- Uses Mongoose schemas.
- Supports order creation and retrieval.
- Uses an idempotency key to prevent duplicate order creation.

**PostgreSQL**
- Stores seller information.
- Stores carrier information.
- Stores seller-carrier relationships.
- Uses primary keys and foreign keys.
- Supports SQL JOIN and GROUP BY queries.

---

## Prerequisites

Install the following before running the application:

- Node.js 20.19 or newer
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


### Frontend

Navigate to the frontend folder:

```bash
cd shiphub-frontend
```

Create the frontend environment file:

```bash
cp .env.example .env
```

## Running the Application with Docker Compose

Navigate to the backend folder:

```bash
cd shiphub-backend
```

Build and start the backend and database services:

```bash
docker compose up --build
```

Docker Compose starts the configured services, including:

- Backend API
- MongoDB
- PostgreSQL

To check running containers:

```bash
docker compose ps
```

To view application logs:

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

---
### PostgreSQL Schema Initialization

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

To initialize the database from scratch (this deletes existing PostgreSQL volume data), run:

```bash
docker compose down -v
docker compose up --build
```

To preserve existing database data, simply use:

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

## API Endpoints

Base URL:

```text
http://localhost:3000
```

### Orders API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/orders` | Create an order |
| GET | `/orders` | Get all orders |
| GET | `/orders/:id` | Get order by ID |

Order creation requires an `Idempotency-Key` header.

Example:

```http
POST /orders
Content-Type: application/json
Idempotency-Key: unique-request-key
```

Request body:

```json
{
  "customer": "John",
  "product": "Laptop"
}
```

Verify seller records:
## Available API Endpoints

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

## 4.  Idempotency Testing


| Test | Action | Expected Result |
|---|---|---|
| First request | Send a new request with an idempotency key | Shipment created |
| Duplicate request | Repeat the same request with the same key | Existing result returned without creating a duplicate |
| Different request body | Reuse the same key with different data | Conflict response |
| New idempotency key | Send a request with a new key | Request processed separately |

### Shipment Validation

Test:

- Missing tracking number.
- Tracking number shorter than 5 characters.
- Tracking number longer than 40 characters.
- Unknown request fields.
- Invalid order ID.
- Non-existing order ID.

## 5. Seller API Testing

| Method | Request | URL |
|---|---|---|
| GET | Get All Sellers | `{{baseUrl}}/sellers` |
| GET | Get Seller By ID | `{{baseUrl}}/sellers/{{sellerId}}` |
| POST | Create Seller | `{{baseUrl}}/sellers` |
| PUT | Update Seller | `{{baseUrl}}/sellers/{{sellerId}}` |

### Example Create Seller Request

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

## 6. Carrier API Testing

| Method | Request | URL |
|---|---|---|
| GET | Get All Carriers | `{{baseUrl}}/carriers` |
| GET | Get Carrier By ID | `{{baseUrl}}/carriers/{{carrierId}}` |
| POST | Create Carrier | `{{baseUrl}}/carriers` |
| PUT | Update Carrier | `{{baseUrl}}/carriers/{{carrierId}}` |

### Example Create Carrier Request

```json
{
  "carrier_code": "TEST-CARRIER",
  "name": "Test Carrier",
  "tracking_url_template": "https://example.com/track/{trackingNumber}",
  "is_active": true
}
```

## 7. Negative Testing

The following scenarios should also be verified:

| Module | Test Scenario |
|---|---|
| Orders | Missing required fields |
| Orders | Invalid order ID |
| Orders | Non-existing order |
| Orders | Invalid status |
| Orders | Invalid pagination values |
| Shipments | Missing tracking number |
| Shipments | Invalid tracking number length |
| Shipments | Unknown request fields |
| Shipments | Duplicate idempotency key |
| Sellers | Missing required fields |
| Sellers | Invalid seller ID |
| Carriers | Missing required fields |
| Carriers | Invalid tracking URL |
| Carriers | Invalid carrier ID |

## 8. Database Verification

After performing API requests, verify that the records are stored correctly.

### MongoDB

```bash
docker compose exec mongodb mongosh
```

Select the database and inspect its collections:

```javascript
use shiphub
show collections
```

### PostgreSQL

```bash
docker compose exec postgres psql -U shiphub -d shiphub
```

Verify seller records:

```text
GET /orders?page=1&limit=10
```

Status filtering example:

```text
GET /orders?status=PENDING
```

Supported order statuses:

- PENDING
- PROCESSING
- SHIPPED
- DELIVERED
- CANCELLED

### Sellers API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/sellers` | Create a seller |
| GET | `/sellers` | Get all sellers |
| GET | `/sellers/:id` | Get seller by ID |
| PUT | `/sellers/:id` | Update seller |
| DELETE | `/sellers/:id` | Delete seller |

### Carriers API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/carriers` | Create a carrier |
| GET | `/carriers` | Get all carriers |
| GET | `/carriers/:id` | Get carrier by ID |
| PUT | `/carriers/:id` | Update carrier |
| DELETE | `/carriers/:id` | Delete carrier |


## Database Schema

The PostgreSQL database contains the following tables:

### Sellers

Stores seller information, including seller code, name, email, city, pickup pincode, and active status.

### Carriers

Stores carrier information, including carrier code, name, tracking URL template, and active status.

### Seller_Carriers

Maintains the relationship between sellers and carriers using foreign keys.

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

## Testing

Navigate to the backend folder:

```bash
cd shiphub-backend
```

Run the Jest test suite:

```bash
npm test -- --runInBand
```

The tests cover order creation, retrieval, pagination, filtering, idempotency, seller API operations, and carrier API operations using MongoDB and PostgreSQL test databases.

---

## Frontend Production Build

Navigate to the frontend folder:

```bash
cd shiphub-frontend
```

Run:

```bash
npm run build
```

The frontend displays data received from the backend, while the backend handles API requests and database operations.
1. Create new orders through the backend API.
2. View the list of orders.
3. Open an individual order to view its details.
4. Display loading messages while fetching data.
5. Show error messages when API requests fail.
6. Handle requests for routes that do not exist.# pluginhive-shiphub-bhuvana
