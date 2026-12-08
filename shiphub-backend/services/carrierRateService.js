
const CARRIER_API_URL =
    process.env.CARRIER_API_URL || "http://localhost:4000";

const configuredTimeout = Number(process.env.CARRIER_API_TIMEOUT_MS);

const TIMEOUT_MS =
    Number.isInteger(configuredTimeout) && configuredTimeout > 0
        ? configuredTimeout
        : 2500;

export const getShippingRates = async (shipment) => {
    let response;

    try {
        response = await fetch(`${CARRIER_API_URL}/api/rates`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(shipment),
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
    } catch (error) {
        if (error.name === "TimeoutError" || error.name === "AbortError") {
            const timeoutError = new Error(
                "Carrier API request timed out. Please try again."
            );
            timeoutError.code = "CARRIER_TIMEOUT";
            throw timeoutError;
        }

        const unavailableError = new Error(
            "Carrier service is unavailable. Please try again later."
        );
        unavailableError.code = "CARRIER_UNAVAILABLE";
        throw unavailableError;
    }

    let result;

    try {
        result = await response.json();
    } catch {
        const error = new Error("Carrier API returned an invalid response");
        error.code = "CARRIER_INVALID_RESPONSE";
        throw error;
    }

    if (!response.ok) {
        const error = new Error(
            result.message || "Carrier service request failed"
        );

        error.code = response.status === 503
            ? "CARRIER_UNAVAILABLE"
            : "CARRIER_REQUEST_FAILED";

        throw error;
    }

    if (!Array.isArray(result.rates)) {
        const error = new Error("Carrier API returned invalid rate data");
        error.code = "CARRIER_INVALID_RESPONSE";
        throw error;
    }

    return result.rates;
};
