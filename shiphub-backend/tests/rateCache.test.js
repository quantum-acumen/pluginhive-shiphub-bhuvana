import {
    jest,
    describe,
    test,
    expect,
    beforeAll,
    afterAll,
    afterEach
} from "@jest/globals";

import { createClient } from "redis";

import {
    getShippingRates,
    resetCarrierCircuitBreakers
} from "../services/carrierRateService.js";

const redis = createClient({
    url: process.env.REDIS_URL || "redis://localhost:6379"
});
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
        await redis.connect();
        await invalidateRateCache();
    });

    afterEach(() => {
        jest.restoreAllMocks();
        resetCarrierCircuitBreakers();
    });

    afterAll(async () => {
        try {
            if (redis.isOpen) {
                await redis.quit();
            }
        } finally {
            await closeRateCacheConnection();
            delete process.env.RATE_CACHE_TESTS;
        }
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
        await redis.quit();

        const fetchMock = jest
            .spyOn(global, "fetch")
            .mockResolvedValue(carrierResponse);

        const result = await getShippingRates({
            ...shipment,
            delivery: { city: "Chennai", pincode: "600001" }
        });

        expect(result.rates).toHaveLength(1);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});