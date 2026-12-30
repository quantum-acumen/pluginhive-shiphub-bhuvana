import {
    S3Client,
    PutObjectCommand,
    GetObjectCommand,
    HeadObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import writeLog from "../utils/logger.js";
const bucketName = process.env.S3_BUCKET_NAME;
const endpoint = process.env.S3_ENDPOINT;
const publicEndpoint = process.env.S3_PUBLIC_ENDPOINT;

const createS3Client = (clientEndpoint) => new S3Client({
    region:
        process.env.S3_REGION ||
        process.env.AWS_REGION ||
        "ap-south-2",
    ...(clientEndpoint
        ? {
            endpoint: clientEndpoint,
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

const s3Client = createS3Client(endpoint);
// LocalStack's Docker hostname works for backend requests but not in URLs
// opened by the user's browser. Sign downloads against the browser-facing URL.
const signedUrlClient = publicEndpoint
    ? createS3Client(publicEndpoint)
    : s3Client;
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

export const pdfExists = async (key) => {
    if (!bucketName) {
        throw new Error("S3_BUCKET_NAME is not configured");
    }

    if (!key) return false;

    try {
        await s3Client.send(new HeadObjectCommand({
            Bucket: bucketName,
            Key: key
        }));
        return true;
    } catch (error) {
        if (
            ["NotFound", "NoSuchKey", "NoSuchBucket"].includes(error.name) ||
            error.$metadata?.httpStatusCode === 404
        ) {
            return false;
        }
        throw error;
    }
};

export const createSignedPdfUrl = async (key) => {
    if (!bucketName) {
        throw new Error("S3_BUCKET_NAME is not configured");
    }

    if (!key) {
        throw new Error("S3 object key is missing");
    }

    if (!(await pdfExists(key))) {
        throw new Error("Stored PDF file is missing from S3 storage");
    }

    const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: key,
        ResponseContentType: "application/pdf"
    });

    return getSignedUrl(signedUrlClient, command, {
        expiresIn: 300
    });
};
