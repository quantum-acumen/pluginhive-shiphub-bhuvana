import { trace } from "@opentelemetry/api";
import express from "express";
import { Counter, register } from "prom-client";
import { randomUUID } from "node:crypto";

const app = express();
const PORT = process.env.PORT || 4000;

const carrierRequestsTotal = new Counter({
    name: "shiphub_carrier_mock_requests_total",
    help: "Total completed HTTP requests handled by the carrier mock",
    labelNames: ["status_class"]
});



app.use(express.json());


app.use((req, res, next) => {
    if (req.path === "/metrics") {
        return next();
    }

    res.on("finish", () => {
        const statusClass = `${Math.floor(res.statusCode / 100)}xx`;
        const allowedClasses = ["2xx", "3xx", "4xx", "5xx"];

        carrierRequestsTotal.inc({
            status_class: allowedClasses.includes(statusClass)
                ? statusClass
                : "other"
        });
    });

    next();
});

app.get("/metrics", async (req, res) => {
    const address = req.socket.remoteAddress;
    const isLoopback =
        address === "127.0.0.1" ||
        address === "::1" ||
        address === "::ffff:127.0.0.1";

    if (!isLoopback) {
        return res.sendStatus(404);
    }

    try {
        res.setHeader("Content-Type", register.contentType);
        res.end(await register.metrics());
    } catch {
        res.status(500).end("Unable to collect carrier metrics");
    }
});



app.use((req, res, next) => {
    const incomingId = req.get("x-correlation-id");
    const isValid =
        typeof incomingId === "string" &&
        /^[a-zA-Z0-9._-]{1,128}$/.test(incomingId);

    req.correlationId = isValid ? incomingId : randomUUID();

    const activeSpan = trace.getActiveSpan();
    if (activeSpan) {
        activeSpan.setAttribute("correlationId", req.correlationId);
    }

    res.setHeader("x-correlation-id", req.correlationId);
    next();
});

const generatedLabels = new Map();
const generatedManifests = new Map();

// Health check
app.get("/health", (req, res) => {
    res.json({
        success: true,
        service: "ShipHub Mock Carrier",
        status: "healthy"
    });
});
const createMockPdf = (title, lines) => {
    const escapePdfText = (value) =>
        String(value).replace(/[()\\]/g, "\\$&");
    const textLines = [title, ...lines];
    const commands = textLines
        .map((line, index) => {
            const y = 750 - index * 30;
            return `BT /F1 12 Tf 50 ${y} Td (${escapePdfText(line)}) Tj ET`;
        })
        .join("\n");

    const stream = commands;
    const pdf = [
        "%PDF-1.4",
        "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
        "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
        "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
        "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
        `5 0 obj << /Length ${Buffer.byteLength(stream)} >> stream\n${stream}\nendstream endobj`,
        "trailer << /Root 1 0 R >>",
        "%%EOF"
    ].join("\n");   // js object

    return Buffer.from(pdf).toString("base64"); // readable text format
};
// Address validation
const validateAddress = (address) => {
    return (
        address &&
        typeof address.city === "string" &&
        address.city.trim().length > 0 &&
        /^\d{6}$/.test(
            String(address.pincode ?? address.postalCode)
        )
    );
};

// Package validation
const validatePackage = (details) => {
    return (
        details &&
        Number(details.weightKg) > 0 &&
        Number(details.lengthCm) > 0 &&
        Number(details.widthCm) > 0 &&
        Number(details.heightCm) > 0
    );
};

// Calculate shipping rates
const calculateRates = (shipment) => {
    const {
        pickup,
        delivery,
        packageDetails,
        allowedCarrierCodes = []
    } = shipment;
    const volumetricWeight =
        (packageDetails.lengthCm *
            packageDetails.widthCm *
            packageDetails.heightCm) / 5000;

    const chargeableWeight = Math.max(
        packageDetails.weightKg,
        volumetricWeight
    );

    const sameCity =
        pickup.city.toLowerCase() === delivery.city.toLowerCase();

    const cityMultiplier = sameCity ? 1 : 1.35;

    const carriers = [
        {
            carrierCode: "MOCK_EXPRESS",
            carrierName: "Mock Express",
            serviceType: "Express",
            basePrice: 65,
            perKg: 35,
            deliveryDays: sameCity ? 1 : 2
        },
        {
            carrierCode: "SWIFT_POST",
            carrierName: "Swift Post",
            serviceType: "Standard",
            basePrice: 40,
            perKg: 22,
            deliveryDays: sameCity ? 2 : 4
        }
    ];

    return carriers
        .filter(carrier =>
            allowedCarrierCodes.length === 0 ||
            allowedCarrierCodes.includes(carrier.carrierCode)
        )
        .map(carrier => ({
            carrierCode: carrier.carrierCode,
            carrierName: carrier.carrierName,
            serviceType: carrier.serviceType,
            price: Number(
                (
                    (carrier.basePrice +
                        carrier.perKg * chargeableWeight) *
                    cityMultiplier
                ).toFixed(2)
            ),
            currency: "INR",
            estimatedDeliveryDays: carrier.deliveryDays
        }))
        .sort((a, b) => a.price - b.price);  //low to high
};

const SUPPORTED_CARRIERS = ["MOCK_EXPRESS", "SWIFT_POST"];
const createDefaultFailureConfig = (carrierCode) => {
    const prefix =
        carrierCode === "MOCK_EXPRESS"
            ? "MOCK_EXPRESS"
            : "SWIFT_POST";

    return {
        mode: process.env[`${prefix}_FAILURE_MODE`] || "off",
        delayMs: Number(process.env[`${prefix}_DELAY_MS`] || 5000),
        failEveryN: Number(process.env[`${prefix}_FAIL_EVERY_N`] || 3),
        statusCode: Number(process.env[`${prefix}_STATUS_CODE`] || 503)
    };
};

const carrierFailureConfig = {
    MOCK_EXPRESS: createDefaultFailureConfig("MOCK_EXPRESS"),
    SWIFT_POST: createDefaultFailureConfig("SWIFT_POST")
};

const carrierFailureCounters = {
    MOCK_EXPRESS: 0,
    SWIFT_POST: 0
};

const FAILURE_MODES = [
    "off",
    "server_error",
    "slow",
    "intermittent",
    "malformed"
];

const sleep = (ms) =>
    new Promise(resolve => setTimeout(resolve, ms));

const applyCarrierFailure = async (carrierCode, res) => {
    const config = carrierFailureConfig[carrierCode];

    if (!config || config.mode === "off") {
        return false;
    }

    if (config.mode === "server_error") {
        res.status(config.statusCode).json({
            success: false,
            message: `${carrierCode} is temporarily unavailable`
        });
        return true;
    }

    if (config.mode === "slow") {
        await sleep(config.delayMs);
        return false;
    }

    if (config.mode === "intermittent") {
        carrierFailureCounters[carrierCode]++;

        if (
            carrierFailureCounters[carrierCode] %
            config.failEveryN === 0
        ) {
            res.status(config.statusCode).json({
                success: false,
                message: `${carrierCode} intermittent failure`
            });
            return true;
        }

        return false;
    }

    if (config.mode === "malformed") {
        res.json({
            success: true,
            rates: "invalid-rate-data"
        });
        return true;
    }

    return false;
};

const authenticateFailureAdmin = (req, res, next) => {
    const adminToken = process.env.MOCK_FAILURE_ADMIN_TOKEN;

    if (!adminToken) {
        return res.status(503).json({
            success: false,
            message: "Failure injection admin token is not configured"
        });
    }

    if (req.headers["x-admin-token"] !== adminToken) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized"
        });
    }

    next();
};

// Inspect current failure-injection settings
app.get(
    "/admin/failure-injection",
    authenticateFailureAdmin,
    (req, res) => {
        return res.json({
            success: true,
            carriers: carrierFailureConfig
        });
    }
);

// Update failure-injection settings without restarting the server
app.post(
    "/admin/failure-injection",
    authenticateFailureAdmin,
    (req, res) => {
        const { carrierCode, mode, delayMs, failEveryN, statusCode } =
            req.body;

        if (!SUPPORTED_CARRIERS.includes(carrierCode)) {
            return res.status(400).json({
                success: false,
                message: "Unsupported carrier code"
            });
        }

        if (!FAILURE_MODES.includes(mode)) {
            return res.status(400).json({
                success: false,
                message: `Mode must be one of: ${FAILURE_MODES.join(", ")}`
            });
        }

        if (
            delayMs !== undefined &&
            (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 60000)
        ) {
            return res.status(400).json({
                success: false,
                message: "delayMs must be an integer between 0 and 60000"
            });
        }

        if (
            failEveryN !== undefined &&
            (!Number.isInteger(failEveryN) || failEveryN < 1)
        ) {
            return res.status(400).json({
                success: false,
                message: "failEveryN must be a positive integer"
            });
        }

        if (
            statusCode !== undefined &&
            ![500, 502, 503, 504].includes(statusCode)
        ) {
            return res.status(400).json({
                success: false,
                message: "statusCode must be 500, 502, 503, or 504"
            });
        }

        carrierFailureConfig[carrierCode] = {
            ...carrierFailureConfig[carrierCode],
            mode,
            ...(delayMs !== undefined && { delayMs }),
            ...(failEveryN !== undefined && { failEveryN }),
            ...(statusCode !== undefined && { statusCode })
        };

        carrierFailureCounters[carrierCode] = 0;

        console.log(
            `[Failure Injection] ${carrierCode} mode changed to ${mode}`
        );

        return res.json({
            success: true,
            message: `Failure injection updated for ${carrierCode}`,
            config: carrierFailureConfig[carrierCode]
        });
    }
);

// Get shipping rates

app.post("/api/rates", async (req, res) => {
    try {
        const {
            pickup,
            delivery,
            packageDetails,
            allowedCarrierCodes
        } = req.body;

        if (
            !validateAddress(pickup) ||
            !validateAddress(delivery) ||
            !validatePackage(packageDetails)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid shipment information"
            });
        }

        if (process.env.MOCK_CARRIER_FAIL === "true") {
            return res.status(503).json({
                success: false,
                message: "Mock carrier is temporarily unavailable"
            });
        }

        const requestedCarriers =
            Array.isArray(allowedCarrierCodes) &&
            allowedCarrierCodes.length > 0
                ? allowedCarrierCodes
                : SUPPORTED_CARRIERS;

        // The backend normally requests one carrier per API call.
        // Apply failure injection independently to that carrier.
        for (const carrierCode of requestedCarriers) {
            if (!SUPPORTED_CARRIERS.includes(carrierCode)) {
                continue;
            }

            const failed = await applyCarrierFailure(carrierCode, res);

            if (failed) {
                return;
            }
        }

        // Keep support for the existing global delay setting.
        const globalDelay = Number(
            process.env.MOCK_CARRIER_DELAY_MS || 0
        );

        if (globalDelay > 0) {
            await sleep(globalDelay);
        }

        const rates = calculateRates({
            pickup,
            delivery,
            packageDetails,
            allowedCarrierCodes
        });

        return res.json({
            success: true,
            rates
        });
    } catch (error) {
        console.error("Rate error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to calculate shipping rates"
        });
    }
});


const scheduleAutomaticTrackingEvents = (label) => {
    const events = [
        { eventType: "PICKED_UP", delay: 10000 },
        { eventType: "IN_TRANSIT", delay: 20000 },
        { eventType: "DELIVERED", delay: 30000 }
    ];

    events.forEach(({ eventType, delay }) => {
        setTimeout(async () => {
            try {
                const response = await fetch(
                    `http://127.0.0.1:${PORT}/api/tracking-events`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            ...(label.correlationId
                                ? { "x-correlation-id": label.correlationId }
                                : {})
                        },
                        body: JSON.stringify({
                            shipmentId: label.shipmentId,
                            correlationId: label.correlationId,
                            trackingNumber: label.trackingNumber,
                            carrierCode: label.carrierCode,
                            eventType,
                            eventId: `EVT-AUTO-${randomUUID()}`
                        })
                    }
                );

                const result = await response.json();

                if (!response.ok) {
                    console.error(
                        `Automatic ${eventType} event failed:`,
                        result
                    );
                    return;
                }

                console.log(
                    `Automatic ${eventType} event sent successfully`
                );
            } catch (error) {
                console.error(
                    `Automatic ${eventType} event error:`,
                    error.message
                );
            }
        }, delay);
    });
};

// Generate shipping label
app.post("/api/labels", async (req, res) => {
    try {
        const {
            shipmentId,
            orderId,
            carrierCode,
            carrierName,
            serviceType,
            correlationId
        } = req.body;

        if (
            !shipmentId ||
            !orderId ||
            !carrierCode ||
            !carrierName ||
            !serviceType
        ) {
            return res.status(400).json({
                success: false,
                message: "Required label information is missing"
            });
        }

        if (generatedLabels.has(shipmentId)) {
            const existingLabel = generatedLabels.get(shipmentId);

            existingLabel.correlationId = correlationId || req.correlationId;

            return res.json({
                success: true,
                label: existingLabel,
                reused: true
            });
        }

        if (process.env.MOCK_CARRIER_FAIL === "true") {
            return res.status(503).json({
                success: false,
                message: "Carrier label service is unavailable"
            });
        }

        const label = {
            shipmentId,
            orderId,
            carrierCode,
            carrierName,
            serviceType,
            correlationId: correlationId || req.correlationId,
            trackingNumber: `TRK-${randomUUID().slice(0, 12).toUpperCase()}`,
            labelReference: `LBL-${randomUUID().slice(0, 12).toUpperCase()}`,
            labelUrl: `https://mock-carrier.local/labels/${shipmentId}`,
            createdAt: new Date().toISOString(),
            labelPdfBase64: createMockPdf("SHIPHUB SHIPPING LABEL", [
                `Shipment: ${shipmentId}`,
                `Order: ${orderId}`,
                `Carrier: ${carrierName}`,
                `Tracking: TRK-${shipmentId}`,
                `Service: ${serviceType}`
            ])
        };
        generatedLabels.set(shipmentId, label);
        console.log("PDF DEBUG:", JSON.stringify({
            pdfType: typeof label.labelPdfBase64,
            pdfLength: label.labelPdfBase64?.length,
            hasPdf: Boolean(label.labelPdfBase64),
            labelKeys: Object.keys(label)
        }));
        return res.status(201).json({
            success: true,
            label,
            reused: false
        });
    } catch (error) {
        console.error("Label error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to generate shipping label"
        });
    }
});

// Create carrier manifest
app.post("/api/manifests", async (req, res) => {
    try {
        const {
            carrierCode,
            shipmentIds,
            trackingNumbers
        } = req.body;

        if (
            !carrierCode ||
            !Array.isArray(shipmentIds) ||
            shipmentIds.length === 0 ||
            !Array.isArray(trackingNumbers) ||
            trackingNumbers.length !== shipmentIds.length
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid shipment IDs and tracking numbers are required"
            });
        }

        const existingKey = [...shipmentIds].sort().join(":");  // array to one string
        if (generatedManifests.has(existingKey)) {
            return res.json({
                success: true,
                manifest: generatedManifests.get(existingKey),  //returns before previous manifest
                reused: true
            });
        }

        if (process.env.MOCK_CARRIER_FAIL === "true") {
            return res.status(503).json({
                success: false,
                message: "Carrier manifest service is unavailable"
            });
        }

        const manifestReference =
            `MAN-${randomUUID().slice(0, 12).toUpperCase()}`;

        const manifest = {
            manifestReference,
            carrierCode,
            shipmentIds,
            trackingNumbers,
            shipmentCount: shipmentIds.length,
            createdAt: new Date().toISOString(),
            manifestPdfBase64: createMockPdf("SHIPHUB SHIPPING MANIFEST", [
                `Manifest: ${manifestReference}`,
                `Carrier: ${carrierCode}`,
                `Shipments: ${shipmentIds.join(", ")}`,
                `Tracking: ${trackingNumbers.join(", ")}`
            ])
        };
        generatedManifests.set(existingKey, manifest);
        if (process.env.DISABLE_AUTO_TRACKING_EVENTS !== "true") {
            shipmentIds.forEach((shipmentId) => {
                const label = generatedLabels.get(shipmentId);
                if (label) {
                    scheduleAutomaticTrackingEvents(label);
                }
            });
        }
        return res.status(201).json({
            success: true,
            manifest,
            reused: false
        });
    } catch (error) {
        console.error("Manifest error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to create shipping manifest"
        });
    }
});

const deliveryRecords = new Map(); //circuit breaker
const retryDelays = (
    process.env.MOCK_WEBHOOK_RETRY_DELAYS_MS || "1000,2000,4000,8000"
).split(",").map(Number);
const FAILURE_THRESHOLD = 3;
const OPEN_DURATION_MS = 15000;
const circuitBreaker = {
    state: "CLOSED",
    failureCount: 0,
    openedAt: null,
    probeInProgress: false
};

// Open the circuit
const openCircuit = () => {
    circuitBreaker.state = "OPEN";
    circuitBreaker.openedAt = Date.now();
    circuitBreaker.probeInProgress = false;

    console.log("Circuit breaker is OPEN");
};

// Close the circuit
const closeCircuit = () => {
    circuitBreaker.state = "CLOSED";
    circuitBreaker.failureCount = 0;
    circuitBreaker.openedAt = null;
    circuitBreaker.probeInProgress = false;

    console.log("Circuit breaker is CLOSED");
};

// Record a failed delivery
const recordDeliveryFailure = () => {
    circuitBreaker.failureCount++;

    console.log(
        `Circuit breaker failure count: ${circuitBreaker.failureCount}`
    );

    if (circuitBreaker.failureCount >= FAILURE_THRESHOLD) {
        openCircuit();
    }
};

// Check whether a webhook request is allowed
const getCircuitPermission = () => {
    if (circuitBreaker.state === "OPEN") {
        const elapsed = Date.now() - circuitBreaker.openedAt;

        if (elapsed < OPEN_DURATION_MS) {
            return {
                allowed: false,
                message: "Circuit breaker is OPEN. Try again later."
            };
        }

        circuitBreaker.state = "HALF_OPEN";
        circuitBreaker.probeInProgress = false;

        console.log("Circuit breaker is HALF_OPEN");
    }

    if (circuitBreaker.state === "HALF_OPEN") {
        if (circuitBreaker.probeInProgress) {
            return {
                allowed: false,
                message: "Circuit breaker recovery test is already running."
            };
        }

        circuitBreaker.probeInProgress = true;

        return {
            allowed: true,
            isProbe: true
        };
    }

    return {
        allowed: true,
        isProbe: false
    };
};

// Inspect circuit breaker status
app.get("/api/circuit-breaker", (req, res) => {
    return res.json({
        state: circuitBreaker.state,
        failureCount: circuitBreaker.failureCount,
        failureThreshold: FAILURE_THRESHOLD,
        openDurationMs: OPEN_DURATION_MS,
        probeInProgress: circuitBreaker.probeInProgress
    });
});

// Send tracking webhook
app.post("/api/tracking-events", async (req, res) => {
    const {
        shipmentId,
        trackingNumber,
        carrierCode,
        eventType,
        eventId,
        correlationId
    } = req.body;

    const allowedEvents = [
        "PICKED_UP",
        "IN_TRANSIT",
        "DELIVERED"
    ];

    if (
        typeof shipmentId !== "string" ||
        !shipmentId.trim() ||
        typeof trackingNumber !== "string" ||
        !trackingNumber.trim() ||
        typeof carrierCode !== "string" ||
        !carrierCode.trim() ||
        !allowedEvents.includes(eventType)
    ) {
        return res.status(400).json({
            success: false,
            message: "Valid shipmentId, trackingNumber, carrierCode and eventType are required"
        });
    }

    const generatedEventId = eventId || `EVT-${randomUUID()}`;

    const trackingEvent = {
        eventId: generatedEventId,
        shipmentId,
        trackingNumber,
        carrierCode,
        eventType,
        correlationId: correlationId || req.correlationId,
        timestamp: new Date().toISOString()
    };

    console.log("Carrier tracking event received", JSON.stringify({
        correlationId: trackingEvent.correlationId,
        eventId: trackingEvent.eventId,
        eventType: trackingEvent.eventType
    }));

    const record = {
        event: trackingEvent,
        attempts: [],
        status: "PENDING"
    };

    deliveryRecords.set(generatedEventId, record);

    // Check circuit breaker before sending
    const permission = getCircuitPermission();

    if (!permission.allowed) {
        record.status = "REJECTED";
        record.error = permission.message;

        return res.status(503).json({
            success: false,
            message: permission.message,
            eventId: generatedEventId,
            circuitState: circuitBreaker.state
        });
    }

    const isProbe = permission.isProbe;

    const webhookUrl =
        process.env.SHIPHUB_WEBHOOK_URL ||
        "http://backend:3000/webhooks/carrier";

    const webhookSecret = process.env.CARRIER_WEBHOOK_SECRET;

    if (!webhookSecret) {
        record.status = "FAILED";
        record.error = "Webhook secret is not configured";

        if (isProbe) {
            openCircuit();
        }

        return res.status(503).json({
            success: false,
            message: record.error,
            eventId: generatedEventId
        });
    }

    // HALF_OPEN gets only one test attempt.
    const maxAttempts = isProbe ? 1 : 5;

    let temporaryFailure = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const attemptRecord = {
            attempt,
            attemptedAt: new Date().toISOString(),
            statusCode: null,
            success: false,
            error: null
        };

        try {
            const response = await fetch(webhookUrl, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-webhook-secret": webhookSecret,
                    ...(trackingEvent.correlationId
                        ? { "x-correlation-id": trackingEvent.correlationId }
                        : {})
                },
                body: JSON.stringify(trackingEvent),
                signal: AbortSignal.timeout(5000)
            });

            attemptRecord.statusCode = response.status;

            const responseBody = await response.json().catch(() => ({}));

            if (response.ok) {
                attemptRecord.success = true;
                record.attempts.push(attemptRecord);
                record.status = "DELIVERED";
                record.response = responseBody;

                closeCircuit();

                console.log(
                    `Webhook ${generatedEventId} delivered on attempt ${attempt}`
                );

                return res.status(200).json({
                    success: true,
                    message: "Tracking event delivered",
                    event: trackingEvent,
                    attempts: record.attempts,
                    circuitState: circuitBreaker.state
                });
            }

            attemptRecord.error =
                responseBody.message || `HTTP ${response.status}`;

            record.attempts.push(attemptRecord);

            // Permanent 4xx errors should not be retried.
            if (
                response.status < 500 &&
                response.status !== 429
            ) {
                record.status = "FAILED";
                record.error = attemptRecord.error;

                if (isProbe) {
                    closeCircuit();
                }

                return res.status(502).json({
                    success: false,
                    message: "Webhook rejected by backend",
                    eventId: generatedEventId,
                    attempts: record.attempts,
                    error: record.error
                });
            }

            temporaryFailure = true;

        } catch (error) {
            attemptRecord.error = error.message;
            record.attempts.push(attemptRecord);
            temporaryFailure = true;
        }

        if (attempt < maxAttempts) {
            const delay = retryDelays[attempt - 1];

            console.log(
                `Webhook ${generatedEventId} failed. Retrying in ${delay}ms`
            );

            await sleep(delay);
        }
    }

    record.status = "FAILED";
    record.error =
        record.attempts.at(-1)?.error || "Maximum retry attempts reached";

    if (temporaryFailure) {
        if (isProbe) {
            openCircuit();
        } else {
            recordDeliveryFailure();
        }
    }

    console.error(
        `Webhook ${generatedEventId} delivery failed after ${record.attempts.length} attempts`
    );

    return res.status(502).json({
        success: false,
        message: "Webhook delivery failed after retries",
        eventId: generatedEventId,
        attempts: record.attempts,
        error: record.error,
        circuitState: circuitBreaker.state
    });
});

// Inspect webhook delivery attempts
app.get("/api/tracking-events/:eventId/delivery", (req, res) => {
    const record = deliveryRecords.get(req.params.eventId);

    if (!record) {
        return res.status(404).json({
            success: false,
            message: "Delivery record not found"
        });
    }

    return res.json({
        success: true,
        delivery: record
    });
});

// Start mock carrier
app.listen(PORT, () => {
    console.log(`Mock carrier running on port ${PORT}`);
});
