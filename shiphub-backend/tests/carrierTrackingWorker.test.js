import {
    jest,
    describe,
    test,
    expect,
    beforeEach,
    afterEach
} from "@jest/globals";

const sqsSendMock = jest.fn();

jest.unstable_mockModule("@aws-sdk/client-sqs", () => ({
    ReceiveMessageCommand: class {
        constructor(input) {
            this.input = input;
        }
    },
    DeleteMessageCommand: class {
        constructor(input) {
            this.input = input;
        }
    }
}));

jest.unstable_mockModule("../config/sqs.js", () => ({
    default: { send: sqsSendMock }
}));

jest.unstable_mockModule("@aws-sdk/client-sqs", () => ({
    ReceiveMessageCommand: class {
        constructor(input) {
            this.input = input;
        }
    },
    DeleteMessageCommand: class {
        constructor(input) {
            this.input = input;
        }
    },
    GetQueueAttributesCommand: class {
        constructor(input) {
            this.input = input;
        }
    }
}));
const { processMessage } = await import(
    "../workers/carrierTrackingWorker.js"
);

const validEvent = {
    eventId: "EVENT-TEST-001",
    carrierCode: "MOCK_EXPRESS",
    shipmentId: "507f1f77bcf86cd799439011",
    trackingNumber: "TRACK-TEST-001",
    eventType: "PICKED_UP",
    timestamp: "2026-12-07T10:00:00.000Z"
};

const makeMessage = (overrides = {}) => ({
    MessageId: "SQS-MESSAGE-001",
    ReceiptHandle: "receipt-handle-001",
    Body: JSON.stringify(validEvent),
    Attributes: {
        ApproximateReceiveCount: "1"
    },
    ...overrides
});

describe("Carrier tracking SQS worker tests", () => {
    let consoleLogSpy;
    let fetchMock;

    beforeEach(() => {
        jest.clearAllMocks();
        process.env.REALTIME_BACKEND_URL = "http://order-service.test";
        process.env.REALTIME_INTERNAL_SECRET = "test-internal-secret";
        fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({ success: true })
        });

        consoleLogSpy = jest
            .spyOn(console, "log")
            .mockImplementation(() => {});
    });

    afterEach(() => {
        consoleLogSpy.mockRestore();
        fetchMock.mockRestore();
    });

    test("should delete a successfully processed message", async () => {
        await processMessage(makeMessage());

        expect(fetchMock).toHaveBeenCalledWith(
            "http://order-service.test/internal/orders/shipment-status-changed",
            expect.objectContaining({
                method: "POST",
                body: JSON.stringify({
                    eventId: validEvent.eventId,
                    eventName: "ShipmentStatusChanged",
                    version: 1,
                    correlationId: undefined,
                    occurredAt: validEvent.timestamp,
                    data: {
                        shipmentId: validEvent.shipmentId,
                        carrierCode: validEvent.carrierCode,
                        trackingNumber: validEvent.trackingNumber,
                        shipmentStatus: validEvent.eventType
                    }
                })
            })
        );
        expect(sqsSendMock).toHaveBeenCalledTimes(1);
        expect(sqsSendMock.mock.calls[0][0].input).toEqual({
            QueueUrl: process.env.SQS_QUEUE_URL,
            ReceiptHandle: "receipt-handle-001"
        });
    });

    test("should delete a duplicate message", async () => {
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ success: true, duplicate: true })
        });

        await processMessage(makeMessage());

        expect(sqsSendMock).toHaveBeenCalledTimes(1);
    });

    test("should delete an ignored event message", async () => {
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ success: true, ignored: true })
        });

        await processMessage(makeMessage());

        expect(sqsSendMock).toHaveBeenCalledTimes(1);
    });

    test("should delete a permanently rejected message", async () => {
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 400,
            json: async () => ({
                success: false,
                permanent: true,
                message: "Shipment not found"
            })
        });

        await processMessage(makeMessage());

        expect(sqsSendMock).toHaveBeenCalledTimes(1);
    });

    test("should not delete a message when processing returns 503", async () => {
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 503,
            json: async () => ({
                success: false,
                message: "Database temporarily unavailable"
            })
        });

        await processMessage(makeMessage());

        expect(sqsSendMock).not.toHaveBeenCalled();
    });

    test("should not delete a message when processing throws an error", async () => {
        fetchMock.mockRejectedValue(
            new Error("Database connection failed")
        );

        await processMessage(makeMessage());

        expect(sqsSendMock).not.toHaveBeenCalled();
    });

    test("should delete a message containing invalid JSON", async () => {
        await processMessage(
            makeMessage({ Body: "{invalid-json" })
        );

        expect(fetchMock).not.toHaveBeenCalled();
        expect(sqsSendMock).toHaveBeenCalledTimes(1);
    });

    test("should use the SQS receive count as the processing attempt", async () => {
        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ success: true })
        });

        await processMessage(
            makeMessage({
                Attributes: {
                    ApproximateReceiveCount: "3"
                }
            })
        );

        const logMessages = consoleLogSpy.mock.calls.map(
            call => JSON.parse(call[0])
        );

        expect(logMessages[0].attempt).toBe(3);
    });
});
