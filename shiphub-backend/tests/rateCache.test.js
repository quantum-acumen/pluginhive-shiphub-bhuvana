
import {
    jest,
    describe,
    test,
    expect,
    beforeAll,
    afterAll,
    afterEach
} from "@jest/globals";

import {
    getShippingRates,
    resetCarrierCircuitBreakers
} from "../services/carrierRateService.js";

import {
    invalidateRateCache,
    closeRateCacheConnection
} from "../services/rateCache.js";

const shipment = {
    pickup: { city: "Bengaluru", pincode: "560001" },
    delivery: { city: "Kochi", pincode: "682001" },
    packageDetails: {
        weightKg: 0.5,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 5
    },
    allowedCarrierCodes: ["MOCK_EXPRESS"]
};

const carrierResponse = {
    ok: true,
    json: async () => ({
        success: true,
        rates: [{
            carrierCode: "MOCK_EXPRESS",
            carrierName: "Mock Express",
            serviceType: "Express",
            price: 150,
            currency: "INR",
            estimatedDeliveryDays: 2
        }]
    })
};

describe("Redis rate cache tests", () => {
    beforeAll(async () => {
        process.env.RATE_CACHE_TESTS = "true";
        await invalidateRateCache();
    });

    afterEach(() => {
        jest.restoreAllMocks();
        resetCarrierCircuitBreakers();
    });

    afterAll(async () => {
        await closeRateCacheConnection();
        delete process.env.RATE_CACHE_TESTS;
    });

    test("repeated request uses cached rates", async () => {
        const fetchMock = jest
            .spyOn(global, "fetch")
            .mockResolvedValue(carrierResponse);

        const first = await getShippingRates(shipment);
        const second = await getShippingRates(shipment);

        expect(first).toEqual(second);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    test("invalidation removes cached rates", async () => {
        await invalidateRateCache();

        const fetchMock = jest
            .spyOn(global, "fetch")
            .mockResolvedValue(carrierResponse);

        await getShippingRates(shipment);
        await invalidateRateCache();
        await getShippingRates(shipment);

        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    test("Redis unavailable falls back to carrier API", async () => {
        const originalRedisUrl = process.env.REDIS_URL;

        try {
            process.env.REDIS_URL = "redis://127.0.0.1:6399";

            // Close the application's existing Redis connection.
            await closeRateCacheConnection();

            const fetchMock = jest
                .spyOn(global, "fetch")
                .mockResolvedValue(carrierResponse);

            const result = await getShippingRates({
                ...shipment,
                delivery: { city: "Chennai", pincode: "600001" }
            });

            expect(result.rates).toHaveLength(1);
            expect(fetchMock).toHaveBeenCalledTimes(1);
        } finally {
            if (originalRedisUrl === undefined) {
                delete process.env.REDIS_URL;
            } else {
                process.env.REDIS_URL = originalRedisUrl;
            }

            await closeRateCacheConnection();
        }
    });
});
