import {
    jest,
    describe,
    test,
    expect,
    beforeEach
} from "@jest/globals";

const shipmentFindOneMock = jest.fn();
const trackingEventCreateMock = jest.fn();
const trackingEventFindOneMock = jest.fn();
const updateShipmentStatusMock = jest.fn();
const isValidShipmentTransitionMock = jest.fn();

jest.unstable_mockModule("../models/shipment.js", () => ({
    default: {
        findOne: shipmentFindOneMock
    }
}));

jest.unstable_mockModule("../models/trackingEvent.js", () => ({
    default: {
        create: trackingEventCreateMock,
        findOne: trackingEventFindOneMock
    }
}));

jest.unstable_mockModule("../services/shipmentService.js", () => ({
    updateShipmentStatus: updateShipmentStatusMock,
    isValidShipmentTransition: isValidShipmentTransitionMock
}));

const {
    processCarrierTrackingEvent
} = await import("../services/webhookService.js");

const shipmentId = "507f1f77bcf86cd799439011";

const validPayload = () => ({
    eventId: "EVENT-TEST-001",
    carrierCode: "MOCK_EXPRESS",
    shipmentId,
    trackingNumber: "TRACK-TEST-001",
    eventType: "PICKED_UP",
    timestamp: "2026-12-07T10:00:00.000Z"
});

const createEventRecord = (overrides = {}) => ({
    ...validPayload(),
    processingStatus: "RECEIVED",
    attempts: 0,
    lastError: null,
    save: jest.fn().mockResolvedValue(undefined),
    ...overrides
});

describe("Carrier webhook processing tests", () => {
    beforeEach(() => {
        jest.clearAllMocks();

        trackingEventCreateMock.mockResolvedValue(createEventRecord());

        shipmentFindOneMock.mockResolvedValue({
            _id: shipmentId,
            carrierCode: "MOCK_EXPRESS",
            trackingNumber: "TRACK-TEST-001",
            status: "PENDING"
        });

        isValidShipmentTransitionMock.mockReturnValue(true);
        updateShipmentStatusMock.mockResolvedValue({});
    });

    test("should reject an invalid webhook payload", async () => {
        const result = await processCarrierTrackingEvent({
            eventId: "",
            carrierCode: "MOCK_EXPRESS"
        });

        expect(result.httpStatus).toBe(400);
        expect(result.body.success).toBe(false);
        expect(trackingEventCreateMock).not.toHaveBeenCalled();
    });

    test("should reject an invalid shipment ID", async () => {
        const payload = validPayload();
        payload.shipmentId = "invalid-id";

        const result = await processCarrierTrackingEvent(payload);

        expect(result.httpStatus).toBe(400);
        expect(result.body.message).toMatch(/shipmentId/i);
        expect(trackingEventCreateMock).not.toHaveBeenCalled();
    });

    test("should return 404 when the shipment does not exist", async () => {
        const event = createEventRecord();

        trackingEventCreateMock.mockResolvedValue(event);
        shipmentFindOneMock.mockResolvedValue(null);

        const result = await processCarrierTrackingEvent(validPayload());

        expect(result.httpStatus).toBe(404);
        expect(result.body.success).toBe(false);
        expect(event.processingStatus).toBe("FAILED");
        expect(event.lastError).toMatch(/not found/i);
    });

    test("should process a valid tracking event successfully", async () => {
        const event = createEventRecord();

        trackingEventCreateMock.mockResolvedValue(event);

        const result = await processCarrierTrackingEvent(validPayload());

        expect(shipmentFindOneMock).toHaveBeenCalledWith({
            _id: shipmentId,
            carrierCode: "MOCK_EXPRESS",
            trackingNumber: "TRACK-TEST-001"
        });

        expect(updateShipmentStatusMock).toHaveBeenCalledWith(
            shipmentId,
            "PICKED_UP"
        );

        expect(result.httpStatus).toBe(200);
        expect(result.body.success).toBe(true);
        expect(event.processingStatus).toBe("PROCESSED");
        expect(event.attempts).toBe(1);
    });

    test("should acknowledge an event that was already processed", async () => {
        const duplicateEvent = createEventRecord({
            processingStatus: "PROCESSED",
            attempts: 1
        });

        const duplicateError = new Error("Duplicate event");
        duplicateError.code = 11000;

        trackingEventCreateMock.mockRejectedValue(duplicateError);
        trackingEventFindOneMock.mockResolvedValue(duplicateEvent);

        const result = await processCarrierTrackingEvent(validPayload());

        expect(result.httpStatus).toBe(200);
        expect(result.body.success).toBe(true);
        expect(result.body.duplicate).toBe(true);
        expect(shipmentFindOneMock).not.toHaveBeenCalled();
        expect(updateShipmentStatusMock).not.toHaveBeenCalled();
    });

    test("should ask the sender to retry when the event is already processing", async () => {
        const processingEvent = createEventRecord({
            processingStatus: "PROCESSING",
            attempts: 1
        });

        const duplicateError = new Error("Duplicate event");
        duplicateError.code = 11000;

        trackingEventCreateMock.mockRejectedValue(duplicateError);
        trackingEventFindOneMock.mockResolvedValue(processingEvent);

        const result = await processCarrierTrackingEvent(validPayload());

        expect(result.httpStatus).toBe(503);
        expect(result.body.success).toBe(false);
        expect(result.body.message).toMatch(/retry later/i);
        expect(shipmentFindOneMock).not.toHaveBeenCalled();
    });

    test("should retry a previously failed event", async () => {
        const failedEvent = createEventRecord({
            processingStatus: "FAILED",
            attempts: 1,
            lastError: "Previous processing failed"
        });

        const duplicateError = new Error("Duplicate event");
        duplicateError.code = 11000;

        trackingEventCreateMock.mockRejectedValue(duplicateError);
        trackingEventFindOneMock.mockResolvedValue(failedEvent);

        shipmentFindOneMock.mockResolvedValue({
            _id: shipmentId,
            carrierCode: "MOCK_EXPRESS",
            trackingNumber: "TRACK-TEST-001",
            status: "PENDING"
        });

        const result = await processCarrierTrackingEvent(validPayload());

        expect(result.httpStatus).toBe(200);
        expect(result.body.success).toBe(true);
        expect(failedEvent.processingStatus).toBe("PROCESSED");
        expect(failedEvent.attempts).toBe(2);
        expect(failedEvent.lastError).toBeNull();
        expect(updateShipmentStatusMock).toHaveBeenCalledWith(
            shipmentId,
            "PICKED_UP"
        );
    });
});
