import {
    ReceiveMessageCommand,
    DeleteMessageCommand
} from "@aws-sdk/client-sqs";

import { performance } from "node:perf_hooks";
import { context, propagation, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import sqsClient from "../config/sqs.js";
import ReceivedEvent from "../models/receivedEvent.js";
import { OrderStatusView } from "../config/orderDb.js";
import log from "../utils/logger.js";

import {
    trackingEventProcessingDuration,
    trackingEventProcessingErrors,
    trackingEventsProcessedTotal,
    trackingEventsWithinSloTotal,
    projectionLagSeconds
} from "../utils/metrics.js";
import {
    initializeSearchIndex,
    indexOrderEvent,
    backfillOrderStatusViews
} from "../services/searchIndexer.js";
const QUEUE_URL = process.env.ORDER_TO_TRACKING_QUEUE_URL;

const tracer = trace.getTracer("shiphub-tracking-service");

const SUPPORTED_EVENTS = [
    "OrderCreated",
    "OrderReadyForShipment",
    "ShipmentStatusChanged",
    "OrderUpdated"
];
const delay = (ms) =>
    new Promise(resolve => setTimeout(resolve, ms));

// Update the lag metric continuously while the projection is delayed.
const applyProjectionDelay = async (occurredAtMs) => {
    const delayMs = Math.max(
        0,
        Number(process.env.PROJECTION_DELAY_MS || 0)
    );

    const updateLag = () => {
        projectionLagSeconds.set(
            Math.max(0, (Date.now() - occurredAtMs) / 1000)
        );
    };

    updateLag();

    if (delayMs === 0) {
        return;
    }

    const interval = setInterval(updateLag, 100); //every 100ms

    try {
        await delay(delayMs);
    } finally {
        clearInterval(interval); //stops
        updateLag();
    }
};

const validateEvent = (event) => {
    const invalidFields = [];

    if (!event?.eventId) invalidFields.push("eventId");

    if (!SUPPORTED_EVENTS.includes(event?.eventName)) {
        invalidFields.push("eventName");
    }

    if (event?.version !== 1) invalidFields.push("version");

    if (!event?.correlationId) {
        invalidFields.push("correlationId");
    }

    if (!event?.data || typeof event.data !== "object") {
        invalidFields.push("data");
    }

    if (!event?.data?.orderId) {
        invalidFields.push("data.orderId");
    }

    const occurredAtMs = Date.parse(event?.occurredAt);  //ts to ms

    if (!Number.isFinite(occurredAtMs) || occurredAtMs > Date.now()) {
        invalidFields.push("occurredAt");
    }

    if (
        event?.eventName === "OrderCreated" &&
        !Number.isSafeInteger(event?.data?.sellerId)
    ) {
        invalidFields.push("data.sellerId");
    }

    if (
        event?.eventName === "ShipmentStatusChanged" &&
        (
            !Number.isSafeInteger(event?.data?.sellerId) ||
            !Number.isSafeInteger(event?.data?.statusVersion) ||
            event.data.statusVersion < 1 ||
            !event.data.shipmentStatus ||
            !event.data.orderStatus
        )
    ) {
        invalidFields.push("shipment status fields");
    }
    if (
        event?.eventName === "OrderUpdated" &&
        (
            !Number.isSafeInteger(event?.data?.sellerId) ||
            !Number.isSafeInteger(event?.data?.orderStatusVersion) ||
            event.data.orderStatusVersion < 1 ||
            !event.data.orderStatus
        )
    ) {
        invalidFields.push("order update fields");
    }
    if (invalidFields.length > 0) {
        throw new Error(
            `Invalid event contract: ${invalidFields.join(", ")}`
        );
    }

    return occurredAtMs;
};

// Initial projection.
// $setOnInsert prevents a late OrderCreated event from
// overwriting a projection already created by a shipment event.
const projectOrderCreated = async (event) => {
    const data = event.data;

    const createdAt = data.createdAt
        ? new Date(data.createdAt)
        : new Date(event.occurredAt);

    const result = await OrderStatusView.updateOne(
        {
            orderId: data.orderId  //searches
        },
        {
            $setOnInsert: {  // set these values when created order
                orderId: data.orderId,
                sellerId: data.sellerId,
                customer: data.customer,
                product: data.product,
                orderCreatedAt: createdAt,
                orderStatus: data.orderStatus || "PENDING",
                shipmentStatus: "PENDING",
                shipmentStatusVersion: 0,
                lastEventAt: new Date(event.occurredAt),
                projectedAt: new Date()
            }
        },
        {
            upsert: true,  //order exist - update
            setDefaultsOnInsert: true // create new 
        }
    );

    return result.upsertedCount > 0
    ? "PROJECTED"
    : "DUPLICATE";
};
// Shipment projection.
// Only a strictly newer statusVersion can update the read model.
const projectShipmentStatusChanged = async (event) => {
    const data = event.data;

    try {
        const result = await OrderStatusView.findOneAndUpdate(
            {
                orderId: data.orderId,
                shipmentStatusVersion: {
                    $lt: data.statusVersion
                }
            },
            {
                $set: {
                    sellerId: data.sellerId,
                    orderStatus: data.orderStatus,
                    shipmentStatus: data.shipmentStatus,
                    carrier: data.carrier,
                    trackingNumber: data.trackingNumber,
                    shipmentStatusVersion: data.statusVersion,
                    lastEventAt: new Date(event.occurredAt),
                    projectedAt: new Date()
                },
                $setOnInsert: {
                    orderId: data.orderId
                }
            },
            {
                upsert: true,
                new: true,
                setDefaultsOnInsert: true
            }
        );

        return result ? "PROJECTED" : "STALE";
    } catch (error) {
        // An existing document with an equal or newer version
        // can cause a duplicate-key error during the upsert.
        if (error.code === 11000) {
            return "STALE";
        }

        throw error;
    }
};
// Order projection.
// Only a strictly newer orderStatusVersion can update the read model.
const projectOrderUpdated = async (event) => {
    const data = event.data;

    try {
        const result = await OrderStatusView.findOneAndUpdate(
            {
                orderId: data.orderId,
                orderStatusVersion: {
                    $lt: data.orderStatusVersion
                }
            },
            {
                $set: {
                    sellerId: data.sellerId,
                    customer: data.customer,
                    product: data.product,
                    orderStatus: data.orderStatus,
                    orderStatusVersion: data.orderStatusVersion,
                    lastEventAt: new Date(event.occurredAt),
                    projectedAt: new Date()
                },
                $setOnInsert: {
                    orderId: data.orderId
                }
            },
            {
                upsert: true,
                new: true,
                setDefaultsOnInsert: true
            }
        );

        return result ? "PROJECTED" : "STALE";
    } catch (error) {
        if (error.code === 11000) {
            return "STALE";
        }

        throw error;
    }
};
// Preserve the existing OrderReadyForShipment event handling.
const processReadyForShipment = async (event) => {
    try {
        await ReceivedEvent.create({
            eventId: event.eventId,
            eventName: event.eventName,
            version: event.version,
            correlationId: event.correlationId,
            occurredAt: event.occurredAt,
            data: event.data
        });

        return "PROCESSED";
    } catch (error) {
        if (error.code === 11000) {
            return "DUPLICATE";
        }

        throw error;
    }
};

const processEvent = async (event) => {
    const startedAt = performance.now();
    const occurredAtMs = validateEvent(event);  
    const eventInfo = {
        correlationId: event.correlationId,
        eventId: event.eventId,
        eventName: event.eventName,
        orderId: event.data.orderId
    };
    let outcome;
    if (event.eventName === "OrderReadyForShipment") {
        outcome = await processReadyForShipment(event);
    } else {
        // The projection delay applies only to projection events.
        await applyProjectionDelay(occurredAtMs);

        await tracer.startActiveSpan(
            "project-order-status-view",
            async (span) => {
                try {
                    span.setAttribute("event.id", event.eventId);
                    span.setAttribute("event.name", event.eventName);
                    span.setAttribute("order.id", event.data.orderId);

                    if (event.correlationId) {
                        span.setAttribute(
                            "correlationId",
                            event.correlationId
                        );
                    }

                    if (event.eventName === "OrderCreated") {
                        outcome = await projectOrderCreated(event);  // checks weather ordr is projected
                    } else if (event.eventName === "OrderUpdated") {
                        span.setAttribute(
                            "order.status.version",
                            event.data.orderStatusVersion
                        );

                        outcome = await projectOrderUpdated(event);
                    } else {
                        span.setAttribute(
                            "shipment.status.version",
                            event.data.statusVersion
                        );

                        outcome =
                            await projectShipmentStatusChanged(event);
                    }
                    span.setAttribute("projection.outcome", outcome);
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
       projectionLagSeconds.set(0);

        // Index only events that successfully updated the MongoDB projection.
        // OpenSearch failures must not cause MongoDB events to be retried.
        if (outcome === "PROJECTED") {
            try {
                await indexOrderEvent(event);
            } catch (error) {
                log("error", "OpenSearch indexing failed", {
                    eventId: event.eventId,
                    eventName: event.eventName,
                    orderId: event.data.orderId,
                    error: error.message,
                    outcome: "INDEXING_FAILED"
                });
            }
        }
    }

    const eventAgeSeconds =
        (Date.now() - occurredAtMs) / 1000;

    trackingEventProcessingDuration.observe(eventAgeSeconds);

    if (outcome !== "DUPLICATE" && outcome !== "STALE") {
        trackingEventsProcessedTotal.inc();

        if (eventAgeSeconds <= 30) {
            trackingEventsWithinSloTotal.inc();
        }
    }

    log("info", "Order event processed", {
        ...eventInfo,
        traceId: trace.getActiveSpan()?.spanContext().traceId,
        durationMs: Number(
            (performance.now() - startedAt).toFixed(2)
        ),
        eventAgeSeconds: Number(eventAgeSeconds.toFixed(2)),
        withinSlo: eventAgeSeconds <= 30,
        outcome
    });
};

export const startOrderEventWorker = async () => {
    if (!QUEUE_URL) {
        log("error", "Order event queue URL is missing", {
            outcome: "FAILED"
        });

        return;
    }
    if (process.env.OPENSEARCH_URL) {
        try {
            await initializeSearchIndex();
            const backfilled = await backfillOrderStatusViews();

            log("info", "OpenSearch index initialized", {
                backfilledOrders: backfilled,
                outcome: "READY"
            });
        } catch (error) {
            log("error", "OpenSearch initialization failed; continuing without search indexing", {
                error: error.message,
                outcome: "UNAVAILABLE"
            });
        }
    } else {
        log("info", "OpenSearch is not configured; continuing without search indexing", {
            outcome: "DISABLED"
        });
    }
    log("info", "Order event consumer started", {
        region: process.env.AWS_REGION || "ap-south-2",
        outcome: "STARTED"
    });

    while (true) {
        try {
            const response = await sqsClient.send(  //from sqs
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
                    event = JSON.parse(message.Body); //string to js object

                    // Rebuild trace context from SQS attributes.
                    const carrier = {};   //to hold info 

                    for (const [key, value] of Object.entries(
                        message.MessageAttributes || {}
                    )) {
                        if (value.StringValue) {
                            carrier[key] = value.StringValue;   //it recv tracing info from service
                        }
                    }

                    const extractedContext = propagation.extract( 
                        context.active(),  //prev trace info
                        carrier  
                    );

                    await context.with(extractedContext, async () => {
                        await tracer.startActiveSpan(
                            "process-order-tracking-event",  //new span
                            { kind: SpanKind.SERVER },
                            async (span) => {
                                try {
                                    if (event?.correlationId) {
                                        span.setAttribute(
                                            "correlationId",
                                            event.correlationId
                                        );
                                    }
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
