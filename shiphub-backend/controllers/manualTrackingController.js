import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Order from "../models/order.js";
import Shipment from "../models/shipment.js";

const nextTrackingEvent = {
    MANIFESTED: "PICKED_UP",
    PICKED_UP: "IN_TRANSIT",
    IN_TRANSIT: "DELIVERED"
};

export const simulateCarrierTrackingEvent = async (req, res, next) => {
    try {
        if (process.env.ENABLE_MANUAL_TRACKING_SIMULATION !== "true") {
            return res.sendStatus(404);
        }

        const { orderId, shipmentId } = req.params;
        const { eventType } = req.body || {};

        if (!mongoose.isValidObjectId(shipmentId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid shipment ID"
            });
        }

        const order = await Order.findOne({
            id: orderId,
            sellerId: req.seller.id
        }).lean();
        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        const shipment = await Shipment.findOne({
            _id: shipmentId,
            orderId
        }).lean();
        if (!shipment) {
            return res.status(404).json({
                success: false,
                message: "Shipment not found for this order"
            });
        }

        const expectedEvent = nextTrackingEvent[shipment.status];
        if (eventType !== expectedEvent) {
            return res.status(409).json({
                success: false,
                message: expectedEvent
                    ? `The next valid carrier event is ${expectedEvent}`
                    : "This shipment has no further tracking transition"
            });
        }

        const carrierApiUrl = process.env.CARRIER_API_URL || "http://localhost:4000";
        const response = await fetch(`${carrierApiUrl}/api/tracking-events`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(req.correlationId
                    ? { "x-correlation-id": req.correlationId }
                    : {})
            },
            body: JSON.stringify({
                eventId: `MANUAL-${randomUUID()}`,
                shipmentId: String(shipment._id),
                trackingNumber: shipment.trackingNumber,
                carrierCode: shipment.carrierCode,
                eventType,
                correlationId: req.correlationId
            }),
            signal: AbortSignal.timeout(10000)
        });
        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
            return res.status(response.status).json({
                success: false,
                message: result.message || "Mock carrier could not submit the tracking event"
            });
        }

        return res.status(202).json({
            success: true,
            message: `${eventType} was sent by the mock carrier and is processing asynchronously`,
            eventId: result.event?.eventId || result.eventId
        });
    } catch (error) {
        return next(error);
    }
};
