
import {
    ReceiveMessageCommand,
    DeleteMessageCommand
} from "@aws-sdk/client-sqs";

import sqsClient from "../config/sqs.js";
import ReceivedEvent from "../models/receivedEvent.js";

const QUEUE_URL = process.env.ORDER_TO_TRACKING_QUEUE_URL;

const processEvent = async (event) => {
    if (
        !event.eventId ||
        event.eventName !== "OrderReadyForShipment" ||
        event.version !== 1 ||
        !event.correlationId ||
        !event.data
    ) {
        throw new Error("Invalid event contract");
    }

    try {
        await ReceivedEvent.create({
            eventId: event.eventId,
            eventName: event.eventName,
            version: event.version,
            correlationId: event.correlationId,
            occurredAt: event.occurredAt,
            data: event.data
        });
    } catch (error) {
        if (error.code === 11000) {
            console.log("Duplicate event ignored:", event.eventId);
            return;
        }

        throw error;
    }

    console.log(JSON.stringify({
        service: "tracking-service",
        message: "Order event received",
        eventId: event.eventId,
        correlationId: event.correlationId
    }));
};

export const startOrderEventWorker = async () => {
    if (!QUEUE_URL) {
        console.error("ORDER_TO_TRACKING_QUEUE_URL is missing");
        return;
    }

    console.log("Order event consumer started");
        console.log(JSON.stringify({
        service: "tracking-service",
        message: "SQS worker configuration",
        queueUrl: QUEUE_URL,
        endpoint: process.env.SQS_ENDPOINT,
        region: process.env.AWS_REGION || "ap-south-2"
    }));
    while (true) {
        try {
            console.log("Tracking worker: polling SQS...");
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
            console.log(
                "Tracking worker: SQS poll completed. Messages:",
                response.Messages?.length || 0
            );

            for (const message of response.Messages || []) {
                try {
                    const event = JSON.parse(message.Body);
                    await processEvent(event);

                    await sqsClient.send(
                        new DeleteMessageCommand({
                            QueueUrl: QUEUE_URL,
                            ReceiptHandle: message.ReceiptHandle
                        })
                    );
                } catch (error) {
                    console.error(
                        "Event processing failed:",
                        error.message
                    );
                }
            }
        } catch (error) {
            console.error("SQS polling failed:", error.message);
            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
};
