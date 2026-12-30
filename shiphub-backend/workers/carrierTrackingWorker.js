import "dotenv/config";

import {
    ReceiveMessageCommand,
    DeleteMessageCommand,
    GetQueueAttributesCommand
} from "@aws-sdk/client-sqs";

import { createServer } from "node:http";
import { performance } from "node:perf_hooks";
import {
    context,
    propagation,
    trace,
    SpanStatusCode
} from "@opentelemetry/api";

const tracer = trace.getTracer("shiphub-carrier-tracking-worker");

import sqsClient from "../config/sqs.js";
import log from "../utils/logger.js";

import {
    webhookProcessingDuration,
    webhookProcessingErrors,
    sqsQueueDepth,
    workerMetricsHandler
} from "../utils/workerMetrics.js";

const QUEUE_URL = process.env.SQS_QUEUE_URL;
const WAIT_TIME_SECONDS = 20;
const VISIBILITY_TIMEOUT_SECONDS = 60;

const submitEventToOrderService = async (event) => {
    const backendUrl = process.env.REALTIME_BACKEND_URL;
    const secret = process.env.REALTIME_INTERNAL_SECRET;
    if (!backendUrl || !secret) {
        throw new Error("Order Service configuration is missing");
    }

    const statusChangedEvent = {
        eventId: event.eventId,
        eventName: "ShipmentStatusChanged",
        version: 1,
        correlationId: event.correlationId,
        occurredAt: event.timestamp,
        data: {
            shipmentId: event.shipmentId,
            carrierCode: event.carrierCode,
            trackingNumber: event.trackingNumber,
            shipmentStatus: event.eventType
        }
    };
    const response = await fetch(`${backendUrl}/internal/orders/shipment-status-changed`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-realtime-secret": secret,
            ...(event.correlationId ? { "x-correlation-id": event.correlationId } : {})
        },
        body: JSON.stringify(statusChangedEvent),
        signal: AbortSignal.timeout(10000)
    });
    const body = await response.json().catch(() => ({}));
    return { httpStatus: response.status, body };
};

// Receive messages from SQS.
const receiveMessages = async () => {
    const response = await sqsClient.send(
        new ReceiveMessageCommand({
            QueueUrl: QUEUE_URL,
            MaxNumberOfMessages: 1,
            WaitTimeSeconds: WAIT_TIME_SECONDS,
            VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
            AttributeNames: ["ApproximateReceiveCount"],
            MessageAttributeNames: ["All"]
        })
    );
    return response.Messages || [];
};

// Delete successfully handled messages.
const deleteMessage = async (message) => {
    await sqsClient.send(
        new DeleteMessageCommand({
            QueueUrl: QUEUE_URL,
            ReceiptHandle: message.ReceiptHandle
        })
    );
};

// Notify the backend about shipment status changes.
const notifyRealtimeBackend = async (eventId, shipmentId, correlationId) => {
    const backendUrl = process.env.REALTIME_BACKEND_URL;
    const secret = process.env.REALTIME_INTERNAL_SECRET;

    if (!backendUrl || !secret) {
        throw new Error("Realtime backend configuration is missing");
    }

    const response = await fetch(
        `${backendUrl}/internal/realtime/shipment-status`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-realtime-secret": secret,
                ...(correlationId
                    ? { "x-correlation-id": correlationId }
                    : {})
            },
            body: JSON.stringify({ eventId, shipmentId }),
            signal: AbortSignal.timeout(5000)
        }
    );

    if (!response.ok) {
        throw new Error(
            `Realtime notification returned HTTP ${response.status}`
        );
    }
};

// Process one SQS message and record its processing duration.
export const processMessage = async (message) => {
    const startedAt = performance.now();

    const attempt = Number(
        message.Attributes?.ApproximateReceiveCount || 1
    );

    let event;

    try {
        // Parse the incoming message.
        try {
            event = JSON.parse(message.Body);
        } catch {
            await deleteMessage(message);

            log("warn", "Invalid SQS message rejected", {
                messageId: message.MessageId,
                attempt,
                outcome: "REJECTED",
                error: {
                    message: "Invalid JSON message body"
                }
            });

            return;
        }

        const eventInfo = {
            correlationId: event?.correlationId,
            eventId: event?.eventId,
            eventName: event?.eventType,
            orderId: event?.orderId,
            shipmentId: event?.shipmentId,
            messageId: message.MessageId,
            attempt
        };

        log("info", "Carrier tracking message received", {
            ...eventInfo,
            outcome: "RECEIVED"
        });

        const carrier = {};

        for (const [key, value] of Object.entries(
            message.MessageAttributes || {}
        )) {
            if (value.StringValue) {
                carrier[key] = value.StringValue;
            }
        }

        const extractedContext = propagation.extract(
            context.active(),
            carrier
        );

        const result = await context.with(
            extractedContext,
            () => tracer.startActiveSpan(
                "process-carrier-tracking-event",
                async (span) => {
                    try {
                        if (eventInfo.correlationId) {
                            span.setAttribute(
                                "correlationId",
                                eventInfo.correlationId
                            );
                        }

                        span.setAttribute("messaging.system", "aws_sqs");
                        span.setAttribute(
                            "messaging.message.id",
                            message.MessageId || ""
                        );

                        const processingResult = await submitEventToOrderService(event);

                        span.setStatus({ code: SpanStatusCode.OK });
                        return processingResult;
                    } catch (error) {
                        span.recordException(error);
                        span.setStatus({
                            code: SpanStatusCode.ERROR,
                            message: error.message
                        });
                        throw error;
                    } finally {
                        span.end();
                    }
                }
            )
        );

        if (result.httpStatus === 200) {
            if (result.body.applied === true) {
                try {
                    await notifyRealtimeBackend(
                        result.body.eventId,
                        result.body.shipmentId,
                        eventInfo.correlationId
                    );
                } catch (error) {
                    log("error", "Realtime notification failed", {
                        ...eventInfo,
                        error: {
                            name: error.name,
                            message: error.message
                        }
                    });
                }
            }

            await deleteMessage(message);

            const outcome = result.body.ignored
                ? "IGNORED"
                : result.body.duplicate
                    ? "DUPLICATE"
                    : "PROCESSED";

            log("info", "Carrier tracking message handled", {
                ...eventInfo,
                durationMs: Number(
                    (performance.now() - startedAt).toFixed(2)
                ),
                outcome
            });

            return;
        }

        if (result.httpStatus === 400) {
            await deleteMessage(message);

            log("warn", "Carrier tracking message rejected", {
                ...eventInfo,
                durationMs: Number(
                    (performance.now() - startedAt).toFixed(2)
                ),
                outcome: "REJECTED",
                reason: result.body.message
            });

            return;
        }

        if (result.httpStatus >= 500) {
            throw new Error(
                `Temporary processing error: ${result.body.message}`
            );
        }

        if (result.httpStatus >= 400) {
            await deleteMessage(message);

            log("warn", "Carrier tracking message permanently rejected", {
                ...eventInfo,
                durationMs: Number(
                    (performance.now() - startedAt).toFixed(2)
                ),
                outcome: "REJECTED",
                reason: result.body.message
            });

            return;
        }

        throw new Error(
            `Unexpected processing response: ${result.httpStatus}`
        );

    } catch (error) {
        // Keep the message in SQS so it can be retried.
        webhookProcessingErrors.inc();

        log("error", "Carrier tracking message processing failed", {
            messageId: message.MessageId,
            attempt,
            durationMs: Number(
                (performance.now() - startedAt).toFixed(2)
            ),
            outcome: "RETRY",
            error: {
                name: error.name,
                message: error.message
            }
        });

    } finally {
        // Record duration for every processing attempt.
        webhookProcessingDuration.observe(
            (performance.now() - startedAt) / 1000
        );
    }
};

// Collect the approximate number of messages waiting in SQS.
const updateQueueDepth = async () => {
    try {
        const response = await sqsClient.send(
            new GetQueueAttributesCommand({
                QueueUrl: QUEUE_URL,
                AttributeNames: [
                    "ApproximateNumberOfMessages"
                ]
            })
        );

        sqsQueueDepth.set(
            Number(
                response.Attributes?.ApproximateNumberOfMessages || 0
            )
        );

    } catch (error) {
        log("error", "Unable to collect SQS queue depth", {
            outcome: "METRICS_ERROR",
            errorName: error.name
        });
    }
};

// Expose worker metrics to Prometheus.
const startMetricsServer = () => {
    const metricsServer = createServer((req, res) => {
        if (req.url === "/metrics" && req.method === "GET") {
            const address = req.socket.remoteAddress;
            const isLoopback =
                address === "127.0.0.1" ||
                address === "::1" ||
                address === "::ffff:127.0.0.1";

            if (!isLoopback && process.env.METRICS_ALLOW_REMOTE !== "true") {
                res.writeHead(404);
                return res.end("Not found");
            }

            return workerMetricsHandler(req, res);
        }

        if (req.url === "/health/live" && req.method === "GET") {
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({
                success: true,
                service: "carrier-tracking-worker",
                status: "alive"
            }));
        }

        res.writeHead(404);
        res.end("Not found");
    });

    const metricsPort = process.env.WORKER_METRICS_PORT || 9101;

    metricsServer.listen(metricsPort, "0.0.0.0", () => {
        log("info", "Worker metrics server started", {
            port: metricsPort,
            outcome: "METRICS_STARTED"
        });
    });
};

// Start the carrier tracking worker.
const startWorker = async () => {
    if (!QUEUE_URL) {
        throw new Error("SQS_QUEUE_URL is not configured");
    }

    startMetricsServer();

    await updateQueueDepth();

    // Refresh queue depth every 15 seconds.
    setInterval(updateQueueDepth, 15000);

    log("info", "Carrier tracking worker started", {
        outcome: "WORKER_STARTED"
    });

    while (true) {
        try {
            const messages = await receiveMessages();

            for (const message of messages) {
                await processMessage(message);
            }

        } catch (error) {
            log("error", "Carrier tracking worker polling failed", {
                outcome: "POLLING_ERROR",
                error: {
                    name: error.name,
                    message: error.message
                }
            });

            await new Promise(resolve =>
                setTimeout(resolve, 5000)
            );
        }
    }
};

if (process.env.NODE_ENV !== "test") {
    startWorker().catch(error => {
        log("error", "Carrier tracking worker startup failed", {
            outcome: "STARTUP_FAILED",
            error: {
                name: error.name,
                message: error.message
            }
        });

        process.exit(1);
    });
}
