import express from "express";
import { timingSafeEqual } from "node:crypto";

import Order from "../models/order.js";
import Shipment from "../models/shipment.js";
import TrackingEvent from "../models/trackingEvent.js";
import { emitSellerStatusUpdate } from "../services/realtimeService.js";
import writeLog from "../utils/logger.js";
const router = express.Router();

const isValidSecret = (provided, expected) => {
    if (
        typeof provided !== "string" ||
        typeof expected !== "string" ||
        !provided ||
        !expected
    ) {
        return false;
    }

    const a = Buffer.from(provided);
    const b = Buffer.from(expected);

    return a.length === b.length && timingSafeEqual(a, b);
};

router.post("/shipment-status", async (req, res) => {
    try {
        const expectedSecret = process.env.REALTIME_INTERNAL_SECRET;
        const providedSecret = req.get("x-realtime-secret");

        if (!isValidSecret(providedSecret, expectedSecret)) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized"
            });
        }

        const { eventId, shipmentId } = req.body;

        if (
            typeof eventId !== "string" ||
            typeof shipmentId !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "eventId and shipmentId are required"
            });
        }

        const event = await TrackingEvent.findOne({
            eventId,
            processingStatus: "PROCESSED"
        });

        if (!event) {
            return res.status(404).json({
                success: false,
                message: "Processed tracking event not found"
            });
        }

        const shipment = await Shipment.findById(shipmentId);

        if (!shipment) {
            return res.status(404).json({
                success: false,
                message: "Shipment not found"
            });
        }

        const order = await Order.findOne({
            id: shipment.orderId
        });

        if (!order || !Number.isSafeInteger(Number(order.sellerId))) {
            return res.status(404).json({
                success: false,
                message: "Order or seller not found"
            });
        }

        emitSellerStatusUpdate(Number(order.sellerId), {
            orderId: order.id,
            shipmentId: String(shipment._id),
            orderStatus: order.status,
            shipmentStatus: shipment.status,
            trackingNumber: shipment.trackingNumber || null
        });

        return res.json({ success: true });
    } catch (error) {
        writeLog("error", "Realtime notification failed", {
            error: error.message
        });

        return res.status(500).json({
            success: false,
            message: "Unable to send realtime notification"
        });
    }
});

export default router;
