import "dotenv/config";

import {
    ReceiveMessageCommand,
    DeleteMessageCommand
} from "@aws-sdk/client-sqs";
import { performance } from "node:perf_hooks";

import sqsClient from "../config/sqs.js";
import connectDB from "../config/db.js";
import {
    processCarrierTrackingEvent
} from "../services/webhookService.js";
import log from "../utils/logger.js";

const QUEUE_URL = process.env.SQS_QUEUE_URL;
const WAIT_TIME_SECONDS = 20;
const VISIBILITY_TIMEOUT_SECONDS = 60;

const receiveMessages = async () => {
    const response = await sqsClient.send(
        new ReceiveMessageCommand({
            QueueUrl: QUEUE_URL,
            MaxNumberOfMessages: 1,
            WaitTimeSeconds: WAIT_TIME_SECONDS,
            VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
            AttributeNames: ["ApproximateReceiveCount"]
        })
    );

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

// Exported so Jest can test message processing independently.
export const processMessage = async (message) => {
    const startedAt = performance.now();

    const attempt = Number(
        message.Attributes?.ApproximateReceiveCount || 1
    );

    let event;

    try {
        event = JSON.parse(message.Body);
    } catch {
        await deleteMessage(message);

        log("warn", "Invalid SQS message rejected", {
            messageId: message.MessageId,
            attempt,
            outcome: "REJECTED",
            error: {
                message: "Invalid JSON message body"
            }
        });

        return;
    }

    const eventInfo = {
        correlationId: event?.correlationId,
        eventId: event?.eventId,
        eventName: event?.eventType,
        orderId: event?.orderId,
        shipmentId: event?.shipmentId,
        messageId: message.MessageId,
        attempt
    };

    log("info", "Carrier tracking message received", {
        ...eventInfo,
        outcome: "RECEIVED"
    });

    try {
        const result = await processCarrierTrackingEvent(event);

        if (result.httpStatus === 200) {
            if (result.body.applied === true) {
                try {
                    await notifyRealtimeBackend(
                        result.body.eventId,
                        result.body.shipmentId
                    );
                } catch (error) {
                    log("error", "Realtime notification failed", {
                        ...eventInfo,
                        error: {
                            name: error.name,
                            message: error.message
                        }
                    });
                }
            }

            await deleteMessage(message);

            const outcome = result.body.ignored
                ? "IGNORED"
                : result.body.duplicate
                    ? "DUPLICATE"
                    : "PROCESSED";

            log("info", "Carrier tracking message handled", {
                ...eventInfo,
                durationMs: Number(
                    (performance.now() - startedAt).toFixed(2)
                ),
                outcome
            });

            return;
        }

        if (result.httpStatus === 400) {
            await deleteMessage(message);

            log("warn", "Carrier tracking message rejected", {
                ...eventInfo,
                durationMs: Number(
                    (performance.now() - startedAt).toFixed(2)
                ),
                outcome: "REJECTED",
                reason: result.body.message
            });

            return;
        }

        if (result.httpStatus >= 500) {
            throw new Error(
                `Temporary processing error: ${result.body.message}`
            );
        }

        if (result.httpStatus >= 400) {
            await deleteMessage(message);

            log("warn", "Carrier tracking message permanently rejected", {
                ...eventInfo,
                durationMs: Number(
                    (performance.now() - startedAt).toFixed(2)
                ),
                outcome: "REJECTED",
                reason: result.body.message
            });

            return;
        }

        throw new Error(
            `Unexpected processing response: ${result.httpStatus}`
        );

    } catch (error) {
        // Do not delete the message. SQS must retry it.
        log("error", "Carrier tracking message processing failed", {
            ...eventInfo,
            durationMs: Number(
                (performance.now() - startedAt).toFixed(2)
            ),
            outcome: "RETRY",
            error: {
                name: error.name,
                message: error.message
            }
        });
    }
};

const startWorker = async () => {
    if (!QUEUE_URL) {
        throw new Error("SQS_QUEUE_URL is not configured");
    }

    await connectDB();

    log("info", "Carrier tracking worker started", {
        outcome: "WORKER_STARTED"
    });

    while (true) {
        try {
            const messages = await receiveMessages();

            for (const message of messages) {
                await processMessage(message);
            }
        } catch (error) {
            log("error", "Carrier tracking worker polling failed", {
                outcome: "POLLING_ERROR",
                error: {
                    name: error.name,
                    message: error.message
                }
            });

            await new Promise(resolve =>
                setTimeout(resolve, 5000)
            );
        }
    }
};

if (process.env.NODE_ENV !== "test") {
    startWorker().catch(error => {
        log("error", "Carrier tracking worker startup failed", {
            outcome: "STARTUP_FAILED",
            error: {
                name: error.name,
                message: error.message
            }
        });

        process.exit(1);
    });
}