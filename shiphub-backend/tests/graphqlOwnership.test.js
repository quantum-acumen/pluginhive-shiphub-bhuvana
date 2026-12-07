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
const trackingFindMock = jest.fn();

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
    generateShippingLabel: jest.fn(),
    updateShipmentStatus: updateShipmentStatusMock,
    createShipmentManifest: createShipmentManifestMock,
    getShipmentByOrderId: jest.fn(),
    getShipmentById: getShipmentByIdMock,
    getManifestById: getManifestByIdMock
}));

jest.unstable_mockModule("../config/postgres.js", () => ({
    default: {}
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
});

