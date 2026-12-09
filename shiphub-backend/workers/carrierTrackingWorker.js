import "dotenv/config";

import {
    ReceiveMessageCommand,
    DeleteMessageCommand
} from "@aws-sdk/client-sqs";

import sqsClient from "../config/sqs.js";
import connectDB from "../config/db.js";
import {
    processCarrierTrackingEvent
} from "../services/webhookService.js";

const QUEUE_URL = process.env.SQS_QUEUE_URL;
const WAIT_TIME_SECONDS = 20;
const VISIBILITY_TIMEOUT_SECONDS = 60;

const receiveMessages = async () => {
    const command = new ReceiveMessageCommand({
        QueueUrl: QUEUE_URL,
        MaxNumberOfMessages: 1,
        WaitTimeSeconds: WAIT_TIME_SECONDS,
        VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
        AttributeNames: ["ApproximateReceiveCount"]
    });

    const response = await sqsClient.send(command);

    return response.Messages || [];
};

const deleteMessage = async (message) => {
    await sqsClient.send(
        new DeleteMessageCommand({
            QueueUrl: QUEUE_URL,
            ReceiptHandle: message.ReceiptHandle
        })
    );
};
const notifyRealtimeBackend = async (eventId, shipmentId) => {
    const backendUrl = process.env.REALTIME_BACKEND_URL;
    const secret = process.env.REALTIME_INTERNAL_SECRET;

    if (!backendUrl || !secret) {
        throw new Error("Realtime backend configuration is missing");
    }

    const response = await fetch(
        `${backendUrl}/internal/realtime/shipment-status`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-realtime-secret": secret
            },
            body: JSON.stringify({ eventId, shipmentId }),
            signal: AbortSignal.timeout(5000)
        }
    );

    if (!response.ok) {
        throw new Error(
            `Realtime notification returned HTTP ${response.status}`
        );
    }
};
const logEvent = (details) => {
    console.log(JSON.stringify({
        service: "carrier-tracking-worker",
        timestamp: new Date().toISOString(),
        ...details
    }));
};

// Exported so Jest can test message processing independently.
export const processMessage = async (message) => {
    const attempt = Number(
        message.Attributes?.ApproximateReceiveCount || 1
    );

    let event;

    // Invalid JSON is a permanent failure.
    try {
        event = JSON.parse(message.Body);
    } catch {
        await deleteMessage(message);

        logEvent({
            messageId: message.MessageId,
            attempt,
            outcome: "REJECTED",
            error: "Invalid JSON message body"
        });

        return;
    }

    const eventInfo = {
        eventId: event?.eventId || null,
        shipmentId: event?.shipmentId || null,
        messageId: message.MessageId,
        attempt
    };

    logEvent({
        ...eventInfo,
        outcome: "RECEIVED"
    });

    try {
        const result = await processCarrierTrackingEvent(event);

        // Success, duplicate, or ignored event.
        if (result.httpStatus === 200) {
            if (result.body.applied === true) {
                try {
                    await notifyRealtimeBackend(
                        result.body.eventId,
                        result.body.shipmentId
                    );
                } catch (error) {
                    logEvent({
                        ...eventInfo,
                        outcome: "REALTIME_NOTIFICATION_FAILED",
                        error: error.message
                    });
                }
            }

            // Delete the SQS message even if realtime notification fails.
            await deleteMessage(message);

            const outcome = result.body.ignored
                ? "IGNORED"
                : result.body.duplicate
                    ? "DUPLICATE"
                    : "PROCESSED";

            logEvent({
                ...eventInfo,
                outcome
            });

            return;
        }

        // Permanent failure: acknowledge and remove the message.
        if (result.httpStatus === 400) {
            await deleteMessage(message);

            logEvent({
                ...eventInfo,
                outcome: "REJECTED",
                reason: result.body.message
            });

            return;
        }

        // Temporary failure: do not delete.
        // SQS will make the message visible again.
        if (result.httpStatus >= 500) {
            throw new Error(
                `Temporary processing error: ${result.body.message}`
            );
        }

        // Other 4xx responses are treated as permanent failures.
        if (result.httpStatus >= 400) {
            await deleteMessage(message);

            logEvent({
                ...eventInfo,
                outcome: "REJECTED",
                reason: result.body.message
            });

            return;
        }

        throw new Error(
            `Unexpected processing response: ${result.httpStatus}`
        );

    } catch (error) {
        // No DeleteMessageCommand here.
        // SQS will retry this message.
        logEvent({
            ...eventInfo,
            outcome: "RETRY",
            error: error.message
        });
    }
};

const startWorker = async () => {
    if (!QUEUE_URL) {
        throw new Error("SQS_QUEUE_URL is not configured");
    }

    await connectDB();

    logEvent({
        outcome: "WORKER_STARTED"
    });

    while (true) {
        try {
            const messages = await receiveMessages();

            for (const message of messages) {
                await processMessage(message);
            }
        } catch (error) {
            logEvent({
                outcome: "POLLING_ERROR",
                error: error.message
            });

            await new Promise(resolve =>
                setTimeout(resolve, 5000)
            );
        }
    }
};

// Do not start the infinite polling loop during Jest tests.
if (process.env.NODE_ENV !== "test") {
    startWorker().catch(error => {
        console.error(
            "Worker startup failed:",
            error.message
        );

        process.exit(1);
    });
}
