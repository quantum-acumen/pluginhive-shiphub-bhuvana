# ADR: Do We Need OpenSearch in Production for ShipHub Today?

## Status
Accepted

## Context

ShipHub uses MongoDB as its primary database for storing and retrieving orders.

MongoDB indexes efficiently support structured order searches, including:

- Order status
- Carrier
- Tracking number
- Creation date
- Seller-specific filtering

However, advanced free-text search across customer and product names, especially typo-tolerant search and relevance ranking, is more difficult with traditional database queries.

OpenSearch provides capabilities such as inverted indexes, text analysis, fuzzy matching, and relevance scoring.

## Decision

**No. OpenSearch is not required in production today.**

MongoDB will remain the primary database and search solution for ShipHub's current requirements.

OpenSearch will remain an optional component for local development, experimentation, and demonstrating advanced search capabilities.

The Tracking Service must operate independently of OpenSearch. MongoDB projections and event processing must continue even when OpenSearch is not configured or unavailable.

## Alternatives Considered

### Option 1: MongoDB Only

- Supports structured order searches through indexes.
- Keeps MongoDB as the single source of truth.
- Reduces infrastructure and operational complexity.
- Avoids maintaining a separate search index.

### Option 2: MongoDB with OpenSearch

- Supports advanced full-text search.
- Provides typo-tolerant fuzzy matching.
- Supports relevance scoring and text analysis.
- Introduces additional infrastructure and operational costs.
- Requires synchronization between MongoDB and OpenSearch.
- Introduces eventual consistency and indexing-lag considerations.

For ShipHub's current requirements, MongoDB alone is the preferred production approach.

## Why OpenSearch Is Useful

OpenSearch uses an inverted index to map search terms to documents.

Its standard analyzer tokenizes text and converts terms to lowercase. Explicit field mappings allow:

- `text` fields for customer and product names.
- `keyword` fields for exact values such as seller IDs, order status, and tracking numbers.

Fuzzy matching helps retrieve relevant results when users make small spelling mistakes. Relevance scoring helps rank matching documents.

These capabilities are useful for advanced order discovery but are not currently essential to ShipHub's production workflow.

## Measurable Trigger for Reconsideration

OpenSearch should be reconsidered for production when there is a clear business or performance requirement.

The following measurable targets will be used during a future evaluation:

1. A representative search evaluation demonstrates at least a 15-percentage-point improvement in top-five search success compared with MongoDB.
2. p95 search latency remains below 250 ms under representative production load.
3. p95 event-to-search visibility remains below 5 seconds.
4. Sellers regularly require typo-tolerant, relevance-ranked customer and product discovery.

Any production adoption decision must also consider infrastructure costs, indexing reliability, monitoring, and recovery requirements.

## Consequences

### Benefits

- MongoDB remains the source of truth.
- Lower production infrastructure costs.
- Reduced operational complexity.
- No mandatory dependency on OpenSearch.
- Tracking Service remains independent of the search engine.

### Trade-offs

- Advanced fuzzy search is not a required production capability today.
- Introducing OpenSearch in the future will require indexing synchronization, lag monitoring, and recovery strategies.

## Conclusion

OpenSearch is valuable for demonstrating advanced search capabilities and supporting future product requirements.

However, it is not justified as a mandatory production dependency for ShipHub today.

MongoDB remains the primary database and search solution. OpenSearch adoption will be reconsidered only when measurable business or performance requirements justify the additional complexity and operational cost.