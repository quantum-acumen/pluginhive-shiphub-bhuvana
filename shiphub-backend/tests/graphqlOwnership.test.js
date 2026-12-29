import {
    jest,
    describe,
    test,
    expect,
    beforeEach
} from "@jest/globals";

const getOrderByIdMock = jest.fn();
const getShipmentByIdMock = jest.fn();
const getManifestByIdMock = jest.fn();
const updateShipmentStatusMock = jest.fn();
const createShipmentManifestMock = jest.fn();
const generateShippingLabelMock = jest.fn();
const trackingFindMock = jest.fn();
const postgresQueryMock = jest.fn();
const publishOrderReadyForShipmentMock = jest.fn();
const searchOrdersByTextMock = jest.fn();
const searchEnabledMock = jest.fn(() => true);

jest.unstable_mockModule("../services/orderService.js", () => ({
    createOrder: jest.fn(),
    getAllOrders: jest.fn(),
    getOrderById: getOrderByIdMock,
    updateOrder: jest.fn(),
    saveSelectedShippingRate: jest.fn()
}));

jest.unstable_mockModule("../services/sellerService.js", () => ({
    getAllSellers: jest.fn(),
    getSellerById: jest.fn(),
    updateSeller: jest.fn(),
    deleteSeller: jest.fn()
}));

jest.unstable_mockModule("../services/carrierService.js", () => ({
    getAllCarriers: jest.fn(),
    getCarrierById: jest.fn(),
    getAvailableCarrierCodesForSeller: jest.fn(),
    createCarrier: jest.fn(),
    updateCarrier: jest.fn(),
    deleteCarrier: jest.fn()
}));

jest.unstable_mockModule("../services/carrierRateService.js", () => ({
    getShippingRates: jest.fn()
}));

jest.unstable_mockModule("../services/shipmentService.js", () => ({
    generateShippingLabel: generateShippingLabelMock,
    updateShipmentStatus: updateShipmentStatusMock,
    createShipmentManifest: createShipmentManifestMock,
    getShipmentByOrderId: jest.fn(),
    getShipmentById: getShipmentByIdMock,
    getManifestById: getManifestByIdMock
}));

jest.unstable_mockModule("../services/orderTrackingEventPublisher.js", () => ({
    publishOrderReadyForShipment: publishOrderReadyForShipmentMock
}));

jest.unstable_mockModule("../services/searchService.js", () => ({
    isSearchEnabled: searchEnabledMock,
    searchOrdersByText: searchOrdersByTextMock
}));

jest.unstable_mockModule("../config/postgres.js", () => ({
    default: {
        query: postgresQueryMock
    }
}));

jest.unstable_mockModule("mongoose", () => ({
    default: {
        isValidObjectId: jest.fn(() => true)
    }
}));

jest.unstable_mockModule("../models/trackingEvent.js", () => ({
    default: {
        find: trackingFindMock
    }
}));

jest.unstable_mockModule("../models/orderStatusView.js", () => ({
    default: { find: jest.fn() }
}));

const { resolvers } = await import("../graphql/resolvers.js");

const sellerContext = {
    seller: { id: 1 }
};

const shipmentId = "507f1f77bcf86cd799439011";
const orderId = "ORD-102";

describe("GraphQL seller shipment ownership", () => {
    beforeEach(() => {
        jest.clearAllMocks();

        getShipmentByIdMock.mockResolvedValue({
            _id: shipmentId,
            orderId
        });

        getOrderByIdMock.mockResolvedValue(null);
    });

    test("Seller cannot update another seller's shipment", async () => {
        await expect(
            resolvers.Mutation.updateShipmentStatus(
                null,
                { shipmentId, status: "PICKED_UP" },
                sellerContext
            )
        ).rejects.toMatchObject({
            extensions: { code: "NOT_FOUND" }
        });

        expect(updateShipmentStatusMock).not.toHaveBeenCalled();
    });

    test("Seller order search is scoped to that seller and selected status", async () => {
        searchOrdersByTextMock.mockResolvedValue([]);

        await resolvers.Query.searchOrders(
            null,
            { q: "Laptop", status: "PENDING" },
            sellerContext
        );

        expect(searchOrdersByTextMock).toHaveBeenCalledWith("Laptop", 1, "PENDING");
    });

    test("Admin order search is global and can filter by status", async () => {
        searchOrdersByTextMock.mockResolvedValue([]);

        await resolvers.Query.searchOrders(
            null,
            { q: "Laptop", status: "PENDING" },
            { admin: { id: 7 } }
        );

        expect(searchOrdersByTextMock).toHaveBeenCalledWith("Laptop", null, "PENDING");
    });

    test("Seller cannot create a manifest containing another seller's shipment", async () => {
        await expect(
            resolvers.Mutation.createManifest(
                null,
                { shipmentIds: [shipmentId] },
                sellerContext
            )
        ).rejects.toMatchObject({
            extensions: { code: "NOT_FOUND" }
        });

        expect(createShipmentManifestMock).not.toHaveBeenCalled();
    });

    test("Seller cannot view another seller's manifest", async () => {
        getManifestByIdMock.mockResolvedValue({
            id: "manifest-1",
            shipmentIds: [shipmentId]
        });

        await expect(
            resolvers.Query.manifest(
                null,
                { id: "manifest-1" },
                sellerContext
            )
        ).rejects.toMatchObject({
            extensions: { code: "NOT_FOUND" }
        });
    });

    test("Seller cannot access another seller's tracking events", async () => {
        await expect(
            resolvers.Query.trackingEvents(
                null,
                { shipmentId },
                sellerContext
            )
        ).rejects.toMatchObject({
            extensions: { code: "NOT_FOUND" }
        });

        expect(trackingFindMock).not.toHaveBeenCalled();
    });

    test("Successful label generation is not blocked when SQS publishing fails", async () => {
        const order = {
            id: orderId,
            sellerId: 1
        };

        const pickup = {
            city: "Mumbai",
            pickupPincode: "400001"
        };

        const shipment = {
            id: "shipment-101",
            orderId
        };

        const correlationId = "test-correlation-123";

        getOrderByIdMock.mockResolvedValue(order);

        postgresQueryMock.mockResolvedValue({
            rows: [
                {
                    city: pickup.city,
                    pickup_pincode: pickup.pickupPincode
                }
            ]
        });

        generateShippingLabelMock.mockResolvedValue(shipment);

        publishOrderReadyForShipmentMock.mockRejectedValue(
            new Error("SQS unavailable")
        );

        const result = await resolvers.Mutation.generateShippingLabel(
            null,
            { orderId },
            {
                ...sellerContext,
                correlationId
            }
        );

        expect(getOrderByIdMock).toHaveBeenCalledWith(orderId, 1);

        expect(generateShippingLabelMock).toHaveBeenCalledWith(
            order,
            pickup,
            correlationId
        );

        expect(publishOrderReadyForShipmentMock).toHaveBeenCalledWith({
            order,
            pickup,
            correlationId
        });

        expect(result).toEqual(shipment);
    });
});
