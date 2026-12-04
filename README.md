# ShipHub – Shipping Management Backend

## Project Overview

ShipHub is a shipping management backend application built using Node.js, Express.js, MongoDB and PostgreSQL.

The application provides REST APIs to manage orders, shipments, sellers and shipping carriers.

The project was developed as part of the PluginHive training assignments from Day 5 to Day 9.

## Technologies Used

Node.js – Backend JavaScript runtime.
Express.js– REST API development.
MongoDB – NoSQL database for order management.
Mongoose – MongoDB object modelling.
PostgreSQL – Relational database for seller and carrier information.
Jest – Automated testing.
Docker – Containerization.
Docker Compose – Running multiple services together.
Git – Version control.

# Postman API Testing

Postman is used to test and verify the ShipHub REST APIs.

## 1. Start the Application

Start the backend and databases using Docker Compose:

```bash
docker compose up -d --build
```

Check running containers:

```bash
docker compose ps
```

The backend API is available at:

```text
http://localhost:3000
```

## 2. Configure Postman

Create a new Postman collection named **ShipHub API Testing**.

Create the following collection variables:

| Variable | Value |
|---|---|
| `baseUrl` | `http://localhost:3000` |
| `orderId` | Existing order ID |
| `sellerId` | Existing seller ID |
| `carrierId` | Existing carrier ID |

Use `{{baseUrl}}` in request URLs.

## 3. Order API Testing

| Method | Request | URL |
|---|---|---|
| GET | Get All Orders | `{{baseUrl}}/orders` |
| GET | Filter Orders | `{{baseUrl}}/orders?status=VALUE` |
| GET | Get Order By ID | `{{baseUrl}}/orders/{{orderId}}` |
| POST | Create Order | `{{baseUrl}}/orders` |

### Pagination Testing

Test the pagination parameters supported by the API.

Example, if the implementation uses `page` and `limit`:

```http
GET {{baseUrl}}/orders?page=1&limit=10
```

Verify:

- Correct page is returned.
- Requested page size is respected.
- Pagination metadata is correct.
- Empty pages are handled properly.
- Invalid pagination values are rejected.

## 4. Shipment API and Idempotency Testing

| Method | Request | URL |
|---|---|---|
| POST | Create Shipment | `{{baseUrl}}/orders/{{orderId}}/shipments` |

Add these headers:

| Key | Value |
|---|---|
| Content-Type | application/json |
| Idempotency-Key | shipment-test-001 |

Example request body:

```json
{
  "trackingNumber": "TRACK123456"
}
```

### Idempotency Test Cases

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

```sql
\q
```

## 9. Testing Summary

Postman is used to verify:

Order creation and retrieval.
Order filtering.
Pagination.
Order lookup by ID.
Shipment creation.
Idempotency and duplicate request handling.
Request validation.
Seller CRUD operations.
Carrier CRUD operations.
Correct database storage and retrieval.

These tests help verify the functionality of the ShipHub backend APIs and their database integrations.


# Frontend – ShipHub

## Overview

ShipHub also includes a frontend application developed using React and Vite.

The frontend provides a user interface to view and interact with shipping order information through the backend REST APIs.

### Technologies Used

- React – Building the user interface.
- Vite – Frontend development server and build tool.
- JavaScript – Frontend application logic.
- CSS – Styling the application.

## Frontend Features

### Order List

- Displays the available orders.
- Shows order IDs.
- Displays customer names.
- Displays product information.
- Shows the current order status.
- Provides clickable order IDs to access individual order details.

## Run the Frontend

Open a separate terminal and navigate to the frontend project directory.

Install dependencies:

```bash
npm install
```

Start the Vite development server:

```bash
npm run dev
```

Make sure the backend and databases are running before using the frontend.

## Frontend and Backend Integration

The React frontend communicates with the Node.js and Express backend through REST APIs.

```text
        React Frontend
        localhost:5173
              |
              | HTTP Requests
              |
        Express Backend
        localhost:3000
              |
        ----------------
        |              |
     MongoDB       PostgreSQL
      Orders      Sellers/Carriers
```

The frontend displays data received from the backend, while the backend handles API requests and database operations.
1. Create new orders through the backend API.
2. View the list of orders.
3. Open an individual order to view its details.
4. Display loading messages while fetching data.
5. Show error messages when API requests fail.
6. Handle requests for routes that do not exist.# pluginhive-shiphub-bhuvana
