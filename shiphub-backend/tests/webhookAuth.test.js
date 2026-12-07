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

const processCarrierTrackingEventMock = jest.fn();

jest.unstable_mockModule("../services/webhookService.js", () => ({
    processCarrierTrackingEvent: processCarrierTrackingEventMock
}));

const webhookRoutes = (await import("../routes/webhookRoutes.js")).default;

const app = express();
app.use(express.json());
app.use("/webhooks", webhookRoutes);

describe("Webhook HTTP authentication", () => {
    const originalSecret = process.env.CARRIER_WEBHOOK_SECRET;
    const validSecret = "test-webhook-secret-123456789";

    let server;
    let baseUrl;

    beforeEach(async () => {
        process.env.CARRIER_WEBHOOK_SECRET = validSecret;

        processCarrierTrackingEventMock.mockReset();
        processCarrierTrackingEventMock.mockResolvedValue({
            httpStatus: 200,
            body: { success: true }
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
        expect(processCarrierTrackingEventMock).not.toHaveBeenCalled();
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
        expect(processCarrierTrackingEventMock).not.toHaveBeenCalled();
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
        expect(processCarrierTrackingEventMock).not.toHaveBeenCalled();
    });

    test("should process a request with the correct webhook secret", async () => {
        const payload = { eventId: "EVENT-001" };

        const response = await fetch(`${baseUrl}/webhooks/carrier`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-webhook-secret": validSecret
            },
            body: JSON.stringify(payload)
        });

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ success: true });
        expect(processCarrierTrackingEventMock).toHaveBeenCalledWith(payload);
    });
});
