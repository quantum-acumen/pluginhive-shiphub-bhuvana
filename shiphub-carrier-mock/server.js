
import express from "express";
import { randomUUID } from "node:crypto";

const app = express();
const PORT = process.env.PORT || 4000;

app.use(express.json());

const generatedLabels = new Map();
const generatedManifests = new Map();

app.get("/health", (req, res) => {
    res.json({
        success: true,
        service: "ShipHub Mock Carrier",
        status: "healthy"
    });
});

const validateAddress = (address) => {
    return (
        address &&
        typeof address.city === "string" &&
        address.city.trim().length > 0 &&
        /^\d{6}$/.test(String(address.postalCode))
    );
};

const validatePackage = (details) => {
    return (
        details &&
        Number(details.weightKg) > 0 &&
        Number(details.lengthCm) > 0 &&
        Number(details.widthCm) > 0 &&
        Number(details.heightCm) > 0
    );
};

// Existing Day 12 rate calculation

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

// Generate a shipping label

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

        // Same shipment must always return the same label.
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

// Create a carrier manifest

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

        return res.status(201).json({
            success: true,
            manifest,
            reused: false
        });
    } catch (error) {
        console.error("Manifest error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to create manifest"
        });
    }
});

app.listen(PORT, () => {
    console.log(`Mock carrier running on port ${PORT}`);
});
