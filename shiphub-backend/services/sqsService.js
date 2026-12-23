import { SendMessageCommand } from "@aws-sdk/client-sqs";
import { performance } from "node:perf_hooks";
import { context, propagation } from "@opentelemetry/api";

import sqsClient from "../config/sqs.js";
import log from "../utils/logger.js";

export const sendCarrierTrackingEvent = async (
    event,
    correlationId
) => {
    const startedAt = performance.now();

    if (!process.env.SQS_QUEUE_URL) {
        throw new Error("SQS_QUEUE_URL is not configured");
    }

    const eventWithCorrelationId = {
        ...event,
        correlationId
    };

    const traceContext = {};
    propagation.inject(context.active(), traceContext);

    const messageAttributes = {};

    for (const [key, value] of Object.entries(traceContext)) {
        messageAttributes[key] = {
            DataType: "String",
            StringValue: value
        };
    }

    const command = new SendMessageCommand({
        QueueUrl: process.env.SQS_QUEUE_URL,
        MessageBody: JSON.stringify(eventWithCorrelationId),
        MessageAttributes: messageAttributes
    });

    const response = await sqsClient.send(command);

    log("info", "Carrier tracking event published to SQS", {
        correlationId,
        eventId: event.eventId,
        eventName: event.eventType,
        shipmentId: event.shipmentId,
        messageId: response.MessageId,
        durationMs: Number(
            (performance.now() - startedAt).toFixed(2)
        ),
        outcome: "PUBLISHED"
    });

    return {
        messageId: response.MessageId
    };
};