import {
    S3Client,
    PutObjectCommand,
    GetObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import writeLog from "../utils/logger.js";
const bucketName = process.env.S3_BUCKET_NAME;
const endpoint = process.env.S3_ENDPOINT;

const s3Client = new S3Client({
    region:
        process.env.S3_REGION ||
        process.env.AWS_REGION ||
        "ap-south-2",
    ...(endpoint
        ? {
            endpoint,
            forcePathStyle: true,
            credentials: {
                accessKeyId:
                    process.env.AWS_ACCESS_KEY_ID || "test",
                secretAccessKey:
                    process.env.AWS_SECRET_ACCESS_KEY || "test"
            }
        }
        : {})
});
export const 
uploadPdf = async ({ key, base64Data }) => {
    if (!bucketName) {
        throw new Error("S3_BUCKET_NAME is not configured");
    }

    if (!key || typeof base64Data !== "string") {
        throw new Error("PDF key or data is missing");
    }

    const buffer = Buffer.from(base64Data, "base64");   //decode into bytes
    if (
        buffer.length === 0 ||
        buffer.subarray(0, 5).toString() !== "%PDF-"
    ) {
        throw new Error("Invalid PDF data received");
    }

    await s3Client.send(
        new PutObjectCommand({
            Bucket: bucketName,
            Key: key,
            Body: buffer,
            ContentType: "application/pdf",
            ServerSideEncryption: "AES256"
        })
    );

    writeLog("info", "PDF uploaded to S3", {
        key
    });

    return key;
};

export const createSignedPdfUrl = async (key) => {
    if (!bucketName) {
        throw new Error("S3_BUCKET_NAME is not configured");
    }

    if (!key) {
        throw new Error("S3 object key is missing");
    }

    const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: key,
        ResponseContentType: "application/pdf"
    });

    return getSignedUrl(s3Client, command, {
        expiresIn: 300
    });
};
