
import { randomUUID } from "node:crypto";

export const ORDER_EVENTS = {
    READY_FOR_SHIPMENT: "OrderReadyForShipment"
};

export const ORDER_EVENT_VERSION = 1;

export const createOrderReadyForShipmentEvent = ({
    orderId,
    sellerId,
    correlationId,
    shippingAddress,
    packageDetails,
    selectedShippingRate,
    pickupAddress
}) => ({
    eventId: randomUUID(),
    eventName: ORDER_EVENTS.READY_FOR_SHIPMENT,
    version: ORDER_EVENT_VERSION,
    correlationId,
    occurredAt: new Date().toISOString(),
    data: {
        orderId,
        sellerId,
        shippingAddress,
        packageDetails,
        selectedShippingRate,
        pickupAddress
    }
});
