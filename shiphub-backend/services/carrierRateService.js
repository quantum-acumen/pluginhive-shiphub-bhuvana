import { trace, SpanStatusCode } from "@opentelemetry/api";
import {getCachedRates,setCachedRates} from "./rateCache.js";
import { rateCacheHitsTotal,rateCacheMissesTotal} from "../utils/metrics.js";
import writeLog from "../utils/logger.js";
const tracer = trace.getTracer("shiphub-carrier-rates");

const CARRIER_API_URL =
    process.env.CARRIER_API_URL || "http://localhost:4000";
const configuredTimeout = Number(process.env.CARRIER_API_TIMEOUT_MS);
const TIMEOUT_MS =  
    Number.isInteger(configuredTimeout) && configuredTimeout > 0
        ? configuredTimeout
        : 2500;
const FAILURE_THRESHOLD = 3;   
const OPEN_DURATION_MS = 15000;
const MAX_RATE_ATTEMPTS = 2;
const circuitBreakers = new Map(); // each carrier we are giving breaeker seperately
const getBreaker = (carrierCode) => {
    if (!circuitBreakers.has(carrierCode)) { 
        circuitBreakers.set(carrierCode, { //if not create new breaker
            state: "CLOSED",
            failureCount: 0,
            openedAt: null,
            probeInProgress: false
        });
    }
    return circuitBreakers.get(carrierCode);
};
const openBreaker = (carrierCode, breaker) => {
    breaker.state = "OPEN"; //stop sending req
    breaker.openedAt = Date.now();
    breaker.probeInProgress = false; 
    writeLog("warn", "Carrier circuit breaker opened", {
        carrierCode,
        state: "OPEN"
    });
};
const canRequestCarrier = (carrierCode) => {
    const breaker = getBreaker(carrierCode);
    if (breaker.state === "CLOSED") {
        return true;
    }
    if (breaker.state === "OPEN") {
        if (Date.now() - breaker.openedAt < OPEN_DURATION_MS) { //< 15sec 
            return false;
        }
        breaker.state = "HALF_OPEN";
        breaker.probeInProgress = false;

        writeLog("info", "Carrier circuit breaker half-open", {
            carrierCode,
            state: "HALF_OPEN"
        });
    }
    if (breaker.probeInProgress) {   
        return false;
    }
    breaker.probeInProgress = true; // it allows one req
    return true;
};
const recordSuccess = (carrierCode) => {
    const breaker = getBreaker(carrierCode);
    const previousState = breaker.state;  //gets prev state

    breaker.state = "CLOSED"; // mark as open
    breaker.failureCount = 0;
    breaker.openedAt = null;
    breaker.probeInProgress = false;

    if (previousState !== "CLOSED") {  // half open
        writeLog("info", "Carrier circuit breaker closed", {
            carrierCode,
            previousState,
            state: "CLOSED"
        });
    }
};

const recordFailure = (carrierCode) => {
    const breaker = getBreaker(carrierCode);

    breaker.failureCount += 1;
    breaker.probeInProgress = false;

    if (
        breaker.state === "HALF_OPEN" ||
        breaker.failureCount >= FAILURE_THRESHOLD
    ) {
        openBreaker(carrierCode, breaker);
    }
};

const requestCarrierRates = async (shipment, carrierCode) => {
    let lastError;

    for (let attempt = 1; attempt <= MAX_RATE_ATTEMPTS; attempt += 1) {
        try {
            const response = await fetch(`${CARRIER_API_URL}/api/rates`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    ...shipment,
                    allowedCarrierCodes: [carrierCode]
                }),
                signal: AbortSignal.timeout(TIMEOUT_MS)
            });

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
                    result.message || "Carrier service request failed"
                );
                error.code =
                    response.status >= 500
                        ? "CARRIER_UNAVAILABLE"
                        : "CARRIER_REQUEST_FAILED";
                throw error;
            }

            if (!Array.isArray(result.rates)) {
                const error = new Error(
                    "Carrier API returned invalid rate data"
                );
                error.code = "CARRIER_INVALID_RESPONSE";
                throw error;
            }

            return result.rates;
        } catch (error) {
            lastError = error;

            if (
                error.name === "TimeoutError" ||
                error.name === "AbortError"
            ) {
                lastError = new Error(
                    "Carrier API request timed out. Please try again."
                );
                lastError.code = "CARRIER_TIMEOUT";
            } else if (!error.code) {
                lastError = new Error(
                    "Carrier service is unavailable. Please try again later."
                );
                lastError.code = "CARRIER_UNAVAILABLE";
            }

            const retryable = [   //retry
                "CARRIER_TIMEOUT",
                "CARRIER_UNAVAILABLE"
            ].includes(lastError.code);

            if (!retryable || attempt === MAX_RATE_ATTEMPTS) {
                throw lastError;
            }

            await new Promise(resolve =>
                setTimeout(resolve, 200 * attempt)
            );
        }
    }

    throw lastError;
};

export const getShippingRates = async (shipment) => {
    const carrierCodes = [  //removes duplicates
        ...new Set(shipment.allowedCarrierCodes || [])
    ];

    if (carrierCodes.length === 0) { 
        throw Object.assign(
            new Error("No shipping carriers are available for this seller."),
            { code: "CARRIER_ALL_UNAVAILABLE" }
        );
    }

    return tracer.startActiveSpan("shiphub.rate_shopping", async span => { //starts tracer
        try {
            //rates check by using redis
            let cachedResult = null;
            if (
                process.env.NODE_ENV !== "test" ||
                process.env.RATE_CACHE_TESTS === "true"
            ) {
                try {
                    const cachedResult = await getCachedRates(shipment);

                    if (cachedResult) {
                        rateCacheHitsTotal.inc();
                        span.setAttribute("cache.result", "hit");
                        span.addEvent("rate_cache_hit");

                        await tracer.startActiveSpan(
                            "shiphub.rate_cache.hit",
                            cacheSpan => {
                                cacheSpan.setAttribute("cache.result", "hit");
                                cacheSpan.end();
                            }
                        );

                        return cachedResult;
                    }

                    rateCacheMissesTotal.inc();
                    span.setAttribute("cache.result", "miss");
                    span.addEvent("rate_cache_miss");

                    await tracer.startActiveSpan(
                        "shiphub.rate_cache.miss",
                        cacheSpan => {
                            cacheSpan.setAttribute("cache.result", "miss");
                            cacheSpan.end();
                        }
                    );
                } catch (error) {
                    rateCacheMissesTotal.inc();
                    span.setAttribute("cache.result", "unavailable");
                    span.addEvent("rate_cache_unavailable");

                    await tracer.startActiveSpan(
                        "shiphub.rate_cache.unavailable",
                        cacheSpan => {
                            cacheSpan.setAttribute("cache.result", "unavailable");
                            cacheSpan.recordException(error);
                            cacheSpan.end();
                        }
                    );

                    writeLog("warn", "Rate cache read failed; calling carriers", {
                        error: error.message
                    });
                }
            } else {
                span.setAttribute("cache.result", "bypassed");
                span.addEvent("rate_cache_bypassed_in_tests");
            }
            // req rates concurently
            const results = await Promise.all(
                carrierCodes.map(async carrierCode => {
                    if (!canRequestCarrier(carrierCode)) {  //circuitbreaker checks
                        return {
                            rates: [],
                            unavailable: {
                                carrierCode,
                                message: "Temporarily unavailable. Please try again shortly."
                            }
                        };
                    }
                    try {
                        const rates = await requestCarrierRates(
                            shipment,
                            carrierCode
                        );
                        recordSuccess(carrierCode);
                        return { rates, unavailable: null };
                    } catch (error) {
                        if (error.code === "CARRIER_REQUEST_FAILED") {
                            recordSuccess(carrierCode);
                        } else {
                            recordFailure(carrierCode);
                        }

                        writeLog("error", "Carrier rate request failed", {
                            carrierCode,
                            error: error.message
                        });

                        return {
                            rates: [],
                            unavailable: {
                                carrierCode,
                                message: error.message
                            }
                        };
                    }
                })
            );
            const rates = results.flatMap(result => result.rates);
            const unavailableCarriers = results
                .map(result => result.unavailable)
                .filter(Boolean);

            writeLog("info", "Carrier rates returned", {
                rateCount: rates.length,
                unavailableCarrierCount: unavailableCarriers.length
            });

            if (rates.length === 0 && unavailableCarriers.length > 0) {
                throw Object.assign(
                    new Error(
                        "All shipping carriers are currently unavailable. Please try again later."
                    ),
                    {
                        code: "CARRIER_ALL_UNAVAILABLE",
                        unavailableCarriers
                    }
                );
            }

            const result = { rates, unavailableCarriers };

            // Never cache partial results.
            if (
                unavailableCarriers.length === 0 &&
                (
                    process.env.NODE_ENV !== "test" ||
                    process.env.RATE_CACHE_TESTS === "true"
                )
            ) {
                try {
                    await setCachedRates(shipment, result);
                    span.addEvent("rate_cache_write");
                } catch (error) {
                    writeLog("warn", "Rate cache write failed", {
                        error: error.message
                    });
                }
            } else {
                span.addEvent("rate_cache_partial_result_not_stored");
            }

            return result;
        } catch (error) {
            span.recordException(error);
            span.setStatus({
                code: SpanStatusCode.ERROR,
                message: error.message
            });
            throw error;
        } finally {
            span.end();
        }
    });
};

// Exported only to support isolated automated tests.
export const resetCarrierCircuitBreakers = () => {
    circuitBreakers.clear();
};

export const getCarrierCircuitBreakerState = (carrierCode) => ({
    ...getBreaker(carrierCode) 
});