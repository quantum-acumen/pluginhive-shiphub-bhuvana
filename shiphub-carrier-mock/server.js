
import express from "express";

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 4000;

app.get("/health", (req, res) => {
    res.status(200).json({
        success: true,
        service: "ShipHub Mock Carrier API"
    });
});

const isValidLocation = (location) => {
    return (
        location &&
        typeof location.city === "string" &&
        location.city.trim().length > 0 &&
        typeof location.pincode === "string" &&
        /^\d{6}$/.test(location.pincode)
    );
};

const isValidPackage = (pkg) => {
    if (!pkg) return false;

    return ["weightKg", "lengthCm", "widthCm", "heightCm"].every(
        (field) =>
            typeof pkg[field] === "number" &&
            Number.isFinite(pkg[field]) &&
            pkg[field] > 0
    );
};

const calculateRates = (shipment, allowedCarrierCodes) => {
    const { pickup, delivery, package: pkg } = shipment;

    const volumetricWeight =
        (pkg.lengthCm * pkg.widthCm * pkg.heightCm) / 5000;

    const chargeableWeight = Math.max(
        pkg.weightKg,
        volumetricWeight
    );

    const sameCity =
        pickup.city.trim().toLowerCase() ===
        delivery.city.trim().toLowerCase();

    const routeMultiplier = sameCity ? 1 : 1.35;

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
        .filter((carrier) =>
            allowedCarrierCodes.includes(carrier.carrierCode)
        )
        .map((carrier) => ({
            carrierCode: carrier.carrierCode,
            carrierName: carrier.carrierName,
            serviceType: carrier.serviceType,
            price: Number(
                (
                    (carrier.basePrice +
                        chargeableWeight * carrier.perKg) *
                    routeMultiplier
                ).toFixed(2)
            ),
            currency: "INR",
            estimatedDeliveryDays: carrier.deliveryDays
        }))
        .sort((a, b) => a.price - b.price);
};

app.post("/api/rates", async (req, res) => {
    try {
        const { pickup, delivery, package: pkg, allowedCarrierCodes } =
            req.body;

        if (!isValidLocation(pickup)) {
            return res.status(400).json({
                success: false,
                message: "Pickup city and a valid 6-digit pincode are required"
            });
        }

        if (!isValidLocation(delivery)) {
            return res.status(400).json({
                success: false,
                message: "Delivery city and a valid 6-digit pincode are required"
            });
        }

        if (!isValidPackage(pkg)) {
            return res.status(400).json({
                success: false,
                message: "Weight and all package dimensions must be positive numbers"
            });
        }

        if (
            !Array.isArray(allowedCarrierCodes) ||
            allowedCarrierCodes.length === 0
        ) {
            return res.status(200).json({
                success: true,
                rates: [],
                message: "No carriers are available for this seller"
            });
        }

        // Simulate an unavailable external carrier service.
        if (process.env.MOCK_CARRIER_FAIL === "true") {
            return res.status(503).json({
                success: false,
                message: "Mock carrier service is temporarily unavailable"
            });
        }

        // Simulate a slow external API for timeout testing.
        const delay = Number(process.env.MOCK_CARRIER_DELAY_MS || 0);

        if (delay > 0) {
            await new Promise((resolve) => setTimeout(resolve, delay));
        }

        const rates = calculateRates(
            { pickup, delivery, package: pkg },
            allowedCarrierCodes
        );

        return res.status(200).json({
            success: true,
            rates
        });
    } catch (error) {
        console.error("Mock carrier API error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to calculate carrier rates"
        });
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Mock carrier API running on port ${PORT}`);
});
