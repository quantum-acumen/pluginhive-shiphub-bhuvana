
import express from "express";
import { randomUUID } from "node:crypto";

const app = express();
const PORT = process.env.PORT || 4000;

app.use(express.json());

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
        },
        {
            carrierCode: "SHIPHUB_ECONOMY",
            carrierName: "ShipHub Economy",
            serviceType: "Economy",
            basePrice: 30,
            perKg: 16,
            deliveryDays: sameCity ? 3 : 6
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
        .sort((a, b) => a.price - b.price);
};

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

        const delay = Number(process.env.MOCK_CARRIER_DELAY_MS || 0);

        if (delay > 0) {
            await new Promise(resolve => setTimeout(resolve, delay));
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

// ========================================
// DAY 14: AUTOMATIC TRACKING EVENTS
// ========================================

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
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            shipmentId: label.shipmentId,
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
            serviceType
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
            return res.json({
                success: true,
                label: generatedLabels.get(shipmentId),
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
            trackingNumber: `TRK-${randomUUID().slice(0, 12).toUpperCase()}`,
            labelReference: `LBL-${randomUUID().slice(0, 12).toUpperCase()}`,
            labelUrl: `https://mock-carrier.local/labels/${shipmentId}`,
            createdAt: new Date().toISOString()
        };

        generatedLabels.set(shipmentId, label);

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

        const existingKey = [...shipmentIds].sort().join(":");

        if (generatedManifests.has(existingKey)) {
            return res.json({
                success: true,
                manifest: generatedManifests.get(existingKey),
                reused: true
            });
        }

        if (process.env.MOCK_CARRIER_FAIL === "true") {
            return res.status(503).json({
                success: false,
                message: "Carrier manifest service is unavailable"
            });
        }

        const manifest = {
            manifestReference:
                `MAN-${randomUUID().slice(0, 12).toUpperCase()}`,
            carrierCode,
            shipmentIds,
            trackingNumbers,
            shipmentCount: shipmentIds.length,
            createdAt: new Date().toISOString()
        };

        generatedManifests.set(existingKey, manifest);
        // Start automatic tracking events after manifest creation
        shipmentIds.forEach((shipmentId) => {
            const label = generatedLabels.get(shipmentId);

            if (label) {
                scheduleAutomaticTrackingEvents(label);
            }
        });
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

// ========================================
// DAY 14: WEBHOOK RETRY + CIRCUIT BREAKER
// ========================================

const deliveryRecords = new Map();

const retryDelays = (
    process.env.MOCK_WEBHOOK_RETRY_DELAYS_MS || "1000,2000,4000,8000"
).split(",").map(Number);

const sleep = (ms) =>
    new Promise(resolve => setTimeout(resolve, ms));

// Circuit breaker configuration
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
        eventId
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
        timestamp: new Date().toISOString()
    };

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
                    "x-webhook-secret": webhookSecret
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
