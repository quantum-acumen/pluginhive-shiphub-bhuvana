## Database Selection and Integration

ShipHub uses two different databases, MongoDB and PostgreSQL, to manage different types of information.

### 1. MongoDB for Order Information

MongoDB is used to store order information.

**Reasons for selecting MongoDB:**

- MongoDB stores data in flexible document format.
- Order information may contain different fields depending on shipment and tracking requirements.
- New fields can be added easily as the application grows.
- It supports storing nested information such as shipping addresses and tracking details.
- Mongoose makes it easier to define schemas, validations and interact with MongoDB using Node.js.

### 2. PostgreSQL for Seller and Carrier Information

PostgreSQL is used to store seller and carrier information.

**Reasons for selecting PostgreSQL:**

- Seller and carrier information follows a structured format.
- Tables provide clearly defined columns and data types.
- Primary keys uniquely identify sellers and carriers.
- Foreign keys maintain relationships between related tables.
- Constraints help prevent duplicate and invalid records.
- SQL queries support inserting, retrieving, updating and deleting records.
- JOIN and GROUP BY help retrieve related and summarized information.

### 3. Database Responsibilities

| Database | Information Stored |
|---|---|
| MongoDB | Orders, order status, shipping address and tracking information |
| PostgreSQL | Seller details, carrier details and pickup addresses |

### 4. Backend Integration

Both databases are integrated into the existing ShipHub Node.js and Express backend.

- MongoDB is connected using Mongoose.
- PostgreSQL is connected using the `pg` package and connection pooling.
- Database credentials are configured using environment variables.
- Seller and carrier APIs perform CRUD operations using PostgreSQL.
- Existing order APIs continue to use MongoDB.

### 5. Conclusion

MongoDB was selected for orders because of its flexible document structure and ability to handle changing order and shipment information.

PostgreSQL was selected for sellers and carriers because their information is structured and requires relationships, constraints and reliable SQL operations.

Using both databases allows ShipHub to manage order information and reference data efficiently.