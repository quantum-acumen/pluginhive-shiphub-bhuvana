import express from "express";
import rateLimit from "express-rate-limit";
import { timingSafeEqual } from "node:crypto";
import { sendCarrierTrackingEvent } from "../services/sqsService.js";
import { validateCarrierTrackingEvent } from "../services/webhookService.js";
const router = express.Router();
const webhookRateLimit = Number.parseInt(
    process.env.CARRIER_WEBHOOK_RATE_LIMIT || "600",
    10
);
if (!Number.isSafeInteger(webhookRateLimit) || webhookRateLimit < 1) {
    throw new Error("CARRIER_WEBHOOK_RATE_LIMIT must be a positive integer.");
}
const webhookLimiter = rateLimit({
    windowMs: 60 * 1000,
    // Day 43's sustained load profile is 5 requests/second. Keep a 2x
    // allowance for that workload while retaining a configurable guardrail.
    limit: webhookRateLimit,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many webhook requests. Try again later."
    }
});
const isValidSecret = (providedSecret, expectedSecret) => {
    if (
        typeof providedSecret !== "string" ||
        typeof expectedSecret !== "string" ||
        !providedSecret ||
        !expectedSecret
    ) {
        return false;
    }
    const provided = Buffer.from(providedSecret);
    const expected = Buffer.from(expectedSecret);
    if (provided.length !== expected.length) {
        return false;
    }
    return timingSafeEqual(provided, expected);
};


router.post(["/carrier", "/carrier/:carrier"], webhookLimiter, async (req, res, next) => {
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

        const validationError = validateCarrierTrackingEvent(req.body);

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        if (
            req.params.carrier &&
            req.params.carrier !== req.body.carrierCode
        ) {
            return res.status(400).json({
                success: false,
                message: "Carrier path does not match carrierCode"
            });
        }

        const result = await sendCarrierTrackingEvent(
            req.body,
            req.correlationId
        );

        return res.status(202).json({
            success: true,
            message: "Tracking event accepted for processing",
            messageId: result.messageId
        });
    } catch (error) {
        return next(error);
    }
});


export default router;
