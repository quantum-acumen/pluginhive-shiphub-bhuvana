
import { SQSClient } from "@aws-sdk/client-sqs";

const endpoint = process.env.SQS_ENDPOINT;

const sqsClient = new SQSClient({
    region: process.env.AWS_REGION || "ap-south-2",

    ...(endpoint
        ? {
            endpoint,
            credentials: {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID || "test",
                secretAccessKey:
                    process.env.AWS_SECRET_ACCESS_KEY || "test"
            }
        }
        : {})
});

export default sqsClient;

