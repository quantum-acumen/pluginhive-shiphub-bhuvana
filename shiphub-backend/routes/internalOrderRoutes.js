import express from "express";
import { timingSafeEqual } from "node:crypto";
import { processCarrierTrackingEvent } from "../services/webhookService.js";

const router = express.Router();

const isValidSecret = (provided, expected) => {
    if (typeof provided !== "string" || typeof expected !== "string" || !provided || !expected) {
        return false;
    }
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
};

// Carrier Tracking Worker hands accepted SQS events to the Order Service.
router.post("/shipment-status-changed", async (req, res, next) => {
    try {
        if (!isValidSecret(req.get("x-realtime-secret"), process.env.REALTIME_INTERNAL_SECRET)) {
            return res.status(401).json({ success: false, message: "Unauthorized" });
        }

        const message = req.body;
        if (
            message?.eventName !== "ShipmentStatusChanged" ||
            message?.version !== 1 ||
            !message?.data
        ) {
            return res.status(400).json({
                success: false,
                message: "A version 1 ShipmentStatusChanged event is required"
            });
        }
        const result = await processCarrierTrackingEvent({
            eventId: message.eventId,
            carrierCode: message.data.carrierCode,
            shipmentId: message.data.shipmentId,
            trackingNumber: message.data.trackingNumber,
            eventType: message.data.shipmentStatus,
            timestamp: message.occurredAt,
            correlationId: req.correlationId || message.correlationId
        });
        return res.status(result.httpStatus).json(result.body);
    } catch (error) {
        return next(error);
    }
});

export default router;
