import {
    test,
    before,
    after
} from "node:test";

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import net from "node:net";
import { fileURLToPath } from "node:url";

const projectDirectory = fileURLToPath(new URL("..", import.meta.url));

const getFreePort = async () => {
    const server = net.createServer();

    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });

    const port = server.address().port;

    await new Promise(resolve => server.close(resolve));

    return port;
};

const startFixture = async (responses = [200]) => {
    const backendPort = await getFreePort();
    const carrierPort = await getFreePort();

    const requestTimes = [];
    const webhookRequests = [];

    const backend = createServer((req, res) => {
        requestTimes.push(Date.now());
        const chunks = [];
        req.on("data", chunk => chunks.push(chunk));
        req.on("end", () => {
            const body = Buffer.concat(chunks);
            const expectedSignature = `sha256=${createHmac(
                "sha256",
                "test-webhook-secret"
            ).update(body).digest("hex")}`;
            webhookRequests.push({
                path: req.url,
                signatureValid: req.headers["x-webhook-signature"] === expectedSignature
            });
        });

        const status = responses[
            Math.min(requestTimes.length - 1, responses.length - 1)
        ];

        res.writeHead(status, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            success: status >= 200 && status < 300,
            message: status === 200 ? "Accepted" : "Simulated failure"
        }));
    });

    await new Promise(resolve => {
        backend.listen(backendPort, "127.0.0.1", resolve);
    });

    const carrier = spawn(process.execPath, ["server.js"], {
        cwd: projectDirectory,
        env: {
            ...process.env,
            PORT: String(carrierPort),
            SHIPHUB_WEBHOOK_URL:
                `http://127.0.0.1:${backendPort}/webhooks/carrier`,
            CARRIER_WEBHOOK_SECRET: "test-webhook-secret",
            MOCK_WEBHOOK_RETRY_DELAYS_MS: "30,60,120,240"
        },
        stdio: "ignore"
    });

    const baseUrl = `http://127.0.0.1:${carrierPort}`;

    let ready = false;

    for (let i = 0; i < 50; i++) {
        if (carrier.exitCode !== null) {
            throw new Error("Mock carrier server exited unexpectedly");
        }

        try {
            const response = await fetch(`${baseUrl}/health`);

            if (response.ok) {
                ready = true;
                break;
            }
        } catch {
            // Server is still starting.
        }

        await new Promise(resolve => setTimeout(resolve, 100));
    }

    if (!ready) {
        carrier.kill();
        backend.close();
        throw new Error("Mock carrier server did not start");
    }

    const sendEvent = async (eventId) => {
        return fetch(`${baseUrl}/api/tracking-events`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                eventId,
                shipmentId: "SHIP-TEST-001",
                trackingNumber: "TRACK-TEST-001",
                carrierCode: "MOCK_EXPRESS",
                eventType: "PICKED_UP"
            })
        });
    };

    const close = async () => {
        carrier.kill("SIGTERM");

        await new Promise(resolve => {
            if (carrier.exitCode !== null) {
                resolve();
            } else {
                carrier.once("exit", resolve);
            }
        });

        await new Promise(resolve => backend.close(resolve));
    };

    return {
        baseUrl,
        requestTimes,
        webhookRequests,
        sendEvent,
        close
    };
};

test("delivers successfully after temporary failures", async () => {
    const fixture = await startFixture([503, 503, 200]);

    try {
        const response = await fixture.sendEvent("TEST-SUCCESS-001");
        const result = await response.json();

        assert.equal(response.status, 200);
        assert.equal(result.success, true);
        assert.equal(result.attempts.length, 3);
        assert.equal(fixture.requestTimes.length, 3);
        assert.ok(fixture.webhookRequests.every(request =>
            request.path === "/webhooks/carrier/MOCK_EXPRESS" && request.signatureValid
        ));

        const deliveryResponse = await fetch(
            `${fixture.baseUrl}/api/tracking-events/TEST-SUCCESS-001/delivery`
        );

        const delivery = await deliveryResponse.json();

        assert.equal(delivery.delivery.status, "DELIVERED");
        assert.equal(delivery.delivery.attempts.length, 3);

        const firstDelay =
            fixture.requestTimes[1] - fixture.requestTimes[0];

        const secondDelay =
            fixture.requestTimes[2] - fixture.requestTimes[1];

        assert.ok(firstDelay >= 25, `First delay was ${firstDelay}ms`);
        assert.ok(secondDelay >= 55, `Second delay was ${secondDelay}ms`);

        console.log("Successful retry and backoff verified.");
    } finally {
        await fixture.close();
    }
});

test("stops after five failed delivery attempts", async () => {
    const fixture = await startFixture([503]);

    try {
        const response = await fixture.sendEvent("TEST-FAIL-001");
        const result = await response.json();

        assert.equal(response.status, 502);
        assert.equal(result.success, false);
        assert.equal(result.attempts.length, 5);
        assert.equal(fixture.requestTimes.length, 5);

        const expectedMinimumDelays = [25, 55, 115, 235];

        for (let i = 0; i < expectedMinimumDelays.length; i++) {
            const actualDelay =
                fixture.requestTimes[i + 1] - fixture.requestTimes[i];

            assert.ok(
                actualDelay >= expectedMinimumDelays[i],
                `Retry ${i + 1} delay was ${actualDelay}ms`
            );
        }

        console.log("Five attempts and exponential backoff verified.");
    } finally {
        await fixture.close();
    }
});

test("does not retry permanent HTTP 400 errors", async () => {
    const fixture = await startFixture([400]);

    try {
        const response = await fixture.sendEvent("TEST-400-001");
        const result = await response.json();

        assert.equal(response.status, 502);
        assert.equal(result.success, false);
        assert.equal(result.attempts.length, 1);
        assert.equal(fixture.requestTimes.length, 1);

        console.log("Permanent failure without retry verified.");
    } finally {
        await fixture.close();
    }
});

test("opens circuit breaker after three failed deliveries", async () => {
    const fixture = await startFixture([503]);

    try {
        for (let i = 1; i <= 3; i++) {
            const response = await fixture.sendEvent(
                `TEST-CIRCUIT-${i}`
            );

            assert.equal(response.status, 502);
        }

        const statusResponse = await fetch(
            `${fixture.baseUrl}/api/circuit-breaker`
        );

        const status = await statusResponse.json();

        assert.equal(status.state, "OPEN");
        assert.equal(status.failureCount, 3);

        const requestsBefore = fixture.requestTimes.length;

        const blockedResponse = await fixture.sendEvent(
            "TEST-CIRCUIT-BLOCKED"
        );

        assert.equal(blockedResponse.status, 503);
        assert.equal(fixture.requestTimes.length, requestsBefore);

        console.log("Circuit breaker protection verified.");
    } finally {
        await fixture.close();
    }
});
