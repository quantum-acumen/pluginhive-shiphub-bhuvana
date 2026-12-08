import sqsClient from "../config/sqs.js";
import { GetQueueAttributesCommand } from "@aws-sdk/client-sqs";

const command = new GetQueueAttributesCommand({
    QueueUrl: process.env.SQS_QUEUE_URL,
    AttributeNames: ["QueueArn"]
});

try {
    const response = await sqsClient.send(command);

    console.log("Successfully connected to AWS SQS!");
    console.log("Queue ARN:", response.Attributes.QueueArn);
} catch (error) {
    console.error("SQS connection failed:", error.message);
}