import { SendMessageCommand } from "@aws-sdk/client-sqs";
import { performance } from "node:perf_hooks";

import sqsClient from "../config/sqs.js";
import { createOrderReadyForShipmentEvent } from "../events/orderEvents.js";
import log from "../utils/logger.js";

export const publishOrderReadyForShipment = async ({
    order,
    pickup,
    correlationId
}) => {
    const startedAt = performance.now();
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

    const response = await sqsClient.send(
        new SendMessageCommand({
            QueueUrl: queueUrl,
            MessageBody: JSON.stringify(event)
        })
    );

    log("info", "Order fulfilment event published", {
        correlationId,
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
};