
const CARRIER_API_URL =
    process.env.CARRIER_API_URL || "http://localhost:4000";

const TIMEOUT_MS = Number(
    process.env.CARRIER_API_TIMEOUT_MS || 2500
);

// Common function to communicate with the mock carrier API

const callCarrierAPI = async (endpoint, payload) => {
    let response;

    try {
        response = await fetch(
            `${CARRIER_API_URL}${endpoint}`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(TIMEOUT_MS)
            }
        );
    } catch (error) {
        const carrierError = new Error(
            error.name === "TimeoutError" ||
            error.name === "AbortError"
                ? "Carrier API request timed out"
                : "Carrier service is unavailable"
        );

        carrierError.code =
            error.name === "TimeoutError" ||
            error.name === "AbortError"
                ? "CARRIER_TIMEOUT"
                : "CARRIER_UNAVAILABLE";

        throw carrierError;
    }

    let result;

    try {
        result = await response.json();
    } catch {
        const error = new Error(
            "Carrier API returned an invalid response"
        );

        error.code = "CARRIER_INVALID_RESPONSE";
        throw error;
    }

    if (!response.ok) {
        const error = new Error(
            result.message || "Carrier request failed"
        );

        error.code =
            response.status === 503
                ? "CARRIER_UNAVAILABLE"
                : "CARRIER_REQUEST_FAILED";

        throw error;
    }

    if (result.success !== true) {
        const error = new Error(
            result.message || "Carrier operation failed"
        );

        error.code = "CARRIER_REQUEST_FAILED";
        throw error;
    }

    return result;
};


// Generate a shipping label

export const generateCarrierLabel = async (shipment) => {
    const result = await callCarrierAPI(
        "/api/labels",
        {
            shipmentId: shipment.shipmentId,
            orderId: shipment.orderId,
            carrierCode: shipment.carrierCode,
            carrierName: shipment.carrierName,
            serviceType: shipment.serviceType
        }
    );

    if (
        !result.label ||
        !result.label.trackingNumber ||
        !result.label.labelReference ||
        !result.label.labelUrl
    ) {
        const error = new Error(
            "Carrier returned incomplete shipping label information"
        );

        error.code = "CARRIER_INVALID_RESPONSE";
        throw error;
    }

    return result.label;
};


// Create a shipment manifest

export const createCarrierManifest = async (manifest) => {
    const result = await callCarrierAPI(
        "/api/manifests",
        {
            carrierCode: manifest.carrierCode,
            shipmentIds: manifest.shipmentIds,
            trackingNumbers: manifest.trackingNumbers
        }
    );

    if (
        !result.manifest ||
        !result.manifest.manifestReference
    ) {
        const error = new Error(
            "Carrier returned invalid manifest information"
        );

        error.code = "CARRIER_INVALID_RESPONSE";
        throw error;
    }

    return result.manifest;
};
