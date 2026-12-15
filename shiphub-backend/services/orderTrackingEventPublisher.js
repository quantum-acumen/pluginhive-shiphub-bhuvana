
import { SendMessageCommand } from "@aws-sdk/client-sqs";
import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";
import {
    context,
    propagation,
    trace,
    SpanStatusCode
} from "@opentelemetry/api";

import sqsClient from "../config/sqs.js";
import log from "../utils/logger.js";
import {
    createOrderCreatedEvent,
    createOrderReadyForShipmentEvent,
    createShipmentStatusChangedEvent,
    createOrderUpdatedEvent
} from "../events/orderEvents.js";
const tracer = trace.getTracer("shiphub-order-service");

const publishEvent = async (event) => {
    return tracer.startActiveSpan(
        `publish-${event.eventName}`,
        async (span) => {
            const startedAt = performance.now();

            try {
                const queueUrl = process.env.ORDER_TO_TRACKING_QUEUE_URL;

                if (!queueUrl) {
                    throw new Error(
                        "ORDER_TO_TRACKING_QUEUE_URL is not configured"
                    );
                }

                const traceContext = {};
                propagation.inject(context.active(), traceContext);

                const messageAttributes = {};

                for (const [key, value] of Object.entries(traceContext)) {
                    messageAttributes[key] = {
                        DataType: "String",
                        StringValue: value
                    };
                }

                const response = await sqsClient.send(
                    new SendMessageCommand({
                        QueueUrl: queueUrl,
                        MessageBody: JSON.stringify(event),
                        MessageAttributes: messageAttributes
                    })
                );

                log("info", "Order event published", {
                    correlationId: event.correlationId,
                    traceId: span.spanContext().traceId,
                    eventId: event.eventId,
                    eventName: event.eventName,
                    orderId: event.data.orderId,
                    messageId: response.MessageId,
                    durationMs: Number(
                        (performance.now() - startedAt).toFixed(2)
                    ),
                    outcome: "PUBLISHED"
                });

                return event;
            } catch (error) {
                span.recordException(error);
                span.setStatus({
                    code: SpanStatusCode.ERROR,
                    message: error.message
                });

                log("error", "Order event publishing failed", {
                    correlationId: event.correlationId,
                    eventId: event.eventId,
                    eventName: event.eventName,
                    orderId: event.data.orderId,
                    error: error.message,
                    outcome: "FAILED"
                });

                throw error;
            } finally {
                span.end();
            }
        }
    );
};

export const publishOrderCreated = async ({
    order,
    correlationId = randomUUID()
}) => {
    const event = createOrderCreatedEvent({
        order,
        correlationId
    });

    return publishEvent(event);
};

export const publishOrderReadyForShipment = async ({
    order,
    pickup,
    correlationId
}) => {
    const event = createOrderReadyForShipmentEvent({
        orderId: order.id,
        sellerId: order.sellerId,
        correlationId,
        shippingAddress: order.shippingAddress,
        packageDetails: order.packageDetails,
        selectedShippingRate: order.selectedShippingRate,
        pickupAddress: pickup
    });

    return publishEvent(event);
};

export const publishShipmentStatusChanged = async ({
    orderId,
    sellerId,
    shipmentId,
    shipmentStatus,
    orderStatus,
    carrier,
    trackingNumber,
    statusVersion,
    correlationId = randomUUID()
}) => {
    const event = createShipmentStatusChangedEvent({
        orderId,
        sellerId,
        shipmentId,
        shipmentStatus,
        orderStatus,
        carrier,
        trackingNumber,
        statusVersion,
        correlationId
    });

    return publishEvent(event);
};
export const publishOrderUpdated = async ({
    order,
    orderStatusVersion,
    correlationId = randomUUID()
}) => {
    const event = createOrderUpdatedEvent({
        order,
        orderStatusVersion,
        correlationId
    });

    return publishEvent(event);
};