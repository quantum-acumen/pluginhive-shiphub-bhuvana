import {
    jest,
    describe,
    test,
    expect,
    beforeAll,
    beforeEach,
    afterAll
} from "@jest/globals";

import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import Order from "../models/order.js";

import {
    createOrderController,
    getAllOrdersController,
    getOrderByIdController
} from "../controllers/orderController.js";

const mockResponse = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
};

describe("ShipHub Order API Tests", () => {

    beforeAll(async () => {
        await mongoose.connect(
            "mongodb://127.0.0.1:27017/shiphub_test"
        );
    });

    beforeEach(async () => {
        await Order.deleteMany({});
    });

    afterAll(async () => {
        await mongoose.connection.close();
    });

    test("Should create a new order successfully", async () => {
        const req = {
            body: {
                customer: "test1",
                product: "Laptop"
            },
            get: () => randomUUID()
        };

        const res = mockResponse();

        await createOrderController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json.mock.calls[0][0].success).toBe(true);

        expect(await Order.countDocuments()).toBe(1);
    });

    test("Should retrieve all orders successfully", async () => {
        const req = {
            query: {}
        };

        const res = mockResponse();

        await getAllOrdersController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].success).toBe(true);
    });

    test("Should retrieve an existing order by ID", async () => {
        const createReq = {
            body: {
                customer: "test1",
                product: "Laptop"
            },
            get: () => randomUUID()
        };

        const createRes = mockResponse();

        await createOrderController(createReq, createRes, jest.fn());

        const orderId = createRes.json.mock.calls[0][0].data.id;

        const req = {
            params: {
                id: orderId
            }
        };

        const res = mockResponse();

        await getOrderByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
    });

    test("Should return 404 when order does not exist", async () => {
        const req = {
            params: {
                id: "ORD-999999999999"
            }
        };

        const res = mockResponse();

        await getOrderByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(404);
    });

    test("Should reject order when customer name is missing", async () => {
        const req = {
            body: {
                product: "Laptop"
            }
        };

        const res = mockResponse();

        await createOrderController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
    });

    test("Should reject invalid order status", async () => {
        const req = {
            query: {
                status: "INVALID"
            }
        };

        const res = mockResponse();

        await getAllOrdersController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
    });

    test("Should reject invalid order ID", async () => {
        const req = {
            params: {
                id: "INVALID-ID"
            }
        };

        const res = mockResponse();

        await getOrderByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
    });

    test("Should forward unexpected errors to error middleware", async () => {
        const req = {
            body: {
                customer: "John",
                product: "Laptop"
            },
            get: () => {
                throw new Error("Unexpected error");
            }
        };

        const res = mockResponse();
        const next = jest.fn();

        await createOrderController(req, res, next);

        expect(next).toHaveBeenCalledWith(
            expect.any(Error)
        );
    });

    test("Should accept a valid order request", async () => {
        const req = {
            body: {
                customer: "test2",
                product: "Mobile"
            },
            get: () => randomUUID()
        };

        const res = mockResponse();

        await createOrderController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(201);
    });

    test("Should reject an invalid product value", async () => {
        const req = {
            body: {
                customer: "test2",
                product: 123
            }
        };

        const res = mockResponse();

        await createOrderController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
    });

    test("Should prevent duplicate order creation", async () => {
        const key = randomUUID();

        const req = {
            body: {
                customer: "test2",
                product: "Laptop"
            },
            get: () => key
        };

        const firstRes = mockResponse();
        const secondRes = mockResponse();

        await createOrderController(req, firstRes, jest.fn());
        await createOrderController(req, secondRes, jest.fn());

        expect(firstRes.status).toHaveBeenCalledWith(201);
        expect(secondRes.status).toHaveBeenCalledWith(200);

        expect(await Order.countDocuments()).toBe(1);
    });

    test("Should reject duplicate key with different order data", async () => {
        const key = randomUUID();

        const firstReq = {
            body: {
                customer: "test2",
                product: "Laptop"
            },
            get: () => key
        };

        const secondReq = {
            body: {
                customer: "test3",
                product: "Mobile"
            },
            get: () => key
        };

        const firstRes = mockResponse();
        const secondRes = mockResponse();

        await createOrderController(firstReq, firstRes, jest.fn());
        await createOrderController(secondReq, secondRes, jest.fn());

        expect(firstRes.status).toHaveBeenCalledWith(201);
        expect(secondRes.status).toHaveBeenCalledWith(409);

        expect(await Order.countDocuments()).toBe(1);
    });

    test("Should reject request without idempotency key", async () => {
        const req = {
            body: {
                customer: "test2",
                product: "Laptop"
            },
            get: () => undefined
        };

        const res = mockResponse();

        await createOrderController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
    });

    test("Should forward unexpected failures to error handler", async () => {
        const req = {
            body: {
                customer: "test2",
                product: "Laptop"
            },
            get: () => {
                throw new Error("Database failure");
            }
        };

        const res = mockResponse();
        const next = jest.fn();

        await createOrderController(req, res, next);

        expect(next).toHaveBeenCalledWith(
            expect.any(Error)
        );
    });
});