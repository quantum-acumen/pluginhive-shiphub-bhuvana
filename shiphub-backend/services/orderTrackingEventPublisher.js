
import { SendMessageCommand } from "@aws-sdk/client-sqs";
import { performance } from "node:perf_hooks";
import { context, propagation, trace } from "@opentelemetry/api";

import sqsClient from "../config/sqs.js";
import { createOrderReadyForShipmentEvent } from "../events/orderEvents.js";
import log from "../utils/logger.js";

const tracer = trace.getTracer("shiphub-order-service");

export const publishOrderReadyForShipment = async ({
    order,
    pickup,
    correlationId
}) => {
    return tracer.startActiveSpan(
        "publish-order-tracking-event",
        async (span) => {
            const startedAt = performance.now();

            try {
                const queueUrl = process.env.ORDER_TO_TRACKING_QUEUE_URL;

                if (!queueUrl) {
                    throw new Error(
                        "ORDER_TO_TRACKING_QUEUE_URL is not configured"
                    );
                }

                const event = createOrderReadyForShipmentEvent({
                    orderId: order.id,
                    sellerId: order.sellerId,
                    correlationId,
                    shippingAddress: order.shippingAddress,
                    packageDetails: order.packageDetails,
                    selectedShippingRate: order.selectedShippingRate,
                    pickupAddress: pickup
                });

                // Inject the active trace context into a carrier.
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

                log("info", "Order fulfilment event published", {
                    correlationId,
                    traceId: span.spanContext().traceId,
                    eventId: event.eventId,
                    eventName: event.eventName,
                    orderId: order.id,
                    messageId: response.MessageId,
                    durationMs: Number(
                        (performance.now() - startedAt).toFixed(2)
                    ),
                    outcome: "PUBLISHED"
                });

                return event;
            } catch (error) {
                span.recordException(error);
                span.setStatus({ code: 2, message: error.message });
                throw error;
            } finally {
                span.end();
            }
        }
    );
};
