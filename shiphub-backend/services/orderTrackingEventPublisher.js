
import { SendMessageCommand } from "@aws-sdk/client-sqs";
import sqsClient from "../config/sqs.js";
import { createOrderReadyForShipmentEvent } from "../events/orderEvents.js";

export const publishOrderReadyForShipment = async ({
    order,
    pickup,
    correlationId
}) => {
    const queueUrl = process.env.ORDER_TO_TRACKING_QUEUE_URL;

    if (!queueUrl) {
        throw new Error("ORDER_TO_TRACKING_QUEUE_URL is not configured");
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

    console.log(JSON.stringify({
        service: "order-service",
        message: "Order event published",
        eventId: event.eventId,
        eventName: event.eventName,
        correlationId,
        messageId: response.MessageId
    }));

    return event;
};
