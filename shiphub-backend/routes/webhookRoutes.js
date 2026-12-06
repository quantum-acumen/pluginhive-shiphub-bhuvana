import express from "express";
import { timingSafeEqual } from "node:crypto";
import { processCarrierTrackingEvent } from "../services/webhookService.js";

const router = express.Router();

const isValidSecret = (providedSecret, expectedSecret) => {
    if (!providedSecret || !expectedSecret) {
        return false;
    }

    const provided = Buffer.from(providedSecret);
    const expected = Buffer.from(expectedSecret);

    if (provided.length !== expected.length) {
        return false;
    }

    return timingSafeEqual(provided, expected);
};

router.post("/carrier", async (req, res, next) => {
    try {
        const expectedSecret = process.env.CARRIER_WEBHOOK_SECRET;
        const providedSecret = req.get("x-webhook-secret");

        if (!expectedSecret) {
            return res.status(503).json({
                success: false,
                message: "Webhook authentication is not configured"
            });
        }

        if (!isValidSecret(providedSecret, expectedSecret)) {
            return res.status(401).json({
                success: false,
                message: "Invalid webhook authentication"
            });
        }

        const result = await processCarrierTrackingEvent(req.body);

        return res.status(result.httpStatus).json(result.body);
    } catch (error) {
        next(error);
    }
});

export default router;
