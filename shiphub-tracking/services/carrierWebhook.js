import { createHmac, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { SendMessageCommand } from "@aws-sdk/client-sqs";
import sqsClient from "../config/sqs.js";
import log from "../utils/logger.js";

const EVENT_TYPES = new Set(["PICKED_UP", "IN_TRANSIT", "DELIVERED"]);

const signatureMatches = (rawBody, signature, secret) => {
    if (!Buffer.isBuffer(rawBody) || !signature || !secret) return false;
    const supplied = Buffer.from(signature);
    const expected = Buffer.from(
        `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`
    );
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
};

const validateEvent = (event) => {
    if (!event || typeof event !== "object" || Array.isArray(event)) {
        return "Request body must be a JSON object";
    }
    for (const field of [
        "eventId", "carrierCode", "shipmentId", "trackingNumber", "eventType", "timestamp"
    ]) {
        if (typeof event[field] !== "string" || !event[field].trim()) {
            return `${field} is required and must be a non-empty string`;
        }
    }
    if (!EVENT_TYPES.has(event.eventType)) return "Invalid eventType";
    if (!mongoose.isValidObjectId(event.shipmentId)) return "Invalid shipmentId";
    if (Number.isNaN(Date.parse(event.timestamp))) return "Invalid timestamp";
    return null;
};

export const receiveCarrierWebhook = async ({ carrier, rawBody, signature, correlationId }) => {
    const secret = process.env.CARRIER_WEBHOOK_SECRET;
    if (!secret) return { status: 503, body: { success: false, message: "Webhook authentication is not configured" } };
    if (!signatureMatches(rawBody, signature, secret)) {
        return { status: 401, body: { success: false, message: "Invalid webhook signature" } };
    }

    let event;
    try {
        event = JSON.parse(rawBody.toString("utf8"));
    } catch {
        return { status: 400, body: { success: false, message: "Invalid JSON body" } };
    }

    const validationError = validateEvent(event);
    if (validationError) return { status: 400, body: { success: false, message: validationError } };
    if (carrier !== event.carrierCode) {
        return { status: 400, body: { success: false, message: "Carrier path does not match carrierCode" } };
    }
    if (!process.env.SQS_QUEUE_URL) {
        throw new Error("SQS_QUEUE_URL is not configured");
    }

    const queuedEvent = { ...event, correlationId: correlationId || event.correlationId };
    const result = await sqsClient.send(new SendMessageCommand({
        QueueUrl: process.env.SQS_QUEUE_URL,
        MessageBody: JSON.stringify(queuedEvent)
    }));
    log("info", "Signed carrier event accepted into SQS", {
        correlationId: queuedEvent.correlationId,
        eventId: event.eventId,
        eventName: event.eventType,
        carrierCode: event.carrierCode,
        messageId: result.MessageId,
        outcome: "ACCEPTED"
    });
    return {
        status: 202,
        body: { success: true, message: "Tracking event accepted for processing", messageId: result.MessageId }
    };
};
