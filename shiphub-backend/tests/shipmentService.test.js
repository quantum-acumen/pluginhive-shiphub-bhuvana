import {
    jest,
    describe,
    test,
    expect,
    beforeEach
} from "@jest/globals";

const shipmentFindOneMock = jest.fn();
const shipmentCreateMock = jest.fn();
const shipmentFindByIdMock = jest.fn();
const shipmentFindMock = jest.fn();
const shipmentFindOneAndUpdateMock = jest.fn();
const manifestCreateMock = jest.fn();

const orderFindOneAndUpdateMock = jest.fn();

const generateCarrierLabelMock = jest.fn();
const createCarrierManifestMock = jest.fn();
const uploadPdfMock = jest.fn();
const pdfExistsMock = jest.fn();
jest.unstable_mockModule("mongoose", () => ({
    default: {
        isValidObjectId: jest.fn(() => true)
    }
}));

jest.unstable_mockModule("../models/shipment.js", () => ({
    default: {
        findOne: shipmentFindOneMock,
        findOneAndUpdate: shipmentFindOneAndUpdateMock,
        create: shipmentCreateMock,
        findById: shipmentFindByIdMock,
        find: shipmentFindMock
    }
}));

jest.unstable_mockModule("../models/manifest.js", () => ({
    default: {
        create: manifestCreateMock
    }
}));

jest.unstable_mockModule("../models/order.js", () => ({
    default: {
        findOneAndUpdate: orderFindOneAndUpdateMock
    }
}));

jest.unstable_mockModule("../services/carrierFulfilmentService.js", () => ({
    generateCarrierLabel: generateCarrierLabelMock,
    createCarrierManifest: createCarrierManifestMock
}));
jest.unstable_mockModule("../services/s3StorageService.js", () => ({
    uploadPdf: uploadPdfMock,
    pdfExists: pdfExistsMock
}));
const { default: mongoose } = await import("mongoose");

const {
    generateShippingLabel,
    updateShipmentStatus,
    createShipmentManifest,
    applyCarrierTrackingEvent
} = await import("../services/shipmentService.js");

const makeShipment = (overrides = {}) => ({
    _id: "507f1f77bcf86cd799439011",
    orderId: "ORD-101",
    carrierCode: "CARRIER-A",
    carrierName: "Carrier A",
    serviceType: "EXPRESS",
    status: "PENDING",
    statusHistory: [],
    save: jest.fn().mockResolvedValue(true),
    ...overrides
});

const makeOrder = (overrides = {}) => ({
    id: "ORD-101",
    status: "PENDING",
    selectedShippingRate: {
        carrierCode: "CARRIER-A",
        carrierName: "Carrier A",
        serviceType: "EXPRESS",
        price: 150,
        currency: "INR",
        estimatedDeliveryDays: 2
    },
    shippingAddress: {
        street: "MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: "560001",
        country: "India"
    },
    packageDetails: {
        weightKg: 2,
        lengthCm: 20,
        widthCm: 15,
        heightCm: 10
    },
    ...overrides
});

describe("Shipment service unit tests", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        uploadPdfMock.mockResolvedValue("test.pdf");
        pdfExistsMock.mockResolvedValue(true);
        mongoose.isValidObjectId.mockReturnValue(true);
    });

    test("should reject label generation when no shipping rate is selected", async () => {
        const order = makeOrder({
            selectedShippingRate: undefined
        });

        await expect(
            generateShippingLabel(order, {
                city: "Bengaluru",
                pickupPincode: "560001"
            })
        ).rejects.toThrow(
            "Select a shipping service before generating a label"
        );

        expect(shipmentCreateMock).not.toHaveBeenCalled();
        expect(generateCarrierLabelMock).not.toHaveBeenCalled();
    });

    test("should reject label generation for a cancelled order", async () => {
        const order = makeOrder({ status: "CANCELLED" });

        await expect(
            generateShippingLabel(order, {
                city: "Bengaluru",
                pickupPincode: "560001"
            })
        ).rejects.toThrow(
            "Cannot generate a label for a cancelled order"
        );

        expect(shipmentFindOneMock).not.toHaveBeenCalled();
        expect(generateCarrierLabelMock).not.toHaveBeenCalled();
    });

    test("should return an existing shipment when its label is already created", async () => {
        const shipment = makeShipment({
            status: "LABEL_CREATED",
            labelS3Key: "labels/existing.pdf"
        });

        shipmentFindOneMock.mockResolvedValue(shipment);

        const result = await generateShippingLabel(
            makeOrder(),
            {
                city: "Bengaluru",
                pickupPincode: "560001"
            }
        );

        expect(result).toBe(shipment);
        expect(generateCarrierLabelMock).not.toHaveBeenCalled();
    });

    test("should generate and save a shipping label successfully", async () => {
        const shipment = makeShipment();

        shipmentFindOneMock.mockResolvedValue(null);
        shipmentCreateMock.mockResolvedValue(shipment);

        generateCarrierLabelMock.mockResolvedValue({
            trackingNumber: "TRACK-101",
            labelReference: "LABEL-101",
            labelUrl: "https://example.com/label/101"
        });

        const result = await generateShippingLabel(
            makeOrder(),
            {
                city: "Bengaluru",
                pickupPincode: "560001"
            }
        );

        expect(shipmentCreateMock).toHaveBeenCalledTimes(1);
        expect(generateCarrierLabelMock).toHaveBeenCalledTimes(1);

        expect(result.trackingNumber).toBe("TRACK-101");
        expect(result.labelReference).toBe("LABEL-101");
        expect(result.status).toBe("LABEL_CREATED");

        expect(result.statusHistory).toHaveLength(1);
        expect(result.statusHistory[0].status).toBe("LABEL_CREATED");

        expect(shipment.save).toHaveBeenCalledTimes(1);

        expect(orderFindOneAndUpdateMock).toHaveBeenCalledWith(
            { id: "ORD-101" },
            {
                $set: {
                    status: "PROCESSING",
                    trackingNumber: "TRACK-101",
                    carrier: "Carrier A"
                }
            }
        );
    });

    test("should record LABEL_FAILED when the carrier label request fails", async () => {
        const shipment = makeShipment();

        shipmentFindOneMock.mockResolvedValue(null);
        shipmentCreateMock.mockResolvedValue(shipment);

        generateCarrierLabelMock.mockRejectedValue(
            new Error("Carrier service is unavailable")
        );

        await expect(
            generateShippingLabel(
                makeOrder(),
                {
                    city: "Bengaluru",
                    pickupPincode: "560001"
                }
            )
        ).rejects.toThrow("Carrier service is unavailable");

        expect(shipment.status).toBe("LABEL_FAILED");
        expect(shipment.labelError).toBe(
            "Carrier service is unavailable"
        );

        expect(shipment.statusHistory).toHaveLength(1);
        expect(shipment.statusHistory[0].status).toBe("LABEL_FAILED");

        expect(shipment.save).toHaveBeenCalledTimes(1);

        expect(orderFindOneAndUpdateMock).toHaveBeenCalledWith(
            { id: "ORD-101" },
            { $set: { status: "PROCESSING" } },
            { runValidators: true }
        );
    });

    test("should reject an invalid shipment ID", async () => {
        mongoose.isValidObjectId.mockReturnValue(false);

        await expect(
            updateShipmentStatus("invalid-id", "PICKED_UP")
        ).rejects.toThrow("Invalid shipment ID");

        expect(shipmentFindByIdMock).not.toHaveBeenCalled();
    });

    test("should reject a shipment that does not exist", async () => {
        shipmentFindByIdMock.mockResolvedValue(null);

        await expect(
            updateShipmentStatus(
                "507f1f77bcf86cd799439011",
                "PICKED_UP"
            )
        ).rejects.toThrow("Shipment not found");
    });

    test("should reject an invalid shipment status transition", async () => {
        const shipment = makeShipment({
            status: "PENDING"
        });

        shipmentFindByIdMock.mockResolvedValue(shipment);

        await expect(
            updateShipmentStatus(
                shipment._id,
                "DELIVERED"
            )
        ).rejects.toThrow(
            "Invalid shipment transition: PENDING to DELIVERED"
        );

        expect(shipment.save).not.toHaveBeenCalled();
        expect(orderFindOneAndUpdateMock).not.toHaveBeenCalled();
    });

    test("should update shipment and order status successfully", async () => {
        const shipment = makeShipment({
            status: "PICKED_UP"
        });

        shipmentFindByIdMock.mockResolvedValue(shipment);

        const result = await updateShipmentStatus(
            shipment._id,
            "IN_TRANSIT"
        );

        expect(result.status).toBe("IN_TRANSIT");
        expect(result.statusHistory).toHaveLength(1);
        expect(result.statusHistory[0].status).toBe("IN_TRANSIT");

        expect(shipment.save).toHaveBeenCalledTimes(1);

        expect(orderFindOneAndUpdateMock).toHaveBeenCalledWith(
            { id: "ORD-101" },
            { $set: { status: "SHIPPED" } },
            { runValidators: true }
        );
    });

    test("should reject an empty manifest", async () => {
        await expect(
            createShipmentManifest([])
        ).rejects.toThrow("At least one shipment is required");

        expect(shipmentFindMock).not.toHaveBeenCalled();
    });

    test("should reject duplicate shipment IDs in a manifest", async () => {
        const id = "507f1f77bcf86cd799439011";

        await expect(
            createShipmentManifest([id, id])
        ).rejects.toThrow(
            "Duplicate shipment IDs are not allowed"
        );

        expect(shipmentFindMock).not.toHaveBeenCalled();
    });

    test("should reject invalid shipment IDs in a manifest", async () => {
        mongoose.isValidObjectId.mockReturnValue(false);

        await expect(
            createShipmentManifest(["invalid-id"])
        ).rejects.toThrow(
            "One or more shipment IDs are invalid"
        );

        expect(shipmentFindMock).not.toHaveBeenCalled();
    });

    test("should reject a manifest when a shipment is missing", async () => {
        shipmentFindMock.mockResolvedValue([]);

        await expect(
            createShipmentManifest([
                "507f1f77bcf86cd799439011"
            ])
        ).rejects.toThrow(
            "One or more shipments were not found"
        );
    });

    test("should reject shipments that are not LABEL_CREATED", async () => {
        shipmentFindMock.mockResolvedValue([
            makeShipment({ status: "PENDING" })
        ]);

        await expect(
            createShipmentManifest([
                "507f1f77bcf86cd799439011"
            ])
        ).rejects.toThrow(
            "Only shipments with LABEL_CREATED status can be manifested"
        );

        expect(createCarrierManifestMock).not.toHaveBeenCalled();
    });

    test("should reject shipments using different carriers", async () => {
        shipmentFindMock.mockResolvedValue([
            makeShipment({
                status: "LABEL_CREATED",
                carrierCode: "CARRIER-A"
            }),
            makeShipment({
                status: "LABEL_CREATED",
                carrierCode: "CARRIER-B"
            })
        ]);

        await expect(
            createShipmentManifest([
                "507f1f77bcf86cd799439011",
                "507f1f77bcf86cd799439012"
            ])
        ).rejects.toThrow(
            "All shipments must use the same carrier"
        );

        expect(createCarrierManifestMock).not.toHaveBeenCalled();
    });

    test("should reject a shipment already assigned to a manifest", async () => {
        shipmentFindMock.mockResolvedValue([
            makeShipment({
                status: "LABEL_CREATED",
                manifestId: "existing-manifest"
            })
        ]);

        await expect(
            createShipmentManifest([
                "507f1f77bcf86cd799439011"
            ])
        ).rejects.toThrow(
            "A shipment is already assigned to a manifest"
        );

        expect(createCarrierManifestMock).not.toHaveBeenCalled();
    });

    test("should create a manifest and update its shipments", async () => {
        const firstShipment = makeShipment({
            status: "LABEL_CREATED",
            trackingNumber: "TRACK-101"
        });

        const secondShipment = makeShipment({
            _id: "507f1f77bcf86cd799439012",
            orderId: "ORD-102",
            status: "LABEL_CREATED",
            trackingNumber: "TRACK-102"
        });

        shipmentFindMock.mockResolvedValue([
            firstShipment,
            secondShipment
        ]);

        createCarrierManifestMock.mockResolvedValue({
            manifestReference: "MANIFEST-101"
        });

        const manifest = {
            _id: "manifest-id",
            manifestReference: "MANIFEST-101"
        };

        manifestCreateMock.mockResolvedValue(manifest);

        const result = await createShipmentManifest([
            firstShipment._id,
            secondShipment._id
        ]);

        expect(result).toBe(manifest);

        expect(createCarrierManifestMock).toHaveBeenCalledWith({
            carrierCode: "CARRIER-A",
            shipmentIds: [
                firstShipment._id,
                secondShipment._id
            ],
            trackingNumbers: [
                "TRACK-101",
                "TRACK-102"
            ]
        });

        expect(manifestCreateMock).toHaveBeenCalledTimes(1);

        expect(firstShipment.status).toBe("MANIFESTED");
        expect(secondShipment.status).toBe("MANIFESTED");

        expect(firstShipment.manifestId).toBe(manifest._id);
        expect(secondShipment.manifestId).toBe(manifest._id);

        expect(firstShipment.save).toHaveBeenCalledTimes(1);
        expect(secondShipment.save).toHaveBeenCalledTimes(1);

        expect(orderFindOneAndUpdateMock).toHaveBeenCalledTimes(2);
    });

    test("should apply a carrier tracking event atomically", async () => {
        const shipment = makeShipment({
            status: "PICKED_UP"
        });

        const updatedShipment = makeShipment({
            status: "IN_TRANSIT",
            statusHistory: [{
                eventId: "EVENT-101",
                status: "IN_TRANSIT"
            }]
        });

        shipmentFindOneMock.mockResolvedValue(shipment);
        shipmentFindOneAndUpdateMock.mockResolvedValue(updatedShipment);

        const result = await applyCarrierTrackingEvent({
            shipmentId: shipment._id,
            carrierCode: shipment.carrierCode,
            trackingNumber: "TRACK-101",
            eventId: "EVENT-101",
            nextStatus: "IN_TRANSIT"
        });

        expect(result.outcome).toBe("APPLIED");

        expect(shipmentFindOneAndUpdateMock).toHaveBeenCalledWith(
            expect.objectContaining({
                _id: shipment._id,
                carrierCode: shipment.carrierCode,
                trackingNumber: "TRACK-101",
                status: "PICKED_UP",
                "statusHistory.eventId": { $ne: "EVENT-101" }
            }),
            expect.objectContaining({
                $set: { status: "IN_TRANSIT" },
                $push: {
                    statusHistory: expect.objectContaining({
                        eventId: "EVENT-101",
                        status: "IN_TRANSIT"
                    })
                }
            }),
            expect.objectContaining({
                new: true,
                runValidators: true
            })
        );
    });

    test("should not apply an event that already exists in shipment history", async () => {
        const shipment = makeShipment({
            status: "IN_TRANSIT",
            statusHistory: [{
                eventId: "EVENT-101",
                status: "IN_TRANSIT"
            }]
        });

        shipmentFindOneMock.mockResolvedValue(shipment);

        const result = await applyCarrierTrackingEvent({
            shipmentId: shipment._id,
            carrierCode: shipment.carrierCode,
            trackingNumber: "TRACK-101",
            eventId: "EVENT-101",
            nextStatus: "IN_TRANSIT"
        });

        expect(result.outcome).toBe("DUPLICATE");
        expect(shipmentFindOneAndUpdateMock).not.toHaveBeenCalled();
        expect(orderFindOneAndUpdateMock).not.toHaveBeenCalled();
    });

    test("should reject an invalid carrier tracking transition", async () => {
        const shipment = makeShipment({
            status: "DELIVERED"
        });

        shipmentFindOneMock.mockResolvedValue(shipment);

        const result = await applyCarrierTrackingEvent({
            shipmentId: shipment._id,
            carrierCode: shipment.carrierCode,
            trackingNumber: "TRACK-101",
            eventId: "EVENT-102",
            nextStatus: "PICKED_UP"
        });

        expect(result.outcome).toBe("INVALID_TRANSITION");
        expect(shipmentFindOneAndUpdateMock).not.toHaveBeenCalled();
        expect(orderFindOneAndUpdateMock).not.toHaveBeenCalled();
    });

    test("should detect a concurrent shipment update conflict", async () => {
        const shipment = makeShipment({
            status: "PICKED_UP"
        });

        const latestShipment = makeShipment({
            status: "IN_TRANSIT"
        });

        shipmentFindOneMock.mockResolvedValue(shipment);
        shipmentFindOneAndUpdateMock.mockResolvedValue(null);
        shipmentFindByIdMock.mockResolvedValue(latestShipment);

        const result = await applyCarrierTrackingEvent({
            shipmentId: shipment._id,
            carrierCode: shipment.carrierCode,
            trackingNumber: "TRACK-101",
            eventId: "EVENT-103",
            nextStatus: "IN_TRANSIT"
        });

        expect(result.outcome).toBe("CONFLICT");
        expect(result.currentStatus).toBe("IN_TRANSIT");
        expect(shipmentFindOneAndUpdateMock).toHaveBeenCalledTimes(1);
    });

});
