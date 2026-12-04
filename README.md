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

Pagination example:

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

---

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

The tests cover order API functionality and pagination, along with the other configured test cases.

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

This checks TypeScript compilation and generates the production build.

---

## Key Concepts Implemented

- REST API architecture
- Controller-Service separation
- MongoDB and Mongoose
- PostgreSQL relational database
- SQL JOIN and GROUP BY
- Database relationships and constraints
- Request validation
- Error handling
- Idempotency
- Pagination and filtering
- Jest testing
- Docker and Docker Compose
- Environment-based configuration
- React components and hooks
- TypeScript interfaces
- Frontend API integration

---