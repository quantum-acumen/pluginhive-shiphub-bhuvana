import {
    ReceiveMessageCommand,
    DeleteMessageCommand
} from "@aws-sdk/client-sqs";

import { performance } from "node:perf_hooks";
import sqsClient from "../config/sqs.js";
import ReceivedEvent from "../models/receivedEvent.js";
import log from "../utils/logger.js";

const QUEUE_URL = process.env.ORDER_TO_TRACKING_QUEUE_URL;

const processEvent = async (event) => {
    const startedAt = performance.now();

    if (
        !event?.eventId ||
        event.eventName !== "OrderReadyForShipment" ||
        event.version !== 1 ||
        !event.correlationId ||
        !event.data
    ) {
        throw new Error("Invalid event contract");
    }

    const eventInfo = {
        correlationId: event.correlationId,
        eventId: event.eventId,
        eventName: event.eventName,
        orderId: event.data.orderId
    };

    try {
        await ReceivedEvent.create({
            eventId: event.eventId,
            eventName: event.eventName,
            version: event.version,
            correlationId: event.correlationId,
            occurredAt: event.occurredAt,
            data: event.data
        });

        log("info", "Order event processed", {
            ...eventInfo,
            durationMs: Number(
                (performance.now() - startedAt).toFixed(2)
            ),
            outcome: "PROCESSED"
        });
    } catch (error) {
        if (error.code === 11000) {
            log("info", "Duplicate order event ignored", {
                ...eventInfo,
                durationMs: Number(
                    (performance.now() - startedAt).toFixed(2)
                ),
                outcome: "DUPLICATE"
            });
            return;
        }

        throw error;
    }
};

export const startOrderEventWorker = async () => {
    if (!QUEUE_URL) {
        log("error", "Order event queue URL is missing", {
            outcome: "FAILED"
        });
        return;
    }

    log("info", "Order event consumer started", {
        region: process.env.AWS_REGION || "ap-south-2",
        outcome: "STARTED"
    });

    while (true) {
        try {
            const response = await sqsClient.send(
                new ReceiveMessageCommand({
                    QueueUrl: QUEUE_URL,
                    MaxNumberOfMessages: 5,
                    WaitTimeSeconds: 20,
                    VisibilityTimeout: Number(
                        process.env.SQS_VISIBILITY_TIMEOUT_SECONDS || 60
                    )
                })
            );

            const messages = response.Messages || [];

            if (messages.length > 0) {
                log("info", "SQS messages received", {
                    messageCount: messages.length,
                    outcome: "RECEIVED"
                });
            }

            for (const message of messages) {
                let event;

                try {
                    event = JSON.parse(message.Body);

                    await processEvent(event);

                    await sqsClient.send(
                        new DeleteMessageCommand({
                            QueueUrl: QUEUE_URL,
                            ReceiptHandle: message.ReceiptHandle
                        })
                    );
                } catch (error) {
                    log("error", "Order event processing failed", {
                        correlationId: event?.correlationId,
                        eventId: event?.eventId,
                        eventName: event?.eventName,
                        orderId: event?.data?.orderId,
                        error: error.message,
                        outcome: "RETRY"
                    });

                    // Do not delete failed messages.
                    // SQS can retry them after the visibility timeout.
                }
            }
        } catch (error) {
            log("error", "SQS polling failed", {
                error: error.message,
                outcome: "RETRY"
            });

            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
};
