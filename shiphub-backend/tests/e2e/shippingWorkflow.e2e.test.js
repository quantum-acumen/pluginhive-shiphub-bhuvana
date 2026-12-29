import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
    beforeAll,
    afterAll,
    test,
    expect
} from "@jest/globals";
import {
    S3Client,
    CreateBucketCommand,
    DeleteBucketCommand,
    ListObjectsV2Command,
    DeleteObjectsCommand
} from "@aws-sdk/client-s3";
import {
    SQSClient,
    CreateQueueCommand,
    DeleteQueueCommand,
    SendMessageCommand
} from "@aws-sdk/client-sqs";
import mongoose from "mongoose";
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(currentDir, "../..");
const carrierRoot = path.resolve(backendRoot, "../shiphub-carrier-mock");
const trackingRoot = path.resolve(backendRoot,"../shiphub-tracking");
dotenv.config({ path: path.join(backendRoot, ".env") });

// Always use test databases.
const E2E_PG_USER =
    process.env.CI === "true" ? "postgres" : "shiphub";

process.env.MONGO_URI = "mongodb://127.0.0.1:27017/shiphub_test";
process.env.PG_HOST = "127.0.0.1";
process.env.PG_PORT = "5433";
process.env.PG_DATABASE = "shiphub_test";
process.env.PG_USER = E2E_PG_USER;
process.env.PORT = "3301";
process.env.CARRIER_API_URL = "http://127.0.0.1:4401";
process.env.JWT_SECRET =
    "shiphub-e2e-test-jwt-secret-2026-more-than-32-characters";
process.env.CARRIER_WEBHOOK_SECRET =
    "shiphub-e2e-test-webhook-secret";
process.env.SHIPHUB_WEBHOOK_URL =
    "http://127.0.0.1:3302/webhooks/carrier";

const BACKEND_URL = "http://127.0.0.1:3301";
const CARRIER_URL = "http://127.0.0.1:4401";
const SQS_ENDPOINT =
    process.env.SQS_ENDPOINT || "http://127.0.0.1:4566";

const e2eSqsClient = new SQSClient({
    region: "us-east-1",
    endpoint: SQS_ENDPOINT,
    credentials: {
        accessKeyId: "test",
        secretAccessKey: "test"
    }
});
const e2eS3Client = new S3Client({
    region: "us-east-1",
    endpoint: SQS_ENDPOINT,
    forcePathStyle: true,
    credentials: {
        accessKeyId: "test",
        secretAccessKey: "test"
    }
});

let E2E_S3_BUCKET_NAME;
let E2E_SQS_QUEUE_URL;
let E2E_ORDER_TO_TRACKING_QUEUE_URL;
const { default: postgresPool } =
    await import("../../config/postgres.js");

let backendProcess;
let carrierProcess;
let workerProcess;
let trackingProcess;
let backendLogs = "";
let carrierLogs = "";
let workerLogs = "";
let trackingLogs = "";
let trackingMongoConnection;
const trackingCorrelationIds = [];

const TRACKING_URL = "http://127.0.0.1:3302";
const TRACKING_MONGO_URI =
    "mongodb://127.0.0.1:27017/shiphub_tracking_test";
let sellerIds = [];
let testCarrierId;

let mainSeller;
let noRatesSeller;
let mainOrderId;

const pause = (ms) =>
    new Promise(resolve => setTimeout(resolve, ms));

function startProcess(command, args, cwd, env, serviceName) {
    const child = spawn(command, args, {
        cwd,
        env,
        stdio: ["ignore", "pipe", "pipe"]
    });

    child.stdout.on("data", data => {
        const output = data.toString();

        if (serviceName === "backend") {
            backendLogs += output;
        } else if (serviceName === "worker") {
            workerLogs += output;
        }else if (serviceName === "tracking") {
            trackingLogs += output;
        } else {
            carrierLogs += output;
        }
    });

    child.stderr.on("data", data => {
        const output = data.toString();

        if (serviceName === "backend") {
            backendLogs += output;
        } else if (serviceName === "tracking") {
            trackingLogs += output;
        } else if (serviceName === "worker") {
            workerLogs += output;
        } else {
            carrierLogs += output;
        }
    });

    return child;
}

async function stopProcess(child) {
    if (!child || child.exitCode !== null) {
        return;
    }

    await new Promise(resolve => {
        const forceKill = setTimeout(() => {
            if (child.exitCode === null) {
                child.kill("SIGKILL");
            }

            resolve();
        }, 3000);

        forceKill.unref();

        child.once("exit", () => {
            clearTimeout(forceKill);
            resolve();
        });

        child.kill("SIGTERM");
    });
}

function startCarrier(fail = false) {
    carrierLogs = "";
    console.log(
        "Starting carrier with MOCK_CARRIER_FAIL:",
        String(fail)
    );
    carrierProcess = startProcess(
        process.execPath,
        ["server.js"],
        carrierRoot,
        {
            ...process.env,
            PORT: "4401",
            SHIPHUB_WEBHOOK_URL: `${TRACKING_URL}/webhooks/carrier`,
            MOCK_CARRIER_FAIL: String(fail),
            MOCK_CARRIER_DELAY_MS: "0",
            MOCK_WEBHOOK_RETRY_DELAYS_MS: "0,0,0,0",
            MOCK_FAILURE_ADMIN_TOKEN: "e2e-admin-token"
        },
        "carrier"
    );

    return carrierProcess;
}
function startTracking() {
    trackingLogs = "";

    trackingProcess = startProcess(
        process.execPath,
        ["server.js"],
        trackingRoot,
        {
            ...process.env,
            PORT: "3302",
            MONGO_URI: TRACKING_MONGO_URI,
            ORDER_MONGO_URI: "mongodb://127.0.0.1:27017/shiphub_test",
            SQS_QUEUE_URL: E2E_SQS_QUEUE_URL,
            CARRIER_WEBHOOK_SECRET: process.env.CARRIER_WEBHOOK_SECRET,
            SQS_VISIBILITY_TIMEOUT_SECONDS: "5",
            AWS_REGION: "us-east-1",
            SQS_ENDPOINT,
            AWS_ACCESS_KEY_ID: "test",
            AWS_SECRET_ACCESS_KEY: "test",
            ORDER_TO_TRACKING_QUEUE_URL:
                E2E_ORDER_TO_TRACKING_QUEUE_URL
        },
        "tracking"
    );

    return trackingProcess;
}
async function restartTracking() {
    await stopProcess(trackingProcess);

    startTracking();

    await waitForReady(
        `${TRACKING_URL}/health`,
        trackingProcess,
        () => trackingLogs
    );
}
async function waitForReady(url, child, logsGetter) {
    for (let attempt = 0; attempt < 60; attempt++) {
        if (child?.exitCode !== null) {
            throw new Error(
                `Service exited before becoming ready.\n${logsGetter()}`
            );
        }

        try {
            const response = await fetch(url);

            if (response.ok) {
                return;
            }
        } catch {
            // The service may still be starting.
        }

        await pause(500);
    }

    throw new Error(
        `Service did not become ready: ${url}\n${logsGetter()}`
    );
}

async function restartCarrier(fail = false) {
    await stopProcess(carrierProcess);

    startCarrier(fail);

    await waitForReady(
        `${CARRIER_URL}/health`,
        carrierProcess,
        () => carrierLogs
    );
}

async function setCarrierFailure(
    carrierCode,
    mode,
    statusCode = 503
) {
    const response = await fetch(
        `${CARRIER_URL}/admin/failure-injection`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-admin-token": "e2e-admin-token"
            },
            body: JSON.stringify({
                carrierCode,
                mode,
                statusCode
            })
        }
    );

    const body = await response.json();

    if (!response.ok || !body.success) {
        throw new Error(
            `Failed to configure carrier failure: ${JSON.stringify(body)}`
        );
    }

    return body;
}
async function graphql(
    token,
    query,
    variables = {},
    correlationId
) {
    const response = await fetch(`${BACKEND_URL}/graphql`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...(correlationId
                ? { "x-correlation-id": correlationId }
                : {})
        },
        body: JSON.stringify({
            query,
            variables
        })
    });

    return response.json();
}
async function registerAndLogin(label) {
    const unique = randomUUID().replaceAll("-", "").slice(0, 12);

    const email = `e2e-${unique}@example.test`;

    const registration = await fetch(`${BACKEND_URL}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            seller_code: `E2E-${unique}`,
            name: `E2E ${label}`,
            contact_email: email,
            password: "E2E-Strong-Password-2026!",
            city: "Bengaluru",
            pickup_pincode: "560001"
        })
    });

    const registrationBody = await registration.json();

    if (!registration.ok) {
        throw new Error(
            `Seller registration failed: ${JSON.stringify(registrationBody)}`
        );
    }

    const sellerResult = await postgresPool.query(
        "SELECT id FROM sellers WHERE contact_email = $1",
        [email]
    );

    const sellerId = Number(sellerResult.rows[0].id);
    sellerIds.push(sellerId);

    const login = await fetch(`${BACKEND_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            contact_email: email,
            password: "E2E-Strong-Password-2026!"
        })
    });

    const loginBody = await login.json();

    if (!login.ok || !loginBody.data?.token) {
        throw new Error(
            `Seller login failed: ${JSON.stringify(loginBody)}`
        );
    }

    return {
        id: sellerId,
        token: loginBody.data.token
    };
}

async function createOrder(token, idempotencyKey, postalCode = "600001") {
    return graphql(
        token,
        `
        mutation CreateOrder(
            $customer: String!
            $product: String!
            $idempotencyKey: String!
            $shippingAddress: ShippingAddressInput!
            $packageDetails: PackageDetailsInput!
        ) {
            createOrder(
                customer: $customer
                product: $product
                idempotencyKey: $idempotencyKey
                shippingAddress: $shippingAddress
                packageDetails: $packageDetails
            ) {
                id
                customer
                product
                status
            }
        }
        `,
        {
            customer: "E2E Customer",
            product: "E2E Shipping Product",
            idempotencyKey,
            shippingAddress: {
                street: "10 Test Street",
                city: "Chennai",
                state: "Tamil Nadu",
                postalCode,
                country: "India"
            },
            packageDetails: {
                weightKg: 1,
                lengthCm: 20,
                widthCm: 15,
                heightCm: 10
            }
        }
    );
}

async function getShipment(token, orderId) {
    return graphql(
        token,
        `
        query GetShipment($orderId: ID!) {
            shipment(orderId: $orderId) {
                id
                orderId
                trackingNumber
                status
                manifestId
            }
        }
        `,
        { orderId }
    );
}

async function getDashboardOrders(token) {
    const response = await fetch(
        `${BACKEND_URL}/dashboard/orders`,
        {
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    return {
        status: response.status,
        body: await response.json()
    };
}

async function waitForDashboardOrder(token, orderId) {
    const deadline = Date.now() + 30000;

    while (Date.now() < deadline) {
        const result = await getDashboardOrders(token);

        const order = result.body.data?.find(
            item => item.orderId === orderId
        );

        if (order) {
            return order;
        }

        await pause(500);
    }

    throw new Error(
        `Order projection not created: ${orderId}\n` +
        `Tracking logs:\n${trackingLogs}`
    );
}

async function createE2EQueue() {
    for (let attempt = 0; attempt < 30; attempt++) {
        try {
            const result = await e2eSqsClient.send(
                new CreateQueueCommand({
                    QueueName: `shiphub-e2e-${randomUUID()}`
                })
            );

            if (!result.QueueUrl) {
                throw new Error("LocalStack returned no queue URL");
            }

            return result.QueueUrl;
        } catch (error) {
            if (attempt === 29) {
                throw error;
            }

            await pause(1000);
        }
    }
}
async function waitForTrackingEvent(correlationId) {
    const collection =
        trackingMongoConnection.collection("receivedevents");

    const deadline = Date.now() + 30000;

    while (Date.now() < deadline) {
        const event = await collection.findOne({
            correlationId
        });

        if (event) {
            return event;
        }

        await pause(500);
    }

    throw new Error(
        `Tracking event not received for correlation ID: ${correlationId}\n` +
        `Tracking logs:\n${trackingLogs}`
    );
}
beforeAll(async () => {
    // Verify that E2E tests use isolated test databases.
    if (process.env.PG_DATABASE !== "shiphub_test") {
        throw new Error(
            "E2E tests must use the shiphub_test PostgreSQL database"
        );
    }

    if (!process.env.MONGO_URI.includes("shiphub_test")) {
        throw new Error(
            "E2E tests must use the shiphub_test MongoDB database"
        );
    }

    // Configure LocalStack for this E2E run.
    process.env.AWS_REGION = "us-east-1";
    process.env.SQS_ENDPOINT = SQS_ENDPOINT;
    process.env.AWS_ACCESS_KEY_ID = "test";
    process.env.AWS_SECRET_ACCESS_KEY = "test";
    // Use a separate LocalStack bucket for E2E PDF uploads.
    process.env.S3_REGION = "us-east-1";
    process.env.S3_ENDPOINT = SQS_ENDPOINT;

    E2E_S3_BUCKET_NAME =
        `shiphub-e2e-labels-${randomUUID()}`;

    process.env.S3_BUCKET_NAME = E2E_S3_BUCKET_NAME;

    await e2eS3Client.send(
        new CreateBucketCommand({
            Bucket: E2E_S3_BUCKET_NAME
        })
    );

    console.log(
        "Created isolated E2E S3 bucket:",
        E2E_S3_BUCKET_NAME
    );
    // Create exactly one isolated SQS queue.
    // Create isolated queues for both event flows.
    E2E_SQS_QUEUE_URL = await createE2EQueue();
    E2E_ORDER_TO_TRACKING_QUEUE_URL = await createE2EQueue();
    trackingMongoConnection = await mongoose.createConnection(
        TRACKING_MONGO_URI
    ).asPromise();

    startTracking();

    await waitForReady(
        `${TRACKING_URL}/health`,
        trackingProcess,
        () => trackingLogs
    );
    if (!E2E_SQS_QUEUE_URL || !E2E_ORDER_TO_TRACKING_QUEUE_URL) {
        throw new Error("Failed to create E2E SQS queues");
    }

    // Start exactly one mock carrier.
    startCarrier(false);

    await waitForReady(
        `${CARRIER_URL}/health`,
        carrierProcess,
        () => carrierLogs
    );

    // Start the backend API.
    backendProcess = startProcess(
        process.execPath,
        ["server.js"],
        backendRoot,
        {
            ...process.env,
            PORT: "3301",
            MONGO_URI: "mongodb://127.0.0.1:27017/shiphub_test",
            PG_HOST: "127.0.0.1",
            PG_PORT: "5433",
            PG_DATABASE: "shiphub_test",
            PG_USER: E2E_PG_USER,
            CARRIER_API_URL: CARRIER_URL,
            CARRIER_API_TIMEOUT_MS: "2500",
            AWS_REGION: "us-east-1",
            SQS_ENDPOINT,
            AWS_ACCESS_KEY_ID: "test",
            AWS_SECRET_ACCESS_KEY: "test",
            SQS_QUEUE_URL: E2E_SQS_QUEUE_URL,
            ORDER_TO_TRACKING_QUEUE_URL: E2E_ORDER_TO_TRACKING_QUEUE_URL,
            S3_REGION: "us-east-1",
            S3_ENDPOINT: SQS_ENDPOINT,
            S3_BUCKET_NAME: E2E_S3_BUCKET_NAME,
        },
        "backend"
    );

    // Wait for the backend GraphQL endpoint.
    let ready = false;

    for (let attempt = 0; attempt < 60; attempt++) {
        if (backendProcess.exitCode !== null) {
            throw new Error(
                `Backend startup failed:\n${backendLogs}`
            );
        }

        try {
            const response = await fetch(`${BACKEND_URL}/graphql`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    query: "{ __typename }"
                })
            });

            if (response.ok) {
                ready = true;
                break;
            }
        } catch {
            // Wait for the backend to finish starting.
        }

        await pause(500);
    }

    if (!ready) {
        throw new Error(
            `Backend did not become ready:\n${backendLogs}`
        );
    }

    // Start the isolated carrier tracking worker.
    workerProcess = startProcess(
        process.execPath,
        ["workers/carrierTrackingWorker.js"],
        backendRoot,
        {
            ...process.env,
            NODE_ENV: "development",
            MONGO_URI: "mongodb://127.0.0.1:27017/shiphub_test",
            AWS_REGION: "us-east-1",
            SQS_ENDPOINT,
            AWS_ACCESS_KEY_ID: "test",
            AWS_SECRET_ACCESS_KEY: "test",
            SQS_QUEUE_URL: E2E_SQS_QUEUE_URL,
            ORDER_TO_TRACKING_QUEUE_URL: E2E_ORDER_TO_TRACKING_QUEUE_URL,
            REALTIME_BACKEND_URL: BACKEND_URL,
            REALTIME_INTERNAL_SECRET: process.env.REALTIME_INTERNAL_SECRET,
            WORKER_METRICS_PORT: "9102"
        },
        "worker"
    );

    // Wait until the worker connects and starts polling.
    let workerReady = false;

    for (let attempt = 0; attempt < 60; attempt++) {
        if (workerProcess.exitCode !== null) {
            throw new Error(
                `Worker startup failed:\n${workerLogs}`
            );
        }

        if (workerLogs.includes('"outcome":"WORKER_STARTED"')) {
            workerReady = true;
            break;
        }

        await pause(500);
    }

    if (!workerReady) {
        throw new Error(
            `Worker did not become ready:\n${workerLogs}`
        );
    }

    // Register the two test sellers.
    mainSeller = await registerAndLogin("Main Seller");
    noRatesSeller = await registerAndLogin("No Rates Seller");

    // Create a carrier that is not supported by the mock carrier.
    const carrierCode = `E2E_${randomUUID().slice(0, 8)}`;

    const carrierResult = await postgresPool.query(
        `
        INSERT INTO carriers
            (carrier_code, name, tracking_url_template, is_active)
        VALUES ($1, $2, $3, TRUE)
        RETURNING id
        `,
        [
            carrierCode,
            "E2E Unsupported Carrier",
            "https://example.test/track/{trackingNumber}"
        ]
    );

    testCarrierId = carrierResult.rows[0].id;

    // Assign the unsupported carrier to the second seller.
    await postgresPool.query(
        `
        INSERT INTO seller_carriers
            (seller_id, carrier_id, account_reference, is_enabled, account_number)
        VALUES ($1, $2, $3, TRUE, $4)
        `,
        [
            noRatesSeller.id,
            testCarrierId,
            `E2E-REF-${randomUUID()}`,
            `E2E-ACC-${randomUUID()}`
        ]
    );
});


afterAll(async () => {
    await stopProcess(workerProcess);
    await stopProcess(carrierProcess);
    await stopProcess(backendProcess);
    await stopProcess(trackingProcess);
    try {
        // Remove only MongoDB records belonging to the test sellers.
        const mongoose = (await import("mongoose")).default;

        await mongoose.connect(
            "mongodb://127.0.0.1:27017/shiphub_test"
        );

        const db = mongoose.connection.db;
        if (sellerIds.length > 0) {
            const orders = await db.collection("orders")
                .find({ sellerId: { $in: sellerIds } })
                .toArray();

            const orderIds = orders.map(order => order.id);

            const shipments = orderIds.length
                ? await db.collection("shipments")
                    .find({ orderId: { $in: orderIds } })
                    .toArray()
                : [];

            const shipmentIds = shipments.map(
                shipment => shipment._id.toString()
            );

            const shipmentObjectIds = shipments.map(
                shipment => shipment._id
            );

            if (shipmentIds.length > 0) {
                await db.collection("trackingevents").deleteMany({
                    shipmentId: {
                        $in: [...shipmentIds, ...shipmentObjectIds]
                    }
                });

                await db.collection("manifests").deleteMany({
                    shipmentIds: {
                        $in: [...shipmentIds, ...shipmentObjectIds]
                    }
                });

                await db.collection("shipments").deleteMany({
                    _id: { $in: shipmentObjectIds }
                });
            }

            if (orders.length > 0) {
                await db.collection("orders").deleteMany({
                    _id: { $in: orders.map(order => order._id) }
                });
            }
        }
        // Clean up only events created by this Day 31 test.
        if (
            trackingMongoConnection &&
            trackingMongoConnection.readyState === 1
        ) {
            if (trackingCorrelationIds.length > 0) {
                await trackingMongoConnection
                    .collection("receivedevents")
                    .deleteMany({
                        correlationId: {
                            $in: trackingCorrelationIds
                        }
                    });
            }

            await trackingMongoConnection.close();
        }
        await mongoose.disconnect();
        if (sellerIds.length > 0) {
            await postgresPool.query(
                "DELETE FROM seller_carriers WHERE seller_id = ANY($1::int[])",
                [sellerIds]
            );

            if (testCarrierId) {
                await postgresPool.query(
                    "DELETE FROM carriers WHERE id = $1",
                    [testCarrierId]
                );
            }

            await postgresPool.query(
                "DELETE FROM sellers WHERE id = ANY($1::int[])",
                [sellerIds]
            );
        }
        if (E2E_SQS_QUEUE_URL) {
            try {
                await e2eSqsClient.send(
                    new DeleteQueueCommand({
                        QueueUrl: E2E_SQS_QUEUE_URL
                    })
                );
            } catch (error) {
                console.error(
                    "Failed to delete carrier E2E queue:",
                    error.message
                );
            }
        }
        if (E2E_ORDER_TO_TRACKING_QUEUE_URL) {
            try {
                await e2eSqsClient.send(
                    new DeleteQueueCommand({
                        QueueUrl: E2E_ORDER_TO_TRACKING_QUEUE_URL
                    })
                );
            } catch (error) {
                console.error(
                    "Failed to delete Order-to-Tracking E2E queue:",
                    error.message
                );
            }
        }
        if (E2E_S3_BUCKET_NAME) {
            try {
                let continuationToken;

                // Delete all objects uploaded during the test.
                do {
                    const response = await e2eS3Client.send(
                        new ListObjectsV2Command({
                            Bucket: E2E_S3_BUCKET_NAME,
                            ContinuationToken: continuationToken
                        })
                    );

                    const objects = (response.Contents || [])
                        .filter(object => object.Key)
                        .map(object => ({ Key: object.Key }));

                    if (objects.length > 0) {
                        await e2eS3Client.send(
                            new DeleteObjectsCommand({
                                Bucket: E2E_S3_BUCKET_NAME,
                                Delete: {
                                    Objects: objects,
                                    Quiet: true
                                }
                            })
                        );
                    }

                    continuationToken = response.NextContinuationToken;
                } while (continuationToken);

                // Delete the now-empty test bucket.
                await e2eS3Client.send(
                    new DeleteBucketCommand({
                        Bucket: E2E_S3_BUCKET_NAME
                    })
                );

                console.log("Deleted E2E S3 bucket");
            } catch (error) {
                console.error(
                    "Failed to clean up E2E S3 bucket:",
                    error.message
                );
            }
        }

        e2eS3Client.destroy();
    } finally {
        await postgresPool.end();
    }
});

test(
    "completes the shipping workflow and verifies failure cases",
    async () => {
        // 1. Invalid order must be rejected.
        const invalidOrder = await createOrder(
            mainSeller.token,
            `e2e-invalid-${randomUUID()}`,
            "INVALID"
        );

        expect(invalidOrder.errors).toBeDefined();

        // 2. Create a valid order.
        const orderResult = await createOrder(
            mainSeller.token,
            `e2e-order-${randomUUID()}`
        );

        expect(orderResult.errors).toBeUndefined();

        mainOrderId = orderResult.data.createOrder.id;

        expect(orderResult.data.createOrder.status).toBe("PENDING");

        // CQRS: OrderCreated must appear in the dashboard read model.
        const projectedOrder = await waitForDashboardOrder(
            mainSeller.token,
            mainOrderId
        );

        expect(projectedOrder.orderId).toBe(mainOrderId);
        expect(projectedOrder.sellerId).toBe(mainSeller.id);
        expect(projectedOrder.customer).toBe("E2E Customer");
        expect(projectedOrder.product).toBe("E2E Shipping Product");
        expect(projectedOrder.orderStatus).toBe("PENDING");
        expect(projectedOrder.shipmentStatus).toBe("PENDING");

        // CQRS: Another seller must not see this order.
        const otherSellerDashboard = await getDashboardOrders(
            noRatesSeller.token
        );

        expect(otherSellerDashboard.status).toBe(200);
        expect(
            otherSellerDashboard.body.data.some(
                order => order.orderId === mainOrderId
            )
        ).toBe(false);


        // 3. Verify that the second seller has no available rates.
        const noRatesOrder = await createOrder(
            noRatesSeller.token,
            `e2e-no-rates-${randomUUID()}`
        );

        expect(noRatesOrder.errors).toBeUndefined();

        const noRatesResult = await graphql(
            noRatesSeller.token,
            `
            query GetRates($orderId: ID!) {
                shippingRates(orderId: $orderId) {
                    rates {
                        carrierCode
                        carrierName
                        serviceType
                        price
                        currency
                        estimatedDeliveryDays
                    }
                    unavailableCarriers {
                        carrierCode
                        message
                    }
                }
            }
            `,
            { orderId: noRatesOrder.data.createOrder.id }
        );

        expect(noRatesResult.errors).toBeDefined();
        expect(noRatesResult.errors[0].extensions.code).toBe(
            "SERVICE_UNAVAILABLE"
        );
        expect(
            noRatesResult.errors[0].extensions.unavailableCarriers
        ).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    carrierCode: expect.stringMatching(/^E2E_/)
                })
            ])
        );
        // 4. Retrieve shipping rates for the main order.
        const ratesResult = await graphql(
            mainSeller.token,
            `
            query GetRates($orderId: ID!) {
                shippingRates(orderId: $orderId) {
                    rates {
                        carrierCode
                        carrierName
                        serviceType
                        price
                        currency
                        estimatedDeliveryDays
                    }
                    unavailableCarriers {
                        carrierCode
                        message
                    }
                }
            }
            `,
            { orderId: mainOrderId }
        );

        expect(ratesResult.errors).toBeUndefined();

        const rates = ratesResult.data.shippingRates.rates;

        expect(rates.length).toBeGreaterThan(0);

        const selectedRate = rates[0];

        // 4A. Verify partial results when one carrier fails.
        await setCarrierFailure(
            "MOCK_EXPRESS",
            "server_error",
            503
        );

        const partialRates = await graphql(
            mainSeller.token,
            `
            query GetRates($orderId: ID!) {
                shippingRates(orderId: $orderId) {
                    rates {
                        carrierCode
                        serviceType
                        price
                    }
                    unavailableCarriers {
                        carrierCode
                        message
                    }
                }
            }
            `,
            { orderId: mainOrderId }
        );

        expect(partialRates.errors).toBeUndefined();

        const partialResult = partialRates.data.shippingRates;

        // SWIFT_POST should still provide rates.
        expect(partialResult.rates.length).toBeGreaterThan(0);

        expect(
            partialResult.rates.some(
                rate => rate.carrierCode === "SWIFT_POST"
            )
        ).toBe(true);

        // MOCK_EXPRESS should appear in unavailable-carrier warnings.
        expect(
            partialResult.unavailableCarriers.some(
                carrier => carrier.carrierCode === "MOCK_EXPRESS"
            )
        ).toBe(true);

        // Restore MOCK_EXPRESS before continuing.
        await setCarrierFailure("MOCK_EXPRESS", "off");

        // 5. Verify carrier API unavailable handling.
        await stopProcess(carrierProcess);

        const unavailableRates = await graphql(
            mainSeller.token,
            `
            query GetRates($orderId: ID!) {
                shippingRates(orderId: $orderId) {
                    rates {
                        carrierCode
                    }
                    unavailableCarriers {
                        carrierCode
                        message
                    }
                }
            }
            `,
            { orderId: mainOrderId }
        );

        expect(unavailableRates.errors).toBeDefined();

        await restartCarrier(false);

        // 6. Select a real rate returned by the carrier.
        const selectionResult = await graphql(
            mainSeller.token,
            `
            mutation SelectRate(
                $orderId: ID!
                $carrierCode: String!
                $serviceType: String!
            ) {
                selectShippingRate(
                    orderId: $orderId
                    carrierCode: $carrierCode
                    serviceType: $serviceType
                ) {
                    id
                    selectedShippingRate {
                        carrierCode
                        serviceType
                        price
                    }
                }
            }
            `,
            {
                orderId: mainOrderId,
                carrierCode: selectedRate.carrierCode,
                serviceType: selectedRate.serviceType
            }
        );

        expect(selectionResult.errors).toBeUndefined();

        expect(
            selectionResult.data.selectShippingRate
                .selectedShippingRate.carrierCode
        ).toBe(selectedRate.carrierCode);
        await restartCarrier(false);
        await stopProcess(trackingProcess);
        const offlineCorrelationId = `day31-offline-${randomUUID()}`;
        trackingCorrelationIds.push(offlineCorrelationId);
        const offlineLabel = await graphql(
            mainSeller.token,
            `
            mutation GenerateLabel($orderId: ID!) {
                generateShippingLabel(orderId: $orderId) {
                    id
                    status
                    trackingNumber
                }
            }
            `,
            { orderId: mainOrderId },
            offlineCorrelationId
        );
        expect(offlineLabel.errors).toBeUndefined();

        expect(
            offlineLabel.data.generateShippingLabel.status
        ).toBe("LABEL_CREATED");
        await restartTracking();
        const recoveredEvent = await waitForTrackingEvent(
            offlineCorrelationId
        );
        expect(recoveredEvent.eventName).toBe("OrderReadyForShipment");
        expect(recoveredEvent.data.orderId).toBe(mainOrderId);
        expect(recoveredEvent.correlationId).toBe(offlineCorrelationId);
        const onlineCorrelationId = `day31-online-${randomUUID()}`;

        trackingCorrelationIds.push(onlineCorrelationId);

        const labelResult = await graphql(
            mainSeller.token,
            `
            mutation GenerateLabel($orderId: ID!) {
                generateShippingLabel(orderId: $orderId) {
                    id
                    orderId
                    carrierCode
                    trackingNumber
                    labelReference
                    status
                }
            }
            `,
            { orderId: mainOrderId },
            onlineCorrelationId
        );
        if (labelResult.errors) {
            console.error("ONLINE RETRY FAILED:", {
                result: labelResult,
                carrierLogs,
                backendLogs: backendLogs.split("\n").slice(-60).join("\n"),
                trackingLogs: trackingLogs.split("\n").slice(-40).join("\n")
            });
        }
        expect(labelResult.errors).toBeUndefined();
        const shipment = labelResult.data.generateShippingLabel;

        expect(shipment.status).toBe("LABEL_CREATED");
        expect(shipment.trackingNumber).toBeTruthy();
        expect(shipment.labelReference).toBeTruthy();

        // 9. Create the manifest. Carrier events are sent separately below.
        const manifestResult = await graphql(
            mainSeller.token,
            `
            mutation CreateManifest($shipmentIds: [ID!]!) {
                createManifest(shipmentIds: $shipmentIds) {
                    id
                    manifestReference
                    carrierCode
                    shipmentIds
                    shipmentCount
                }
            }
            `,
            { shipmentIds: [shipment.id] }
        );

        expect(manifestResult.errors).toBeUndefined();

        expect(
            manifestResult.data.createManifest.shipmentCount
        ).toBe(1);

        // 10. Send the same valid tracking event twice.
        const eventId = `E2E-DUP-${randomUUID()}`;

        const sendWebhook = (eventType, id = eventId) => {
            const body = JSON.stringify({
                eventId: id,
                shipmentId: shipment.id,
                trackingNumber: shipment.trackingNumber,
                carrierCode: shipment.carrierCode,
                eventType,
                timestamp: new Date().toISOString()
            });
            const signature = `sha256=${createHmac(
                "sha256",
                process.env.CARRIER_WEBHOOK_SECRET
            ).update(body).digest("hex")}`;
            return fetch(
                `${TRACKING_URL}/webhooks/carrier/${encodeURIComponent(shipment.carrierCode)}`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-webhook-signature": signature
                    },
                    body
                }
            );
        };

        const firstEvent = await sendWebhook("PICKED_UP");
        const duplicateEvent = await sendWebhook("PICKED_UP");

        expect(firstEvent.status).toBe(202);
        expect(duplicateEvent.status).toBe(202);

        // 11. The mock carrier sends each later update as a separate event.
        const waitForStatus = async (expectedStatus) => {
            const statusDeadline = Date.now() + 15000;
            while (Date.now() < statusDeadline) {
                const current = await getShipment(
                    mainSeller.token,
                    mainOrderId
                );
                if (current.data?.shipment?.status === expectedStatus) {
                    return;
                }
                await new Promise(resolve => setTimeout(resolve, 100));
            }
            throw new Error(`Shipment did not reach ${expectedStatus}`);
        };

        const sendMockCarrierEvent = (eventType) =>
            fetch(`${CARRIER_URL}/api/tracking-events`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    eventId: `E2E-CARRIER-${eventType}-${randomUUID()}`,
                    shipmentId: shipment.id,
                    trackingNumber: shipment.trackingNumber,
                    carrierCode: shipment.carrierCode,
                    eventType
                })
            });

        await waitForStatus("PICKED_UP");
        const inTransitResponse = await sendMockCarrierEvent("IN_TRANSIT");
        expect(inTransitResponse.status).toBe(200);
        await waitForStatus("IN_TRANSIT");
        const deliveredResponse = await sendMockCarrierEvent("DELIVERED");
        expect(deliveredResponse.status).toBe(200);

        let finalShipment;

        const deadline = Date.now() + 45000;

        while (Date.now() < deadline) {
            const current = await getShipment(
                mainSeller.token,
                mainOrderId
            );

            if (current.errors) {
                console.log("Shipment GraphQL errors:", current.errors);
            } else {
                console.log(
                    "Current shipment status:",
                    current.data?.shipment?.status
                );
            }

            if (current.data?.shipment?.status === "DELIVERED") {
                finalShipment = current.data.shipment;
                break;
            }

            await pause(500);
        }
        console.log("CARRIER LOGS:", carrierLogs);
        console.log("BACKEND LOGS:", backendLogs.slice(-10000));
        console.log("TRACKING LOGS:", trackingLogs.slice(-15000));
        expect(finalShipment).toBeDefined();
        expect(finalShipment.status).toBe("DELIVERED");

        // CQRS: Wait until the read model reflects the final shipment status.
        let finalProjection;
        const projectionDeadline = Date.now() + 30000;

        while (Date.now() < projectionDeadline) {
            const dashboard = await getDashboardOrders(mainSeller.token);

            finalProjection = dashboard.body.data?.find(
                order => order.orderId === mainOrderId
            );

            if (finalProjection?.shipmentStatus === "DELIVERED") {
                break;
            }

            await pause(500);
        }

        expect(finalProjection).toBeDefined();
        expect(finalProjection.shipmentStatus).toBe("DELIVERED");
        expect(finalProjection.orderStatus).toBe("DELIVERED");
        expect(finalProjection.trackingNumber).toBe(
            shipment.trackingNumber
        );
        expect(finalProjection.shipmentStatusVersion).toBeGreaterThan(0);

        // Another seller must still not see this order.
        const finalOtherSellerDashboard = await getDashboardOrders(
            noRatesSeller.token
        );

        expect(
            finalOtherSellerDashboard.body.data.some(
                order => order.orderId === mainOrderId
            )
        ).toBe(false);
        // 12. Verify the final order status.
        const finalOrder = await graphql(
            mainSeller.token,
            `
            query GetOrder($id: ID!) {
                order(id: $id) {
                    id
                    status
                    trackingNumber
                    carrier
                }
            }
            `,
            { id: mainOrderId }
        );

        expect(finalOrder.errors).toBeUndefined();

        expect(finalOrder.data.order.status).toBe("DELIVERED");

        expect(
            finalOrder.data.order.trackingNumber
        ).toBe(shipment.trackingNumber);

        // 13. Verify tracking events were persisted and processed.
        const trackingResult = await graphql(
            mainSeller.token,
            `
            query GetTrackingEvents($shipmentId: ID!) {
                trackingEvents(shipmentId: $shipmentId) {
                    eventId
                    eventType
                    processingStatus
                }
            }
            `,
            { shipmentId: shipment.id }
        );

        expect(trackingResult.errors).toBeUndefined();

        const processedTypes = trackingResult.data.trackingEvents
            .filter(event => event.processingStatus === "PROCESSED")
            .map(event => event.eventType);

        expect(processedTypes).toContain("PICKED_UP");
        expect(processedTypes).toContain("IN_TRANSIT");
        expect(processedTypes).toContain("DELIVERED");

        // CQRS: Older and equal-version events must not overwrite DELIVERED.
        expect(finalProjection.shipmentStatusVersion).toBeGreaterThan(1);

        const currentVersion = finalProjection.shipmentStatusVersion;

        const staleEvents = [
            {
                eventId: `E2E-STALE-${randomUUID()}`,
                statusVersion: currentVersion - 1
            },
            {
                eventId: `E2E-DUPLICATE-${randomUUID()}`,
                statusVersion: currentVersion
            }
        ];

        for (const staleEvent of staleEvents) {
            const event = {
                eventId: staleEvent.eventId,
                eventName: "ShipmentStatusChanged",
                version: 1,
                correlationId: randomUUID(),
                occurredAt: new Date().toISOString(),
                data: {
                    orderId: mainOrderId,
                    sellerId: mainSeller.id,
                    shipmentId: finalShipment.id,
                    shipmentStatus: "IN_TRANSIT",
                    orderStatus: "IN_TRANSIT",
                    carrier: finalProjection.carrier,
                    trackingNumber: shipment.trackingNumber,
                    statusVersion: staleEvent.statusVersion
                }
            };

            await e2eSqsClient.send(
                new SendMessageCommand({
                    QueueUrl: E2E_ORDER_TO_TRACKING_QUEUE_URL,
                    MessageBody: JSON.stringify(event)
                })
            );
        }

        // Wait until the worker has processed both events.
        const staleEventDeadline = Date.now() + 20000;

        while (
            Date.now() < staleEventDeadline &&
            !staleEvents.every(event =>
                trackingLogs.includes(event.eventId)
            )
        ) {
            await pause(300);
        }

        expect(
            staleEvents.every(event =>
                trackingLogs.includes(event.eventId)
            )
        ).toBe(true);

        // Verify neither event changed the projection.
        const dashboardAfterStaleEvents =
            await getDashboardOrders(mainSeller.token);

        const unchangedProjection =
            dashboardAfterStaleEvents.body.data.find(
                order => order.orderId === mainOrderId
            );

        expect(unchangedProjection.shipmentStatus).toBe("DELIVERED");
        expect(unchangedProjection.orderStatus).toBe("DELIVERED");
        expect(unchangedProjection.shipmentStatusVersion).toBe(
            currentVersion
        );

    }
);
