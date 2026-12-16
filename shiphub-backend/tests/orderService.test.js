import {
    jest,
    describe,
    test,
    expect,
    beforeEach
} from "@jest/globals";

const saveMock = jest.fn();
const publishOrderUpdatedMock = jest.fn().mockResolvedValue(undefined);
const OrderMock = jest.fn(function (data) {
    Object.assign(this, data);
    this.save = saveMock;
});

OrderMock.findOne = jest.fn();
OrderMock.findOneAndUpdate = jest.fn();
OrderMock.find = jest.fn();
OrderMock.countDocuments = jest.fn();

jest.unstable_mockModule("../models/order.js", () => ({
    default: OrderMock
}));
jest.unstable_mockModule(
    "../services/orderTrackingEventPublisher.js",
    () => ({
        publishOrderCreated: jest.fn().mockResolvedValue(undefined),
        publishOrderUpdated: publishOrderUpdatedMock
    })
);
const {
    createOrder,
    getAllOrders,
    getOrderById,
    updateOrder,
    saveSelectedShippingRate
} = await import("../services/orderService.js");

describe("Order service unit tests", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test("should create a new order successfully", async () => {
        const savedOrder = { id: "ORD-101" };
        saveMock.mockResolvedValue(savedOrder);
        OrderMock.findOne.mockResolvedValue(null);

        const result = await createOrder(
            " Test Customer ",
            " Laptop ",
            "KEY-101",
            10
        );

        expect(result.order).toBe(savedOrder);
        expect(result.duplicate).toBe(false);
        expect(result.conflict).toBeUndefined();

        expect(saveMock).toHaveBeenCalledTimes(1);
        expect(OrderMock).toHaveBeenCalledWith(
            expect.objectContaining({
                customer: "Test Customer",
                product: "Laptop",
                sellerId: 10,
                status: "PENDING",
                idempotencyKey: "KEY-101"
            })
        );
    });

    test("should return the existing order for a duplicate request", async () => {
        const existingOrder = {
            customer: "Test Customer",
            product: "Laptop",
            sellerId: 10
        };

        OrderMock.findOne.mockResolvedValue(existingOrder);

        const result = await createOrder(
            "Test Customer",
            "Laptop",
            "KEY-101",
            10
        );

        expect(result.order).toBe(existingOrder);
        expect(result.duplicate).toBe(true);
        expect(saveMock).not.toHaveBeenCalled();
    });

    test("should return conflict when an idempotency key is reused with different data", async () => {
        OrderMock.findOne.mockResolvedValue({
            customer: "Different Customer",
            product: "Laptop",
            sellerId: 10
        });

        const result = await createOrder(
            "Test Customer",
            "Laptop",
            "KEY-101",
            10
        );

        expect(result).toEqual({ conflict: true });
        expect(saveMock).not.toHaveBeenCalled();
    });

    test("should return conflict when the seller does not match", async () => {
        OrderMock.findOne.mockResolvedValue({
            customer: "Test Customer",
            product: "Laptop",
            sellerId: 20
        });

        const result = await createOrder(
            "Test Customer",
            "Laptop",
            "KEY-101",
            10
        );

        expect(result).toEqual({ conflict: true });
    });

    test("should retry lookup after a duplicate-key database error", async () => {
        const existingOrder = {
            customer: "Test Customer",
            product: "Laptop",
            sellerId: 10
        };

        const duplicateError = new Error("Duplicate key");
        duplicateError.code = 11000;

        OrderMock.findOne
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(existingOrder);

        saveMock.mockRejectedValue(duplicateError);

        const result = await createOrder(
            "Test Customer",
            "Laptop",
            "KEY-101",
            10
        );

        expect(result.order).toBe(existingOrder);
        expect(result.duplicate).toBe(true);
        expect(OrderMock.findOne).toHaveBeenCalledTimes(2);
    });

    test("should throw when saving fails for a non-duplicate database error", async () => {
        OrderMock.findOne.mockResolvedValue(null);
        saveMock.mockRejectedValue(new Error("Database unavailable"));

        await expect(
            createOrder("Test Customer", "Laptop", "KEY-101")
        ).rejects.toThrow("Database unavailable");
    });

    test("should return paginated orders filtered by seller and status", async () => {
        const orders = [{ id: "ORD-101" }];

        const query = {
            sort: jest.fn().mockReturnThis(),
            skip: jest.fn().mockReturnThis(),
            limit: jest.fn().mockResolvedValue(orders)
        };

        OrderMock.find.mockReturnValue(query);
        OrderMock.countDocuments.mockResolvedValue(5);

        const result = await getAllOrders("PENDING", 2, 2, 10);

        expect(OrderMock.find).toHaveBeenCalledWith({
            status: "PENDING",
            sellerId: 10
        });

        expect(query.skip).toHaveBeenCalledWith(2);
        expect(query.limit).toHaveBeenCalledWith(2);
        expect(result.data).toBe(orders);
        expect(result.totalRecords).toBe(5);
        expect(result.totalPages).toBe(3);
    });

    test("should retrieve an order by ID and seller", async () => {
        const order = { id: "ORD-101" };
        OrderMock.findOne.mockResolvedValue(order);

        const result = await getOrderById("ORD-101", 10);

        expect(OrderMock.findOne).toHaveBeenCalledWith({
            id: "ORD-101",
            sellerId: 10
        });
        expect(result).toBe(order);
    });

    test("should return null when an order does not exist", async () => {
        OrderMock.findOne.mockResolvedValue(null);

        const result = await getOrderById("ORD-999");

        expect(result).toBeNull();
    });

    test("should update only allowed order fields and publish OrderUpdated", async () => {
        const order = {
            _id: "mongo-101",
            id: "ORD-101"
        };

        const updatedOrder = {
            _id: "mongo-101",
            id: "ORD-101",
            customer: "New Customer",
            product: "New Product",
            status: "PENDING",
            sellerId: 10,
            orderStatusVersion: 1
        };

        OrderMock.findOne.mockResolvedValue(order);
        OrderMock.findOneAndUpdate.mockResolvedValue(updatedOrder);

        const result = await updateOrder("ORD-101", {
            customer: "New Customer",
            product: "New Product",
            sellerId: 99
        }, 10);

        expect(OrderMock.findOneAndUpdate).toHaveBeenCalledWith(
            {
                _id: "mongo-101",
                sellerId: 10
            },
            {
                $set: {
                    customer: "New Customer",
                    product: "New Product"
                },
                $inc: {
                    orderStatusVersion: 1
                }
            },
            {
                new: true,
                runValidators: true
            }
        );

        expect(publishOrderUpdatedMock).toHaveBeenCalledWith(
            expect.objectContaining({
                order: updatedOrder,
                orderStatusVersion: 1
            })
        );

        expect(result).toBe(updatedOrder);
    });

    test("should return null when updating a missing order", async () => {
        OrderMock.findOne.mockResolvedValue(null);

        const result = await updateOrder("ORD-999", {
            customer: "New Customer"
        });

        expect(result).toBeNull();
    });

    test("should save the selected shipping rate and carrier", async () => {
        const order = {
            carrier: null,
            save: saveMock
        };

        OrderMock.findOne.mockResolvedValue(order);
        saveMock.mockResolvedValue(order);

        const rate = {
            carrierCode: "CARRIER-A",
            carrierName: "Carrier A",
            serviceType: "EXPRESS",
            price: 150,
            currency: "INR",
            estimatedDeliveryDays: 2
        };

        const result = await saveSelectedShippingRate(
            "ORD-101",
            rate,
            10
        );

        expect(order.selectedShippingRate).toEqual(
            expect.objectContaining(rate)
        );
        expect(order.selectedShippingRate.selectedAt).toBeInstanceOf(Date);
        expect(order.carrier).toBe("Carrier A");
        expect(saveMock).toHaveBeenCalledTimes(1);
        expect(result).toBe(order);
    });

    test("should return null when selecting a rate for a missing order", async () => {
        OrderMock.findOne.mockResolvedValue(null);

        const result = await saveSelectedShippingRate(
            "ORD-999",
            { carrierName: "Carrier A" }
        );

        expect(result).toBeNull();
    });
});
