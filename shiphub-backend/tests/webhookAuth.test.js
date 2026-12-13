import {
    jest,
    describe,
    test,
    expect,
    beforeEach,
    afterEach
} from "@jest/globals";

import express from "express";
import { createServer } from "node:http";

const sendCarrierTrackingEventMock = jest.fn();
const validateCarrierTrackingEventMock = jest.fn();

jest.unstable_mockModule("../services/sqsService.js", () => ({
    sendCarrierTrackingEvent: sendCarrierTrackingEventMock
}));

jest.unstable_mockModule("../services/webhookService.js", () => ({
    validateCarrierTrackingEvent: validateCarrierTrackingEventMock
}));

const webhookRoutes = (await import("../routes/webhookRoutes.js")).default;

const app = express();
app.use(express.json());

app.use((req, res, next) => {
    req.correlationId = req.get("x-correlation-id") || "test-correlation-123";
    next();
});

app.use("/webhooks", webhookRoutes);

describe("Webhook HTTP authentication", () => {
    const originalSecret = process.env.CARRIER_WEBHOOK_SECRET;
    const validSecret = "test-webhook-secret-123456789";

    let server;
    let baseUrl;

    beforeEach(async () => {
        process.env.CARRIER_WEBHOOK_SECRET = validSecret;

        validateCarrierTrackingEventMock.mockReset();
        validateCarrierTrackingEventMock.mockReturnValue(null);

        sendCarrierTrackingEventMock.mockReset();
        sendCarrierTrackingEventMock.mockResolvedValue({
            messageId: "SQS-MESSAGE-001"
        });

        server = createServer(app);

        await new Promise(resolve => {
            server.listen(0, "127.0.0.1", resolve);
        });

        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    afterEach(async () => {
        if (server) {
            await new Promise((resolve, reject) => {
                server.close(error => error ? reject(error) : resolve());
            });
        }

        if (originalSecret === undefined) {
            delete process.env.CARRIER_WEBHOOK_SECRET;
        } else {
            process.env.CARRIER_WEBHOOK_SECRET = originalSecret;
        }
    });

    test("should reject a request without a webhook secret", async () => {
        const response = await fetch(`${baseUrl}/webhooks/carrier`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ eventId: "EVENT-001" })
        });

        expect(response.status).toBe(401);
        expect(sendCarrierTrackingEventMock).not.toHaveBeenCalled();
    });

    test("should reject an incorrect webhook secret", async () => {
        const response = await fetch(`${baseUrl}/webhooks/carrier`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-webhook-secret": "incorrect-secret"
            },
            body: JSON.stringify({ eventId: "EVENT-001" })
        });

        expect(response.status).toBe(401);
        expect(sendCarrierTrackingEventMock).not.toHaveBeenCalled();
    });

    test("should return 503 when webhook authentication is not configured", async () => {
        delete process.env.CARRIER_WEBHOOK_SECRET;

        const response = await fetch(`${baseUrl}/webhooks/carrier`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-webhook-secret": validSecret
            },
            body: JSON.stringify({ eventId: "EVENT-001" })
        });

        expect(response.status).toBe(503);
        expect(sendCarrierTrackingEventMock).not.toHaveBeenCalled();
    });

    test("should reject an invalid payload", async () => {
        validateCarrierTrackingEventMock.mockReturnValue("Invalid eventType");

        const response = await fetch(`${baseUrl}/webhooks/carrier`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-webhook-secret": validSecret
            },
            body: JSON.stringify({ eventId: "EVENT-001" })
        });

        expect(response.status).toBe(400);
        expect(sendCarrierTrackingEventMock).not.toHaveBeenCalled();
    });

    test("should accept a valid request and send it to SQS", async () => {
        const payload = { eventId: "EVENT-001" };

        const response = await fetch(`${baseUrl}/webhooks/carrier`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-webhook-secret": validSecret,
                "x-correlation-id": "test-correlation-123"
            },
            body: JSON.stringify(payload)
        });

        expect(response.status).toBe(202);
        expect(await response.json()).toEqual({
            success: true,
            message: "Tracking event accepted for processing",
            messageId: "SQS-MESSAGE-001"
        });

        expect(validateCarrierTrackingEventMock).toHaveBeenCalledWith(payload);
        expect(sendCarrierTrackingEventMock).toHaveBeenCalledWith(
            payload,
            "test-correlation-123"
        );
    });
});