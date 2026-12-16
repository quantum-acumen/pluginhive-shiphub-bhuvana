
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


const mockResponse = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
};

const seedOrders = async () => {
    const orders = [];

    for (let i = 1; i <= 5; i++) {
        orders.push({
            id: `ORD-${1000 + i}`,
            customer: `Customer ${i}`,
            product: `Product ${i}`,
            sellerId: 1,
            status: "PENDING",
            idempotencyKey: randomUUID(),
            createdAt: new Date(`2026-12-0${i}T10:00:00Z`),
            updatedAt: new Date(`2026-12-0${i}T10:00:00Z`)
        });
    }

    await Order.create(orders);
};
jest.unstable_mockModule(
    "../services/orderTrackingEventPublisher.js",
    () => ({
        publishOrderCreated: jest.fn().mockResolvedValue(undefined),
        publishOrderUpdated: jest.fn().mockResolvedValue(undefined)
    })
);

const {
    createOrderController,
    getAllOrdersController,
    getOrderByIdController,
    updateOrderController
} = await import("../controllers/orderController.js");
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
            seller: { id: 1 },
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
            query: {},
            seller: { id: 1 }
        };

        const res = mockResponse();

        await getAllOrdersController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].success).toBe(true);
    });

    test("Should return the first page with the requested limit", async () => {
        await seedOrders();

        const req = {
            query: {
                page: "1",
                limit: "2"
            },
            seller: { id: 1 }
        };

        const res = mockResponse();

        await getAllOrdersController(req, res, jest.fn());

        const response = res.json.mock.calls[0][0];

        expect(res.status).toHaveBeenCalledWith(200);
        expect(response.data).toHaveLength(2);

        expect(response.data[0].id).toBe("ORD-1005");
        expect(response.data[1].id).toBe("ORD-1004");

        expect(response.pagination).toEqual({
            currentPage: 1,
            pageSize: 2,
            totalRecords: 5,
            totalPages: 3
        });
    });

    test("Should return the correct records for the second page", async () => {
        await seedOrders();

        const req = {
            query: {
                page: "2",
                limit: "2"
            },
            seller: { id: 1 }
        };

        const res = mockResponse();

        await getAllOrdersController(req, res, jest.fn());

        const response = res.json.mock.calls[0][0];

        expect(res.status).toHaveBeenCalledWith(200);
        expect(response.data).toHaveLength(2);

        expect(response.data[0].id).toBe("ORD-1003");
        expect(response.data[1].id).toBe("ORD-1002");

        expect(response.pagination).toEqual({
            currentPage: 2,
            pageSize: 2,
            totalRecords: 5,
            totalPages: 3
        });
    });

    test("Should return the correct records when page size is 3", async () => {
        await seedOrders();

        const req = {
            query: {
                page: "1",
                limit: "3"
            },
            seller: { id: 1 }
        };

        const res = mockResponse();

        await getAllOrdersController(req, res, jest.fn());

        const response = res.json.mock.calls[0][0];

        expect(res.status).toHaveBeenCalledWith(200);
        expect(response.data).toHaveLength(3);

        expect(response.data[0].id).toBe("ORD-1005");
        expect(response.data[1].id).toBe("ORD-1004");
        expect(response.data[2].id).toBe("ORD-1003");

        expect(response.pagination).toEqual({
            currentPage: 1,
            pageSize: 3,
            totalRecords: 5,
            totalPages: 2
        });
    });

    test.each(["0", "-1", "abc", "1.5"])(
        "Should reject invalid page value: %s",
        async (page) => {
            const req = {
                query: { page, limit: "2" }
            };

            const res = mockResponse();

            await getAllOrdersController(req, res, jest.fn());

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json.mock.calls[0][0].success).toBe(false);
        }
    );

    test.each(["0", "-1", "abc", "1.5"])(
        "Should reject invalid limit value: %s",
        async (limit) => {
            const req = {
                query: { page: "1", limit }
            };

            const res = mockResponse();

            await getAllOrdersController(req, res, jest.fn());

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json.mock.calls[0][0].success).toBe(false);
        }
    );

    test("Should reject limit greater than 50", async () => {
        const req = {
            query: {
                page: "1",
                limit: "51"
            }
        };

        const res = mockResponse();

        await getAllOrdersController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].message)
            .toBe("Page size cannot exceed 50");
    });

    test("Should retrieve an existing order by ID", async () => {
        const createReq = {
            body: {
                customer: "test1",
                product: "Laptop"
            },
            seller: { id: 1 },
            get: () => randomUUID()
        };

        const createRes = mockResponse();

        await createOrderController(createReq, createRes, jest.fn());

        const orderId = createRes.json.mock.calls[0][0].data.id;

        const req = {
            params: {
                id: orderId
            },
            seller: { id: 1 }
        };

        const res = mockResponse();

        await getOrderByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(200);
    });

    test("Should return 404 when order does not exist", async () => {
        const req = {
            params: {
                id: "ORD-550e8400-e29b-41d4-a716-446655440000"
            },
            seller: { id: 1 }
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
            seller: { id: 1 },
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
            seller: { id: 1 },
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
            seller: { id: 1 },
            get: () => key
        };

        const secondReq = {
            body: {
                customer: "test3",
                product: "Mobile"
            },
            seller: { id: 1 },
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
    test("Seller should not retrieve another seller's order", async () => {
        await Order.create({
            id: "ORD-2001",
            customer: "Seller Two Customer",
            product: "Mobile",
            sellerId: 2,
            status: "PENDING",
            idempotencyKey: randomUUID()
        });

        const req = {
            params: { id: "ORD-2001" },
            seller: { id: 1 }
        };

        const res = mockResponse();

        await getOrderByIdController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(404);
    });

    test("Seller should only retrieve their own orders", async () => {
        await Order.create([
            {
                id: "ORD-2002",
                customer: "Seller One Customer",
                product: "Laptop",
                sellerId: 1,
                status: "PENDING",
                idempotencyKey: randomUUID()
            },
            {
                id: "ORD-2003",
                customer: "Seller Two Customer",
                product: "Mobile",
                sellerId: 2,
                status: "PENDING",
                idempotencyKey: randomUUID()
            }
        ]);

        const req = {
            query: {},
            seller: { id: 1 }
        };

        const res = mockResponse();

        await getAllOrdersController(req, res, jest.fn());

        const response = res.json.mock.calls[0][0];

        expect(res.status).toHaveBeenCalledWith(200);
        expect(response.data).toHaveLength(1);
        expect(response.data[0].sellerId).toBe(1);
    });

    test("Seller should not update another seller's order", async () => {
        await Order.create({
            id: "ORD-2004",
            customer: "Seller Two Customer",
            product: "Mobile",
            sellerId: 2,
            status: "PENDING",
            idempotencyKey: randomUUID()
        });

        const req = {
            params: { id: "ORD-2004" },
            body: { customer: "Changed Customer" },
            seller: { id: 1 }
        };

        const res = mockResponse();

        await updateOrderController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(404);

        const order = await Order.findOne({ id: "ORD-2004" });
        expect(order.customer).toBe("Seller Two Customer");
    });
    test.each([
        ["status", "DELIVERED"],
        ["trackingNumber", "TRACK123"],
        ["carrier", "DHL"]
    ])(
        "Should reject direct updates to %s",
        async (field, value) => {
            const req = {
                params: { id: "ORD-2005" },
                body: { [field]: value },
                seller: { id: 1 }
            };

            const res = mockResponse();

            await updateOrderController(req, res, jest.fn());

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json.mock.calls[0][0].success).toBe(false);
            expect(res.json.mock.calls[0][0].message)
                .toBe(`Invalid fields: ${field}`);
        }
    );
});
