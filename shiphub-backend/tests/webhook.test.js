
import {
    jest,
    describe,
    test,
    expect,
    beforeEach
} from "@jest/globals";

const trackingEventCreateMock = jest.fn();
const trackingEventFindOneMock = jest.fn();
const trackingEventFindOneAndUpdateMock = jest.fn();
const trackingEventUpdateOneMock = jest.fn();
const applyCarrierTrackingEventMock = jest.fn();

jest.unstable_mockModule("../models/trackingEvent.js", () => ({
    default: {
        create: trackingEventCreateMock,
        findOne: trackingEventFindOneMock,
        findOneAndUpdate: trackingEventFindOneAndUpdateMock,
        updateOne: trackingEventUpdateOneMock
    }
}));

jest.unstable_mockModule("../services/shipmentService.js", () => ({
    applyCarrierTrackingEvent: applyCarrierTrackingEventMock
}));

const {
    processCarrierTrackingEvent
} = await import("../services/webhookService.js");

const shipmentId = "507f1f77bcf86cd799439011";
const TEST_CLAIM_TOKEN = "worker-claim-token-1";

const validPayload = () => ({
    eventId: "EVENT-TEST-001",
    carrierCode: "MOCK_EXPRESS",
    shipmentId,
    trackingNumber: "TRACK-TEST-001",
    eventType: "PICKED_UP",
    timestamp: "2026-12-07T10:00:00.000Z"
});

const createEventRecord = (overrides = {}) => ({
    eventId: "EVENT-TEST-001",
    processingStatus: "RECEIVED",
    attempts: 1,
    claimToken: TEST_CLAIM_TOKEN,
    ...overrides
});

describe("Carrier webhook processing tests", () => {
    beforeEach(() => {
        jest.clearAllMocks();

        trackingEventCreateMock.mockResolvedValue({});

        trackingEventFindOneAndUpdateMock.mockResolvedValue(
            createEventRecord({
                processingStatus: "PROCESSING"
            })
        );

        trackingEventUpdateOneMock.mockResolvedValue({
            matchedCount: 1,
            modifiedCount: 1
        });

        applyCarrierTrackingEventMock.mockResolvedValue({
            outcome: "APPLIED"
        });
    });

    test("should reject an invalid webhook payload", async () => {
        const result = await processCarrierTrackingEvent({
            eventId: "",
            carrierCode: "MOCK_EXPRESS"
        });

        expect(result.httpStatus).toBe(400);
        expect(result.body.success).toBe(false);
        expect(result.body.failureType).toBe("PERMANENT");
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

    test("should process a valid tracking event successfully", async () => {
        const result = await processCarrierTrackingEvent(validPayload());

        expect(trackingEventCreateMock).toHaveBeenCalled();
        expect(trackingEventFindOneAndUpdateMock).toHaveBeenCalled();

        expect(applyCarrierTrackingEventMock).toHaveBeenCalledWith({
            shipmentId,
            carrierCode: "MOCK_EXPRESS",
            trackingNumber: "TRACK-TEST-001",
            eventId: "EVENT-TEST-001",
            nextStatus: "PICKED_UP"
        });

        expect(result.httpStatus).toBe(200);
        expect(result.body.success).toBe(true);
        expect(result.body.duplicate).toBe(false);

        expect(trackingEventUpdateOneMock).toHaveBeenCalledWith(
            {
                eventId: "EVENT-TEST-001",
                claimToken: TEST_CLAIM_TOKEN,
                processingStatus: "PROCESSING"
            },
            expect.objectContaining({
                $set: expect.objectContaining({
                    processingStatus: "PROCESSED",
                    leaseExpiresAt: null
                }),
                $unset: {
                    claimToken: ""
                }
            })
        );
    });

    test("should not apply an event that was already processed", async () => {
        trackingEventFindOneAndUpdateMock.mockResolvedValue(null);

        trackingEventFindOneMock.mockResolvedValue(
            createEventRecord({
                processingStatus: "PROCESSED",
                claimToken: null
            })
        );

        const result = await processCarrierTrackingEvent(validPayload());

        expect(result.httpStatus).toBe(200);
        expect(result.body.duplicate).toBe(true);
        expect(applyCarrierTrackingEventMock).not.toHaveBeenCalled();
    });

    test("should ask for retry when another worker is processing the event", async () => {
        trackingEventFindOneAndUpdateMock.mockResolvedValue(null);

        trackingEventFindOneMock.mockResolvedValue(
            createEventRecord({
                processingStatus: "PROCESSING"
            })
        );

        const result = await processCarrierTrackingEvent(validPayload());

        expect(result.httpStatus).toBe(503);
        expect(result.body.success).toBe(false);
        expect(result.body.message).toMatch(/retry later/i);
        expect(applyCarrierTrackingEventMock).not.toHaveBeenCalled();
    });

    test("should allow only one worker to claim a simultaneous duplicate event", async () => {
        trackingEventFindOneAndUpdateMock
            .mockResolvedValueOnce(
                createEventRecord({
                    processingStatus: "PROCESSING",
                    claimToken: "worker-A"
                })
            )
            .mockResolvedValueOnce(null);

        trackingEventFindOneMock.mockResolvedValue(
            createEventRecord({
                processingStatus: "PROCESSING",
                claimToken: "worker-A"
            })
        );

        const [firstResult, secondResult] = await Promise.all([
            processCarrierTrackingEvent(validPayload()),
            processCarrierTrackingEvent(validPayload())
        ]);

        expect(firstResult.httpStatus).toBe(200);
        expect(secondResult.httpStatus).toBe(503);

        expect(applyCarrierTrackingEventMock).toHaveBeenCalledTimes(1);
    });

    test("should not allow an old worker to update an event after losing its claim", async () => {
        trackingEventUpdateOneMock.mockResolvedValue({
            matchedCount: 0,
            modifiedCount: 0
        });

        await expect(
            processCarrierTrackingEvent(validPayload())
        ).rejects.toThrow(/lease lost/i);

        expect(trackingEventUpdateOneMock).toHaveBeenCalledTimes(2);

        expect(
            trackingEventUpdateOneMock.mock.calls[0][0]
        ).toEqual({
            eventId: "EVENT-TEST-001",
            claimToken: TEST_CLAIM_TOKEN,
            processingStatus: "PROCESSING"
        });

        expect(
            trackingEventUpdateOneMock.mock.calls[1][0]
        ).toEqual({
            eventId: "EVENT-TEST-001",
            claimToken: TEST_CLAIM_TOKEN,
            processingStatus: "PROCESSING"
        });
    });

    test("should mark an invalid shipment transition as ignored", async () => {
        applyCarrierTrackingEventMock.mockResolvedValue({
            outcome: "INVALID_TRANSITION",
            currentStatus: "DELIVERED",
            nextStatus: "PICKED_UP"
        });

        const result = await processCarrierTrackingEvent(validPayload());

        expect(result.httpStatus).toBe(200);
        expect(result.body.ignored).toBe(true);

        expect(trackingEventUpdateOneMock).toHaveBeenCalledWith(
            {
                eventId: "EVENT-TEST-001",
                claimToken: TEST_CLAIM_TOKEN,
                processingStatus: "PROCESSING"
            },
            expect.objectContaining({
                $set: expect.objectContaining({
                    processingStatus: "IGNORED",
                    failureType: "PERMANENT"
                })
            })
        );
    });

    test("should reject an event for an unknown shipment", async () => {
        applyCarrierTrackingEventMock.mockResolvedValue({
            outcome: "NOT_FOUND"
        });

        const result = await processCarrierTrackingEvent(validPayload());

        expect(result.httpStatus).toBe(400);
        expect(result.body.permanent).toBe(true);

        expect(trackingEventUpdateOneMock).toHaveBeenCalledWith(
            {
                eventId: "EVENT-TEST-001",
                claimToken: TEST_CLAIM_TOKEN,
                processingStatus: "PROCESSING"
            },
            expect.objectContaining({
                $set: expect.objectContaining({
                    processingStatus: "REJECTED",
                    failureType: "PERMANENT"
                })
            })
        );
    });

    test("should mark temporary processing errors as retryable", async () => {
        applyCarrierTrackingEventMock.mockRejectedValue(
            new Error("Database connection failed")
        );

        await expect(
            processCarrierTrackingEvent(validPayload())
        ).rejects.toThrow("Database connection failed");

        expect(trackingEventUpdateOneMock).toHaveBeenCalledWith(
            {
                eventId: "EVENT-TEST-001",
                claimToken: TEST_CLAIM_TOKEN,
                processingStatus: "PROCESSING"
            },
            expect.objectContaining({
                $set: expect.objectContaining({
                    processingStatus: "RETRYABLE",
                    failureType: "TEMPORARY",
                    lastError: "Database connection failed"
                })
            })
        );
    });

    test("should recognize an already-applied event", async () => {
        applyCarrierTrackingEventMock.mockResolvedValue({
            outcome: "DUPLICATE"
        });

        const result = await processCarrierTrackingEvent(validPayload());

        expect(result.httpStatus).toBe(200);
        expect(result.body.duplicate).toBe(true);

        expect(trackingEventUpdateOneMock).toHaveBeenCalledWith(
            {
                eventId: "EVENT-TEST-001",
                claimToken: TEST_CLAIM_TOKEN,
                processingStatus: "PROCESSING"
            },
            expect.objectContaining({
                $set: expect.objectContaining({
                    processingStatus: "PROCESSED"
                })
            })
        );
    });
});
