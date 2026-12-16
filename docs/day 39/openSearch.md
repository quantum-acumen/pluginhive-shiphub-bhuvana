# ADR: Do We Need OpenSearch in Production for ShipHub Today?

## Status
Accepted

## Context
ShipHub currently uses MongoDB for storing and retrieving orders.

MongoDB indexes efficiently support structured queries such as:
- Order status
- Carrier
- Tracking number
- Creation date
- Seller-specific filtering

However, free-text searching across customer and product names with typo tolerance is more difficult with normal database queries.

## Decision
We will use MongoDB as the primary database and OpenSearch as a separate search engine for free-text searches.

OpenSearch provides:
- Inverted indexes
- Text analysis
- Fuzzy searching
- Relevance scoring

## Do We Need OpenSearch in Production Today?

Not necessarily.

For ShipHub's current order volume, MongoDB indexes may be sufficient.

Running OpenSearch introduces additional infrastructure, memory usage, operational complexity and eventual consistency.

## Trigger for Changing the Decision

We should consider OpenSearch for production when:

- Order volume grows significantly.
- Free-text search becomes a major application requirement.
- MongoDB search performance becomes insufficient.
- Advanced relevance ranking and typo tolerance become important.

## Conclusion

OpenSearch is useful for learning and demonstrating advanced search capabilities, but introducing it into production should depend on actual search requirements and performance measurements.