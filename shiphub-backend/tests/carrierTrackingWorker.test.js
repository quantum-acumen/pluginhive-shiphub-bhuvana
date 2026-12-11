import {
    jest,
    describe,
    test,
    expect,
    beforeEach,
    afterEach
} from "@jest/globals";

const sqsSendMock = jest.fn();
const connectDBMock = jest.fn();
const processCarrierTrackingEventMock = jest.fn();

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

jest.unstable_mockModule("../config/db.js", () => ({
    default: connectDBMock
}));

jest.unstable_mockModule("../services/webhookService.js", () => ({
    processCarrierTrackingEvent: processCarrierTrackingEventMock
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

    beforeEach(() => {
        jest.clearAllMocks();

        consoleLogSpy = jest
            .spyOn(console, "log")
            .mockImplementation(() => {});
    });

    afterEach(() => {
        consoleLogSpy.mockRestore();
    });

    test("should delete a successfully processed message", async () => {
        processCarrierTrackingEventMock.mockResolvedValue({
            httpStatus: 200,
            body: { success: true, duplicate: false }
        });

        await processMessage(makeMessage());

        expect(processCarrierTrackingEventMock).toHaveBeenCalledWith(
            validEvent
        );
        expect(sqsSendMock).toHaveBeenCalledTimes(1);
        expect(sqsSendMock.mock.calls[0][0].input).toEqual({
            QueueUrl: process.env.SQS_QUEUE_URL,
            ReceiptHandle: "receipt-handle-001"
        });
    });

    test("should delete a duplicate message", async () => {
        processCarrierTrackingEventMock.mockResolvedValue({
            httpStatus: 200,
            body: { success: true, duplicate: true }
        });

        await processMessage(makeMessage());

        expect(sqsSendMock).toHaveBeenCalledTimes(1);
    });

    test("should delete an ignored event message", async () => {
        processCarrierTrackingEventMock.mockResolvedValue({
            httpStatus: 200,
            body: { success: true, ignored: true }
        });

        await processMessage(makeMessage());

        expect(sqsSendMock).toHaveBeenCalledTimes(1);
    });

    test("should delete a permanently rejected message", async () => {
        processCarrierTrackingEventMock.mockResolvedValue({
            httpStatus: 400,
            body: {
                success: false,
                permanent: true,
                message: "Shipment not found"
            }
        });

        await processMessage(makeMessage());

        expect(sqsSendMock).toHaveBeenCalledTimes(1);
    });

    test("should not delete a message when processing returns 503", async () => {
        processCarrierTrackingEventMock.mockResolvedValue({
            httpStatus: 503,
            body: {
                success: false,
                message: "Database temporarily unavailable"
            }
        });

        await processMessage(makeMessage());

        expect(sqsSendMock).not.toHaveBeenCalled();
    });

    test("should not delete a message when processing throws an error", async () => {
        processCarrierTrackingEventMock.mockRejectedValue(
            new Error("Database connection failed")
        );

        await processMessage(makeMessage());

        expect(sqsSendMock).not.toHaveBeenCalled();
    });

    test("should delete a message containing invalid JSON", async () => {
        await processMessage(
            makeMessage({ Body: "{invalid-json" })
        );

        expect(processCarrierTrackingEventMock).not.toHaveBeenCalled();
        expect(sqsSendMock).toHaveBeenCalledTimes(1);
    });

    test("should use the SQS receive count as the processing attempt", async () => {
        processCarrierTrackingEventMock.mockResolvedValue({
            httpStatus: 200,
            body: { success: true }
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
