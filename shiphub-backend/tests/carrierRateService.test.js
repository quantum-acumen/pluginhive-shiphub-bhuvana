
import {
    jest,
    describe,
    test,
    expect,
    afterEach
} from "@jest/globals";

import { getShippingRates } from "../services/carrierRateService.js";

describe("Carrier rate integration tests", () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test("Should return rates when carrier API succeeds", async () => {
        jest.spyOn(global, "fetch").mockResolvedValue({
            ok: true,
            json: async () => ({
                success: true,
                rates: [
                    {
                        carrierCode: "MOCK_EXPRESS",
                        carrierName: "Mock Express",
                        serviceType: "Express",
                        price: 150,
                        currency: "INR",
                        estimatedDeliveryDays: 2
                    }
                ]
            })
        });

        const rates = await getShippingRates({
            pickup: { city: "Bengaluru", pincode: "560001" },
            delivery: { city: "Kochi", pincode: "682001" },
            package: {
                weightKg: 2,
                lengthCm: 20,
                widthCm: 15,
                heightCm: 10
            },
            allowedCarrierCodes: ["MOCK_EXPRESS"]
        });

        expect(rates).toHaveLength(1);
        expect(rates[0].carrierCode).toBe("MOCK_EXPRESS");
    });

    test("Should handle carrier API timeout", async () => {
        jest.spyOn(global, "fetch").mockRejectedValue(
            Object.assign(new Error("Request timed out"), {
                name: "TimeoutError"
            })
        );

        await expect(
            getShippingRates({})
        ).rejects.toMatchObject({
            code: "CARRIER_TIMEOUT"
        });
    });

    test("Should handle carrier service unavailable", async () => {
        jest.spyOn(global, "fetch").mockRejectedValue(
            new Error("Connection refused")
        );

        await expect(
            getShippingRates({})
        ).rejects.toMatchObject({
            code: "CARRIER_UNAVAILABLE"
        });
    });

    test("Should reject invalid response from carrier API", async () => {
        jest.spyOn(global, "fetch").mockResolvedValue({
            ok: true,
            json: async () => ({ success: true })
        });

        await expect(
            getShippingRates({})
        ).rejects.toMatchObject({
            code: "CARRIER_INVALID_RESPONSE"
        });
    });
});
