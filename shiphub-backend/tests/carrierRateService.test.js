
import {
    jest,
    describe,
    test,
    expect,
    afterEach
} from "@jest/globals";

import {
    getShippingRates,
    resetCarrierCircuitBreakers,
    getCarrierCircuitBreakerState
} from "../services/carrierRateService.js";

describe("Carrier rate integration tests", () => {
    afterEach(() => {
        jest.restoreAllMocks();
        resetCarrierCircuitBreakers();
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

    const shipment = {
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
    };

    test.each([
        "light package from Bengaluru to Kochi",
        "heavy package from Chennai to Mumbai",
        "medium package from Hyderabad to Delhi",
        "large package from Pune to Kolkata"
    ])(
        "Should return shipping rates for %s",
        async () => {
            mockSuccessfulCarrierResponse();

            const result = await getShippingRates(shipment);

            expect(result.rates).toHaveLength(1);
            expect(result.rates[0].carrierCode).toBe("MOCK_EXPRESS");
            expect(result.unavailableCarriers).toHaveLength(0);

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
            getShippingRates(shipment)
        ).rejects.toMatchObject({
            code: "CARRIER_ALL_UNAVAILABLE",
            unavailableCarriers: [
                expect.objectContaining({
                    carrierCode: "MOCK_EXPRESS",
                    message: "Carrier API request timed out. Please try again."
                })
            ]
        });

        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test("Should handle carrier service unavailable", async () => {
        jest.spyOn(global, "fetch").mockRejectedValue(
            new Error("Connection refused")
        );

        await expect(
            getShippingRates(shipment)
        ).rejects.toMatchObject({
            code: "CARRIER_ALL_UNAVAILABLE",
            unavailableCarriers: [
                expect.objectContaining({
                    carrierCode: "MOCK_EXPRESS"
                })
            ]
        });
    });

    test("Should reject invalid response from carrier API", async () => {
        jest.spyOn(global, "fetch").mockResolvedValue({
            ok: true,
            json: async () => ({ success: true })
        });

        await expect(
            getShippingRates(shipment)
        ).rejects.toMatchObject({
            code: "CARRIER_ALL_UNAVAILABLE",
            unavailableCarriers: [
                expect.objectContaining({
                    carrierCode: "MOCK_EXPRESS",
                    message: "Carrier API returned invalid rate data"
                })
            ]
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

        jest.spyOn(global, "fetch").mockImplementation(
            async (_url, options) => {
                const body = JSON.parse(options.body);
                const requestedCode = body.allowedCarrierCodes[0];

                return {
                    ok: true,
                    json: async () => ({
                        success: true,
                        rates: carrierRates.filter(
                            rate => rate.carrierCode === requestedCode
                        )
                    })
                };
            }
        );

        const result = await getShippingRates({
            pickup: { city: "Bengaluru", pincode: "560001" },
            delivery: { city: "Kochi", pincode: "682001" },
            packageDetails: {
                weightKg: 5,
                lengthCm: 30,
                widthCm: 25,
                heightCm: 20
            },
            allowedCarrierCodes: [
                "SHIPHUB_ECONOMY",
                "MOCK_EXPRESS",
                "SWIFT_POST"
            ]
        });

        expect(result.rates).toHaveLength(3);

        expect(result.rates.map(rate => rate.carrierCode)).toEqual([
            "SHIPHUB_ECONOMY",
            "MOCK_EXPRESS",
            "SWIFT_POST"
        ]);

        expect(result.rates.map(rate => rate.price)).toEqual([
            100,
            250,
            180
        ]);

        expect(result.unavailableCarriers).toHaveLength(0);
        expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    test("Should return available rates when one carrier fails", async () => {
        jest.spyOn(global, "fetch").mockImplementation(
            async (_url, options) => {
                const body = JSON.parse(options.body);
                const code = body.allowedCarrierCodes[0];

                if (code === "MOCK_EXPRESS") {
                    return {
                        ok: false,
                        status: 503,
                        json: async () => ({
                            message: "Carrier unavailable"
                        })
                    };
                }

                return {
                    ok: true,
                    json: async () => ({
                        success: true,
                        rates: [{
                            carrierCode: "SWIFT_POST",
                            carrierName: "Swift Post",
                            serviceType: "Standard",
                            price: 180,
                            currency: "INR",
                            estimatedDeliveryDays: 3
                        }]
                    })
                };
            }
        );

        const result = await getShippingRates({
            ...shipment,
            allowedCarrierCodes: ["MOCK_EXPRESS", "SWIFT_POST"]
        });

        expect(result.rates).toHaveLength(1);
        expect(result.rates[0].carrierCode).toBe("SWIFT_POST");

        expect(result.unavailableCarriers).toHaveLength(1);
        expect(result.unavailableCarriers[0].carrierCode)
            .toBe("MOCK_EXPRESS");
    });

    // CIRCUIT BREAKER TESTS

    test("Should open the circuit after 3 consecutive failures", async () => {
        const fetchMock = jest
            .spyOn(global, "fetch")
            .mockRejectedValue(
                Object.assign(new Error("Carrier server failed"), {
                    code: "CARRIER_INVALID_RESPONSE"
                })
            );

        for (let i = 0; i < 3; i += 1) {
            await expect(
                getShippingRates(shipment)
            ).rejects.toMatchObject({
                code: "CARRIER_ALL_UNAVAILABLE"
            });
        }

        // Each failure makes one fetch call because this error is not retryable.
        expect(fetchMock).toHaveBeenCalledTimes(3);

        expect(
            getCarrierCircuitBreakerState("MOCK_EXPRESS")
        ).toMatchObject({
            state: "OPEN",
            failureCount: 3
        });
    });

    test("Should fail fast without calling the carrier while circuit is OPEN", async () => {
        const fetchMock = jest
            .spyOn(global, "fetch")
            .mockRejectedValue(
                Object.assign(new Error("Carrier server failed"), {
                    code: "CARRIER_INVALID_RESPONSE"
                })
            );

        // Cause 3 consecutive failures.
        for (let i = 0; i < 3; i += 1) {
            await expect(
                getShippingRates(shipment)
            ).rejects.toMatchObject({
                code: "CARRIER_ALL_UNAVAILABLE"
            });
        }

        expect(fetchMock).toHaveBeenCalledTimes(3);

        expect(
            getCarrierCircuitBreakerState("MOCK_EXPRESS").state
        ).toBe("OPEN");

        // Fourth request should fail fast.
        await expect(
            getShippingRates(shipment)
        ).rejects.toMatchObject({
            code: "CARRIER_ALL_UNAVAILABLE"
        });

        // Fetch should not be called again.
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    test("Should move to HALF_OPEN and close after a successful recovery probe", async () => {
        const fetchMock = jest
            .spyOn(global, "fetch")
            .mockRejectedValue(
                Object.assign(new Error("Carrier server failed"), {
                    code: "CARRIER_INVALID_RESPONSE"
                })
            );

        // Cause 3 failures and open the breaker.
        for (let i = 0; i < 3; i += 1) {
            await expect(
                getShippingRates(shipment)
            ).rejects.toMatchObject({
                code: "CARRIER_ALL_UNAVAILABLE"
            });
        }

        expect(
            getCarrierCircuitBreakerState("MOCK_EXPRESS").state
        ).toBe("OPEN");

        // Simulate 15 seconds passing.
        const futureTime = Date.now() + 15001;
        jest.spyOn(Date, "now").mockReturnValue(futureTime);

        let resolveCarrierResponse;

        // Prepare a successful recovery response.
        fetchMock.mockImplementation(
            () =>
                new Promise(resolve => {
                    resolveCarrierResponse = resolve;
                })
        );

       const recoveryRequest = getShippingRates(shipment);

        // Allow the asynchronous request to start.
        await new Promise(resolve => setImmediate(resolve));

        // The request has started and the breaker should be HALF_OPEN.
        expect(
            getCarrierCircuitBreakerState("MOCK_EXPRESS").state
        ).toBe("HALF_OPEN");
        // Allow the carrier to respond successfully.
        resolveCarrierResponse({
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

        const result = await recoveryRequest;

        expect(result.rates).toHaveLength(1);

        expect(
            getCarrierCircuitBreakerState("MOCK_EXPRESS")
        ).toMatchObject({
            state: "CLOSED",
            failureCount: 0,
            openedAt: null,
            probeInProgress: false
        });
    });
    test("Should not count 4xx responses as circuit-breaker failures", async () => {
        const fetchMock = jest
            .spyOn(global, "fetch")
            .mockResolvedValue({
                ok: false,
                status: 400,
                json: async () => ({
                    message: "Invalid shipment details"
                })
            });

        for (let i = 0; i < 3; i += 1) {
            await expect(
                getShippingRates(shipment)
            ).rejects.toMatchObject({
                code: "CARRIER_ALL_UNAVAILABLE"
            });
        }

        expect(fetchMock).toHaveBeenCalledTimes(3);

        expect(
            getCarrierCircuitBreakerState("MOCK_EXPRESS")
        ).toMatchObject({
            state: "CLOSED",
            failureCount: 0,
            probeInProgress: false
        });
    });
});
