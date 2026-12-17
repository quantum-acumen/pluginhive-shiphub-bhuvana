import { Counter, Histogram, Gauge, register } from "prom-client";
export const trackingEventProcessingDuration = new Histogram({
    name: "shiphub_tracking_event_processing_duration_seconds",
    help: "Time from order event creation to successful tracking event processing",
    buckets: [1, 5, 10, 15, 20, 30, 45, 60]
});

export const trackingEventProcessingErrors = new Counter({
    name: "shiphub_tracking_event_processing_errors_total",
    help: "Total failed tracking event processing attempts"
});

export const trackingEventsProcessedTotal = new Counter({
    name: "shiphub_tracking_events_processed_total",
    help: "Total successfully processed tracking events"
});

export const trackingMetricsHandler = async (req, res) => {
    try {
        res.setHeader("Content-Type", register.contentType);
        res.end(await register.metrics());
    } catch (error) {
        res.status(500).end("Unable to collect tracking metrics");
    }
};

export const trackingEventsWithinSloTotal = new Counter({
    name: "shiphub_tracking_events_within_slo_total",
    help: "Total tracking events successfully processed within 30 seconds"
});
export const projectionLagSeconds = new Gauge({
    name: "shiphub_projection_lag_seconds",
    help: "Time between an order event occurring and its projection being processed"
});
export const searchIndexLagSeconds = new Gauge({
    name: "shiphub_search_index_lag_seconds",
    help: "Time between order event creation and successful OpenSearch indexing"
});