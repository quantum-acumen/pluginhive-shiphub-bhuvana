
import {
    Counter,
    register
} from "@prometheus-io/client";

// Counts only newly created orders.
export const ordersCreatedTotal = new Counter({
    name: "shiphub_orders_created_total",
    help: "Total number of successfully created orders"
});

// Counts errors handled by the backend Express error middleware.
export const errorsTotal = new Counter({
    name: "shiphub_errors_total",
    help: "Total number of application errors"
});

// Counts failed OrderCreated event publishing attempts.
export const orderCreatedPublishFailuresTotal = new Counter({
    name: "shiphub_order_created_publish_failures_total",
    help: "Total number of failed OrderCreated event publishing attempts"
});

// Counts successfully generated and stored shipping labels.
export const labelsCreatedTotal = new Counter({
    name: "shiphub_labels_created_total",
    help: "Total number of successfully generated shipping labels"
});

// Prometheus scrapes this endpoint to collect metrics.
export const metricsHandler = async (req, res) => {
    try {
        res.setHeader("Content-Type", register.contentType);
        res.end(await register.metrics());
    } catch (error) {
        res.status(500).end("Unable to collect metrics");
    }
};

// Redis rate-shopping cache metrics
export const rateCacheHitsTotal = new Counter({
    name: "shiphub_rate_cache_hits_total",
    help: "Total rate-shopping Redis cache hits"
});

export const rateCacheMissesTotal = new Counter({
    name: "shiphub_rate_cache_misses_total",
    help: "Total rate-shopping Redis cache misses"
});
export const orderUpdatedPublishFailuresTotal = new Counter({
    name: "shiphub_order_updated_publish_failures_total",
    help: "Total number of failed OrderUpdated event publishing attempts"
});