import {
    jest,
    describe,
    test,
    expect,
    afterAll
} from "@jest/globals";

import { randomUUID } from "node:crypto";
import postgresPool from "../config/postgres.js";

import {
    createCarrierController,
    getAllCarriersController,
    getCarrierByIdController,
    updateCarrierController,
    deleteCarrierController
} from "../controllers/carrierController.js";
import { closeRateCacheConnection } from "../services/rateCache.js";
const mockResponse = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
};

const testCarrierCodes = [];

const createTestCarrier = async () => {
    const carrierCode = `TEST-${randomUUID().slice(0, 12)}`

    const result = await postgresPool.query(
        `INSERT INTO carriers
         (carrier_code, name, tracking_url_template, is_active)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [
            carrierCode,
            "Test Carrier",
            "https://example.com/track/{tracking_number}",
            true
        ]
    );

    testCarrierCodes.push(carrierCode);
    return result.rows[0];
};

describe("ShipHub Carrier API Tests", () => {

    afterAll(async () => {
        if (testCarrierCodes.length > 0) {
            await postgresPool.query(
                "DELETE FROM carriers WHERE carrier_code = ANY($1)",
                [testCarrierCodes]
            );
        }

        await postgresPool.end();
        await closeRateCacheConnection();
    });

    test("Should create a carrier successfully", async () => {
        const code = `TEST-${randomUUID().slice(0, 12)}`;
        testCarrierCodes.push(code);

        const req = {
            body: {
                carrier_code: code,
                name: "Test Carrier",
                tracking_url_template: "https://example.com/track/{tracking_number}"
            }
        };

        const res = mockResponse();

        const next = jest.fn();

        await createCarrierController(req, res, next);

        if (next.mock.calls.length > 0) {
            console.log("Create carrier error:", next.mock.calls[0][0]);
        }

        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json.mock.calls[0][0].success).toBe(true);
        expect(res.json.mock.calls[0][0].data.carrier_code).toBe(code);
    });

    test("Should retrieve all carriers successfully", async () => {
        await createTestCarrier();

        const req = {};
        const res = mockResponse();

        await getAllCarriersController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].success).toBe(true);
        expect(res.json.mock.calls[0][0].data.length).toBeGreaterThan(0);
    });

    test("Should retrieve a carrier by ID", async () => {
        const carrier = await createTestCarrier();

        const req = {
            params: { id: String(carrier.id) }
        };
        const res = mockResponse();

        await getCarrierByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].data.id).toBe(carrier.id);
    });

    test("Should return 400 for an invalid carrier ID", async () => {
        const req = {
            params: { id: "abc" }
        };
        const res = mockResponse();

        await getCarrierByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
    });

    test("Should update a carrier successfully", async () => {
        const carrier = await createTestCarrier();
        const updatedCode = `TEST-${randomUUID().slice(0, 12)}`;
        testCarrierCodes.push(updatedCode);

        const req = {
            params: { id: String(carrier.id) },
            body: {
                carrier_code: updatedCode,
                name: "Updated Test Carrier",
                tracking_url_template: "https://example.com/updated/{tracking_number}",
                is_active: false
            }
        };
        const res = mockResponse();

        await updateCarrierController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].data.name).toBe("Updated Test Carrier");
    });

    test("Should return 400 when updating with an invalid carrier code", async () => {
        const req = {
            params: { id: "1" },
            body: {
                carrier_code: 123,
                name: "Test Carrier",
                tracking_url_template: "https://example.com/track"
            }
        };
        const res = mockResponse();

        await updateCarrierController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
    });

    test("Should return 404 when carrier does not exist", async () => {
        const req = {
            params: { id: "999999999" }
        };
        const res = mockResponse();

        await getCarrierByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(404);
    });

    test("Should delete a carrier successfully", async () => {
        const carrier = await createTestCarrier();

        const req = {
            params: { id: String(carrier.id) }
        };
        const res = mockResponse();

        await deleteCarrierController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].success).toBe(true);
    });

});
