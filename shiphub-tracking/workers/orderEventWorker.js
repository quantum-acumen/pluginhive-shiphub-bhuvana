
import {
    ReceiveMessageCommand,
    DeleteMessageCommand
} from "@aws-sdk/client-sqs";

import { performance } from "node:perf_hooks";
import {
    context,
    propagation,
    trace,
    SpanStatusCode
} from "@opentelemetry/api";
import sqsClient from "../config/sqs.js";
import ReceivedEvent from "../models/receivedEvent.js";
import log from "../utils/logger.js";
import {
    trackingEventProcessingDuration,
    trackingEventProcessingErrors,
    trackingEventsProcessedTotal,
    trackingEventsWithinSloTotal
} from "../utils/metrics.js";
const QUEUE_URL = process.env.ORDER_TO_TRACKING_QUEUE_URL;
const tracer = trace.getTracer("shiphub-tracking-service");
const processEvent = async (event) => {
    const startedAt = performance.now();
    const invalidFields = [];

    if (!event?.eventId) invalidFields.push("eventId");
    if (event?.eventName !== "OrderReadyForShipment") {
        invalidFields.push("eventName");
    }
    if (event?.version !== 1) invalidFields.push("version");
    if (!event?.correlationId) invalidFields.push("correlationId");
    if (!event?.data) invalidFields.push("data");

    const occurredAtMs = Date.parse(event?.occurredAt);

    if (!Number.isFinite(occurredAtMs) || occurredAtMs > Date.now()) {
        invalidFields.push("occurredAt");
    }

    if (invalidFields.length > 0) {
        throw new Error(
            `Invalid event contract: ${invalidFields.join(", ")}`
        );
    }

    const eventInfo = {
        correlationId: event.correlationId,
        eventId: event.eventId,
        eventName: event.eventName,
        orderId: event.data.orderId
    };

    try {
        await ReceivedEvent.create({
            eventId: event.eventId,
            eventName: event.eventName,
            version: event.version,
            correlationId: event.correlationId,
            occurredAt: event.occurredAt,
            data: event.data
        });

        const eventAgeSeconds = (Date.now() - occurredAtMs) / 1000;

        trackingEventProcessingDuration.observe(eventAgeSeconds);
        trackingEventsProcessedTotal.inc();
        if (eventAgeSeconds <= 30) {
            trackingEventsWithinSloTotal.inc();
        }
        log("info", "Order event processed", {
            ...eventInfo,
            traceId: trace.getActiveSpan()?.spanContext().traceId,
            durationMs: Number(
                (performance.now() - startedAt).toFixed(2)
            ),
            eventAgeSeconds: Number(eventAgeSeconds.toFixed(2)),
            withinSlo: eventAgeSeconds <= 30,
            outcome: "PROCESSED"
        });
    } catch (error) {
        if (error.code === 11000) {
            log("info", "Duplicate order event ignored", {
                ...eventInfo,
                traceId: trace.getActiveSpan()?.spanContext().traceId,
                durationMs: Number(
                    (performance.now() - startedAt).toFixed(2)
                ),
                outcome: "DUPLICATE"
            });
            return;
        }

        throw error;
    }
};
export const startOrderEventWorker = async () => {
    if (!QUEUE_URL) {
        log("error", "Order event queue URL is missing", {
            outcome: "FAILED"
        });
        return;
    }

    log("info", "Order event consumer started", {
        region: process.env.AWS_REGION || "ap-south-2",
        outcome: "STARTED"
    });

    while (true) {
        try {
            const response = await sqsClient.send(
                new ReceiveMessageCommand({
                    QueueUrl: QUEUE_URL,
                    MaxNumberOfMessages: 5,
                    WaitTimeSeconds: 20,
                    VisibilityTimeout: Number(
                        process.env.SQS_VISIBILITY_TIMEOUT_SECONDS || 60
                    ),
                    MessageAttributeNames: ["All"]
                })
            );

            const messages = response.Messages || [];

            if (messages.length > 0) {
                log("info", "SQS messages received", {
                    messageCount: messages.length,
                    outcome: "RECEIVED"
                });
            }

            for (const message of messages) {
                let event;

                try {
                    event = JSON.parse(message.Body);

                    // Rebuild the trace context from SQS message attributes.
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

                    await context.with(extractedContext, async () => {
                        await tracer.startActiveSpan(
                            "process-order-tracking-event",
                            async (span) => {
                                try {
                                    await processEvent(event);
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
                        );
                    });

                    await sqsClient.send(
                        new DeleteMessageCommand({
                            QueueUrl: QUEUE_URL,
                            ReceiptHandle: message.ReceiptHandle
                        })
                    );
                } catch (error) {
                    trackingEventProcessingErrors.inc();
                    log("error", "Order event processing failed", {
                        correlationId: event?.correlationId,
                        eventId: event?.eventId,
                        eventName: event?.eventName,
                        orderId: event?.data?.orderId,
                        error: error.message,
                        outcome: "RETRY"
                    });

                    // Do not delete failed messages.
                    // SQS can retry them after the visibility timeout.
                }
            }
        } catch (error) {
            log("error", "SQS polling failed", {
                error: error.message,
                outcome: "RETRY"
            });

            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
};
