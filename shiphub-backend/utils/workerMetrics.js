
import {
    Counter,
    Gauge,
    Histogram,
    register
} from "@prometheus-io/client";

export const webhookProcessingDuration = new Histogram({
    name: "shiphub_webhook_processing_duration_seconds",
    help: "Time taken to process carrier webhook messages",
    buckets: [0.1, 0.5, 1, 2, 5, 10, 30]
});

export const webhookProcessingErrors = new Counter({
    name: "shiphub_webhook_processing_errors_total",
    help: "Total carrier webhook processing attempts that failed"
});

export const sqsQueueDepth = new Gauge({
    name: "shiphub_sqs_queue_depth",
    help: "Approximate number of visible messages waiting in the carrier tracking SQS queue"
});

export const workerMetricsHandler = async (req, res) => {
    try {
        res.setHeader("Content-Type", register.contentType);
        res.end(await register.metrics());
    } catch (error) {
        res.status(500).end("Unable to collect worker metrics");
    }
};
