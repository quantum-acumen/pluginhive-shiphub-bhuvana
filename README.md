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
- Stores order information.
- Uses Mongoose schemas.
- Supports order creation and retrieval.
- Uses a unique idempotency key to prevent duplicate order creation.

**PostgreSQL**
- Stores seller information.
- Stores carrier information.
- Stores seller-carrier relationships.
- Uses primary keys and foreign keys.
- Supports SQL JOIN and GROUP BY queries.

---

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

---

### 1. Orders API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/orders` | Create an order |
| GET | `/orders` | Get all orders |
| GET | `/orders/:id` | Get an order by ID |

Order creation requires an `Idempotency-Key` header.

Example:

```http
POST /orders
Content-Type: application/json
Idempotency-Key: unique-request-key
```

The request body must contain the required fields accepted by the order API.

**Idempotency behavior:**
- A new key allows a new order to be created.
- Reusing the same key with the same request returns the existing order.
- Reusing the same key with different request data returns a conflict response.
- Concurrent requests with the same key are handled by checking for the existing order.

**Order filtering example:**

```text
GET /orders?status=PENDING
```

**Pagination example:**

```text
GET /orders?page=1&limit=10
```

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

Navigate to the backend folder:

```bash
cd shiphub-backend
```

Run the Jest test suite:

```bash
npm test -- --runInBand
```

To check for open handles:

```bash
npm test -- --runInBand --detectOpenHandles
```

The tests cover:

- Order creation and retrieval.
- Order pagination and filtering.
- Idempotency and duplicate request handling.
- Seller API operations.
- Carrier API operations.
- Request validation and error handling.
- MongoDB and PostgreSQL database integration.

The seller and carrier tests use a PostgreSQL test database, while order tests use MongoDB.

---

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

ShipHub demonstrates a full-stack shipping management system using React, Node.js, Express, MongoDB, and PostgreSQL.

The project covers REST API development, relational database design, NoSQL database operations, idempotency, request validation, automated testing, and Docker-based application setup.