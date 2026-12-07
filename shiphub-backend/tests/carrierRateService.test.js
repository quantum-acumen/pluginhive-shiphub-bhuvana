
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

    const mockSuccessfulCarrierResponse = () => {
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
    };

    test.each([
        {
            description: "light package from Bengaluru to Kochi",
            shipment: {
                pickup: {
                    city: "Bengaluru",
                    pincode: "560001"
                },
                delivery: {
                    city: "Kochi",
                    pincode: "682001"
                },
                packageDetails: {
                    weightKg: 0.5,
                    lengthCm: 10,
                    widthCm: 10,
                    heightCm: 5
                },
                allowedCarrierCodes: ["MOCK_EXPRESS"]
            }
        },
        {
            description: "heavy package from Chennai to Mumbai",
            shipment: {
                pickup: {
                    city: "Chennai",
                    pincode: "600001"
                },
                delivery: {
                    city: "Mumbai",
                    pincode: "400001"
                },
                packageDetails: {
                    weightKg: 15,
                    lengthCm: 50,
                    widthCm: 40,
                    heightCm: 30
                },
                allowedCarrierCodes: ["MOCK_EXPRESS"]
            }
        },
        {
            description: "medium package from Hyderabad to Delhi",
            shipment: {
                pickup: {
                    city: "Hyderabad",
                    pincode: "500001"
                },
                delivery: {
                    city: "Delhi",
                    pincode: "110001"
                },
                packageDetails: {
                    weightKg: 5,
                    lengthCm: 30,
                    widthCm: 25,
                    heightCm: 20
                },
                allowedCarrierCodes: ["MOCK_EXPRESS"]
            }
        },
        {
            description: "large package from Pune to Kolkata",
            shipment: {
                pickup: {
                    city: "Pune",
                    pincode: "411001"
                },
                delivery: {
                    city: "Kolkata",
                    pincode: "700001"
                },
                packageDetails: {
                    weightKg: 25,
                    lengthCm: 80,
                    widthCm: 60,
                    heightCm: 50
                },
                allowedCarrierCodes: ["MOCK_EXPRESS"]
            }
        }
    ])(
        "Should return shipping rates for $description",
        async ({ shipment }) => {
            mockSuccessfulCarrierResponse();

            const rates = await getShippingRates(shipment);

            expect(rates).toHaveLength(1);
            expect(rates[0].carrierCode).toBe("MOCK_EXPRESS");

            // Verify that the shipment details reach the carrier API.
            const fetchCall = global.fetch.mock.calls[0];

            expect(fetchCall[0]).toContain("/api/rates");

            const requestBody = JSON.parse(fetchCall[1].body);

            expect(requestBody).toEqual(shipment);
        }
    );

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
    test("Should return multiple carrier rates for comparison", async () => {
        const carrierRates = [
            {
                carrierCode: "SHIPHUB_ECONOMY",
                carrierName: "ShipHub Economy",
                serviceType: "Economy",
                price: 100,
                currency: "INR",
                estimatedDeliveryDays: 5
            },
            {
                carrierCode: "MOCK_EXPRESS",
                carrierName: "Mock Express",
                serviceType: "Express",
                price: 250,
                currency: "INR",
                estimatedDeliveryDays: 2
            },
            {
                carrierCode: "SWIFT_POST",
                carrierName: "Swift Post",
                serviceType: "Standard",
                price: 180,
                currency: "INR",
                estimatedDeliveryDays: 3
            }
        ];

        jest.spyOn(global, "fetch").mockResolvedValue({
            ok: true,
            json: async () => ({
                success: true,
                rates: carrierRates
            })
        });

        const rates = await getShippingRates({
            pickup: { city: "Bengaluru", pincode: "560001" },
            delivery: { city: "Kochi", pincode: "682001" },
            packageDetails: {
                weightKg: 5,
                lengthCm: 30,
                widthCm: 25,
                heightCm: 20
            }
        });

        expect(rates).toHaveLength(3);
        expect(rates.map(rate => rate.carrierCode)).toEqual([
            "SHIPHUB_ECONOMY",
            "MOCK_EXPRESS",
            "SWIFT_POST"
        ]);

        expect(rates.map(rate => rate.price)).toEqual([100, 250, 180]);
    });