
import {
    SendMessageCommand
} from "@aws-sdk/client-sqs";

import sqsClient from "../config/sqs.js";

export const sendCarrierTrackingEvent = async (event) => {
    if (!process.env.SQS_QUEUE_URL) {
        throw new Error("SQS_QUEUE_URL is not configured");
    }

    const command = new SendMessageCommand({
        QueueUrl: process.env.SQS_QUEUE_URL,
        MessageBody: JSON.stringify(event)
    });

    const response = await sqsClient.send(command);

    return {
        messageId: response.MessageId
    };
};
