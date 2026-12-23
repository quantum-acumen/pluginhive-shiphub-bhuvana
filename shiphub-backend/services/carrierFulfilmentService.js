const CARRIER_API_URL =
    process.env.CARRIER_API_URL || "http://localhost:4000";
const TIMEOUT_MS = Number(
    process.env.CARRIER_API_TIMEOUT_MS || 2500
);
const callCarrierAPI = async (endpoint, payload, correlationId) => {
    let response;
    try {
        console.log("Carrier API request diagnostic", JSON.stringify({
            endpoint,
            correlationId,
            hasCorrelationId: Boolean(correlationId),
            carrierApiUrl: CARRIER_API_URL
        }));
        response = await fetch(
            `${CARRIER_API_URL}${endpoint}`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(correlationId
                        ? { "x-correlation-id": correlationId }
                        : {})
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

export const generateCarrierLabel = async (shipment) => { //comm
    const result = await callCarrierAPI(
        "/api/labels",
        {
            shipmentId: shipment.shipmentId,
            orderId: shipment.orderId,
            carrierCode: shipment.carrierCode,
            carrierName: shipment.carrierName,
            serviceType: shipment.serviceType,
            correlationId: shipment.correlationId
        },
        shipment.correlationId
    );
    const label = result.label;
    if (
        !label ||
        !label.trackingNumber ||
        !label.labelReference ||
        !label.labelUrl ||
        typeof label.labelPdfBase64 !== "string" ||
        !label.labelPdfBase64.startsWith("JVBER")
    ) {
        const error = new Error(
            "Carrier returned incomplete shipping label or PDF information"
        );

        error.code = "CARRIER_INVALID_RESPONSE";
        throw error;
    }
    return label;
};
export const createCarrierManifest = async (manifest) => {
    const result = await callCarrierAPI(
        "/api/manifests",
        {
            carrierCode: manifest.carrierCode,
            shipmentIds: manifest.shipmentIds,
            trackingNumbers: manifest.trackingNumbers
        }
    );
    const carrierManifest = result.manifest;
    if (
        !carrierManifest ||
        !carrierManifest.manifestReference ||
        typeof carrierManifest.manifestPdfBase64 !== "string" ||
        !carrierManifest.manifestPdfBase64.startsWith("JVBER")
    ) {
        const error = new Error(
            "Carrier returned incomplete manifest or PDF information"
        );

        error.code = "CARRIER_INVALID_RESPONSE";
        throw error;
    }
    return carrierManifest;
};
