
export const ORDER_EVENTS = {
    CREATED: "OrderCreated",
    READY_FOR_SHIPMENT: "OrderReadyForShipment",
    SHIPMENT_STATUS_CHANGED: "ShipmentStatusChanged",
    UPDATED: "OrderUpdated"
};

export const ORDER_EVENT_VERSION = 1;

export const createOrderCreatedEvent = ({
    order,
    correlationId
}) => ({
    eventId: `${ORDER_EVENTS.CREATED}:${order.id}`,
    eventName: ORDER_EVENTS.CREATED,
    version: ORDER_EVENT_VERSION,
    correlationId,
    occurredAt: new Date().toISOString(),
    data: {
        orderId: order.id,
        sellerId: order.sellerId,
        customer: order.customer,
        product: order.product,
        orderStatus: order.status,
        createdAt: order.createdAt
    }
});

export const createOrderReadyForShipmentEvent = ({
    orderId,
    sellerId,
    correlationId,
    shippingAddress,
    packageDetails,
    selectedShippingRate,
    pickupAddress
}) => ({
    eventId: `${ORDER_EVENTS.READY_FOR_SHIPMENT}:${orderId}`,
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

export const createShipmentStatusChangedEvent = ({
    orderId,
    sellerId,
    shipmentId,
    shipmentStatus,
    orderStatus,
    carrier,
    trackingNumber,
    statusVersion,
    correlationId
}) => ({
    eventId: `${ORDER_EVENTS.SHIPMENT_STATUS_CHANGED}:${orderId}:${statusVersion}`,
    eventName: ORDER_EVENTS.SHIPMENT_STATUS_CHANGED,
    version: ORDER_EVENT_VERSION,
    correlationId,
    occurredAt: new Date().toISOString(),
    data: {
        orderId,
        sellerId,
        shipmentId,
        shipmentStatus,
        orderStatus,
        carrier,
        trackingNumber,
        statusVersion
    }
});
export const createOrderUpdatedEvent = ({
    order,
    orderStatusVersion,
    correlationId
}) => ({
    eventId: `${ORDER_EVENTS.UPDATED}:${order.id}:${orderStatusVersion}`,
    eventName: ORDER_EVENTS.UPDATED,
    version: ORDER_EVENT_VERSION,
    correlationId,
    occurredAt: new Date().toISOString(),
    data: {
        orderId: order.id,
        sellerId: order.sellerId,
        customer: order.customer,
        product: order.product,
        orderStatus: order.status,
        orderStatusVersion
    }
});