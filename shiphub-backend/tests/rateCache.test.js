import {
    jest,
    describe,
    test,
    expect,
    beforeAll,
    afterAll,
    afterEach
} from "@jest/globals";

const store = new Map();
let redisAvailable = true;

const mockClient = {
    isOpen: false,
    isReady: false,

    on: jest.fn(),

    connect: jest.fn(async function () {
        if (!redisAvailable) {
            throw new Error("Redis unavailable");
        }

        this.isOpen = true;
        this.isReady = true;
    }),

    get: jest.fn(async key => store.get(key) ?? null),

    set: jest.fn(async (key, value) => {
        store.set(key, value);
        return "OK";
    }),

    scanIterator: jest.fn(async function* ({ MATCH }) {
        const prefix = MATCH.replace("*", "");
        const keys = [...store.keys()].filter(key =>
            key.startsWith(prefix)
        );

        if (keys.length) yield keys;
    }),

    del: jest.fn(async keys => {
        for (const key of keys) {
            store.delete(key);
        }
        return keys.length;
    }),

    quit: jest.fn(async function () {
        this.isOpen = false;
        this.isReady = false;
    }),

    destroy: jest.fn(function () {
        this.isOpen = false;
        this.isReady = false;
    })
};
const originalRedisUrl = process.env.REDIS_URL;
process.env.REDIS_URL = "redis://mock-redis:6379";
jest.unstable_mockModule("redis", () => ({
    createClient: jest.fn(() => mockClient)
}));

const {
    getShippingRates,
    resetCarrierCircuitBreakers
} = await import("../services/carrierRateService.js");

const {
    invalidateRateCache,
    closeRateCacheConnection
} = await import("../services/rateCache.js");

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

    afterEach(async () => {
        jest.restoreAllMocks();
        resetCarrierCircuitBreakers();
        redisAvailable = true;
        await closeRateCacheConnection();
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
        redisAvailable = false;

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

    afterAll(async () => {
        await closeRateCacheConnection();
        if (originalRedisUrl === undefined) {
            delete process.env.REDIS_URL;
        } else {
            process.env.REDIS_URL = originalRedisUrl;
        }
        delete process.env.RATE_CACHE_TESTS;
    });
});