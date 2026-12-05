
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
    createSellerController,
    getAllSellersController,
    getSellerByIdController,
    updateSellerController,
    deleteSellerController
} from "../controllers/sellerController.js";

const mockResponse = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
};

const testSellerCodes = [];

const createTestSeller = async () => {
    const sellerCode = `TEST-${randomUUID().slice(0, 12)}`;
    const email = `${randomUUID()}@example.com`;

    const result = await postgresPool.query(
        `INSERT INTO sellers
         (seller_code, name, contact_email, city, pickup_pincode, is_active)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
            sellerCode,
            "Test Seller",
            email,
            "Bengaluru",
            "560001",
            true
        ]
    );

    testSellerCodes.push(sellerCode);
    return result.rows[0];
};

describe("ShipHub Seller API Tests", () => {

    afterAll(async () => {
        if (testSellerCodes.length > 0) {
            await postgresPool.query(
                "DELETE FROM sellers WHERE seller_code = ANY($1)",
                [testSellerCodes]
            );
        }

        await postgresPool.end();
    });

    test("Should create a seller successfully", async () => {
        const code = `TEST-${randomUUID().slice(0, 12)}`;
        const email = `${randomUUID()}@example.com`;
        testSellerCodes.push(code);

        const req = {
            body: {
                seller_code: code,
                name: "Test Seller",
                contact_email: email,
                city: "Bengaluru",
                pickup_pincode: "560001"
            }
        };

        const res = mockResponse();

        await createSellerController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json.mock.calls[0][0].success).toBe(true);
        expect(res.json.mock.calls[0][0].data.seller_code).toBe(code);
    });

    test("Should retrieve all sellers successfully", async () => {
        await createTestSeller();

        const req = {};
        const res = mockResponse();

        await getAllSellersController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].success).toBe(true);
        expect(res.json.mock.calls[0][0].data.length).toBeGreaterThan(0);
    });

    test("Should retrieve a seller by ID", async () => {
        const seller = await createTestSeller();

        const req = {
            params: { id: String(seller.id) }
        };
        const res = mockResponse();

        await getSellerByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].data.id).toBe(seller.id);
    });

    test("Should return 400 for an invalid seller ID", async () => {
        const req = {
            params: { id: "abc" }
        };
        const res = mockResponse();

        await getSellerByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
    });

    test("Should update a seller successfully", async () => {
        const seller = await createTestSeller();
        const updatedCode = `TEST-${randomUUID().slice(0, 12)}`;
        const updatedEmail = `${randomUUID()}@example.com`;
        testSellerCodes.push(updatedCode);

        const req = {
            params: { id: String(seller.id) },
            body: {
                seller_code: updatedCode,
                name: "Updated Test Seller",
                contact_email: updatedEmail,
                city: "Chennai",
                pickup_pincode: "600001",
                is_active: false
            }
        };
        const res = mockResponse();

        await updateSellerController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].data.name).toBe("Updated Test Seller");
    });

    test("Should return 400 when creating with an invalid seller code", async () => {
        const req = {
            body: {
                seller_code: 123,
                name: "Test Seller",
                contact_email: "test@example.com"
            }
        };
        const res = mockResponse();

        await createSellerController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
    });

    test("Should return 404 when seller does not exist", async () => {
        const req = {
            params: { id: "999999999" }
        };
        const res = mockResponse();

        await getSellerByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(404);
    });

    test("Should delete a seller successfully", async () => {
        const seller = await createTestSeller();

        const req = {
            params: { id: String(seller.id) }
        };
        const res = mockResponse();

        await deleteSellerController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].success).toBe(true);
    });

});
