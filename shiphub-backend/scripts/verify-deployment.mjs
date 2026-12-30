import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { readFile, writeFile, chmod } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { io } from "socket.io-client";
import {
    assertLogsPresent,
    assertTracesPresent,
    assertMetricsPresent
} from "./telemetryAssertions.mjs";

const REGION = process.env.AWS_REGION || "ap-south-1";
const CLUSTER = process.env.ECS_CLUSTER || "shiphub-day41-cluster";
const BASE_URL = (
    process.env.SHIPHUB_BASE_URL ||
    "http://shiphub-day41-alb-718167611.ap-south-1.elb.amazonaws.com"
).replace(/\/$/, "");

const TRACKING_BASE_URL = (
    process.env.TRACKING_BASE_URL || ""
).replace(/\/$/, "");
const VERIFY_SELLER_FILE = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../.verify-deploy-seller.json"
);

const SERVICES = [
    "shiphub-backend-api",
    "shiphub-tracking-service",
    "shiphub-carrier-mock",
    "shiphub-carrier-tracking-worker"
];

function fail(message) {
    console.error(`\nDEPLOYMENT VERIFICATION FAILED: ${message}`);
    process.exit(1);
}

function aws(args) {
    try {
        return execFileSync("aws", [
            ...args,
            "--region", REGION,
            "--output", "json"
        ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
        const detail = error.stderr?.toString().trim() ||
            error.message;
        fail(`AWS CLI command failed: aws ${args.join(" ")}\n${detail}`);
    }
}

async function request(path, options = {}) {
    try {
        return await fetch(`${BASE_URL}${path}`, {
            ...options,
            signal: AbortSignal.timeout(10000)
        });
    } catch (error) {
        fail(`HTTP request ${options.method || "GET"} ${path} failed: ${error.message}`);
    }
}

async function checkEcsServices() {
    console.log("\n[1/4] Checking ECS service deployment state...");

    const deadline = Date.now() + 5 * 60 * 1000;

    while (Date.now() < deadline) {
        const result = JSON.parse(aws([
            "ecs", "describe-services",
            "--cluster", CLUSTER,
            "--services", ...SERVICES
        ]));

        if (result.failures?.length) {
            fail(`ECS service lookup failure: ${JSON.stringify(result.failures)}`);
        }

        const states = result.services || [];
        if (states.length !== SERVICES.length) {
            fail(`Expected ${SERVICES.length} ECS services, found ${states.length}.`);
        }

        const unsettled = states.filter(service => {
            const primary = service.deployments?.find(
                deployment => deployment.status === "PRIMARY"
            );

            return service.desiredCount !== service.runningCount ||
                service.pendingCount !== 0 ||
                !primary ||
                primary.runningCount !== primary.desiredCount ||
                (service.deployments || []).some(
                    deployment => deployment.status !== "PRIMARY"
                );
        });

        if (unsettled.length === 0) {
            for (const service of states) {
                console.log(
                    `PASS ${service.serviceName}: desired=${service.desiredCount}, running=${service.runningCount}, pending=0`
                );
            }
            return;
        }

        console.log("Waiting for ECS services to settle...");
        await sleep(10000);
    }

    fail("ECS services did not all settle within five minutes.");
}

async function checkTaskHealth() {
    console.log("\n[2/4] Checking running ECS container health...");

    for (const serviceName of SERVICES) {
        const listed = JSON.parse(aws([
            "ecs", "list-tasks",
            "--cluster", CLUSTER,
            "--service-name", serviceName,
            "--desired-status", "RUNNING"
        ]));

        if (!listed.taskArns?.length) {
            fail(`${serviceName}: no running tasks found.`);
        }

        const described = JSON.parse(aws([
            "ecs", "describe-tasks",
            "--cluster", CLUSTER,
            "--tasks", ...listed.taskArns
        ]));

        for (const task of described.tasks || []) {
            if (task.lastStatus !== "RUNNING") {
                fail(`${serviceName}: task ${task.taskArn} is ${task.lastStatus}.`);
            }

            const mainContainer = task.containers?.find(
                container => container.name !== "aws-otel-collector"
            );

            if (!mainContainer) {
                fail(`${serviceName}: application container not found in task.`);
            }

            if (mainContainer.healthStatus !== "HEALTHY") {
                fail(
                    `${serviceName}: container ${mainContainer.name} health is ${mainContainer.healthStatus || "UNKNOWN"}.`
                );
            }
        }

        console.log(`PASS ${serviceName}: all running application containers healthy.`);
    }
}

function readAwsJson(args) {
    try {
        const output = execFileSync("aws", [
            ...args,
            "--region", REGION,
            "--output", "json"
        ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
        return JSON.parse(output);
    } catch (error) {
        return { error: error.stderr?.toString().trim() || error.message };
    }
}

function validateTrackingReadiness(status, body) {
    const requiredChecks = [
        "trackingMongo",
        "orderProjectionMongo",
        "orderTrackingQueue"
    ];
    const failedChecks = requiredChecks.filter(
        name => body?.checks?.[name] !== "connected"
    );

    if (status !== 200 || body?.status !== "ready" || failedChecks.length > 0) {
        fail(
            `Tracking readiness failed: HTTP ${status}; ` +
            `failed checks=${failedChecks.join(",") || "status"}; ` +
            JSON.stringify(body?.checks || body || {})
        );
    }

    console.log(`PASS tracking readiness: ${JSON.stringify(body.checks)}`);
}

async function checkTrackingReadinessInVpc() {
    console.log("Checking private tracking readiness from an ECS task in the VPC...");

    const servicesResult = JSON.parse(aws([
        "ecs", "describe-services",
        "--cluster", CLUSTER,
        "--services", "shiphub-backend-api", "shiphub-carrier-tracking-worker"
    ]));
    if (servicesResult.failures?.length || servicesResult.services?.length !== 2) {
        fail(`Could not resolve ECS probe configuration: ${JSON.stringify(servicesResult.failures || [])}`);
    }

    const backendService = servicesResult.services.find(
        service => service.serviceName === "shiphub-backend-api"
    );
    const workerService = servicesResult.services.find(
        service => service.serviceName === "shiphub-carrier-tracking-worker"
    );
    const network = workerService?.networkConfiguration?.awsvpcConfiguration;
    if (!backendService?.taskDefinition || !network?.subnets?.length || !network?.securityGroups?.length) {
        fail("Could not find backend task definition and worker VPC networking for the tracking probe.");
    }

    const taskDefinition = JSON.parse(aws([
        "ecs", "describe-task-definition",
        "--task-definition", backendService.taskDefinition
    ])).taskDefinition;
    const appContainer = taskDefinition?.containerDefinitions?.find(
        container => container.name !== "aws-otel-collector"
    );
    const logOptions = appContainer?.logConfiguration?.options || {};
    const logGroup = logOptions["awslogs-group"];
    const logPrefix = logOptions["awslogs-stream-prefix"];
    if (!appContainer?.name || !logGroup || !logPrefix) {
        fail("Backend task definition is missing the application container or CloudWatch log configuration.");
    }

    const probeCode = [
        'fetch("http://tracking-service.shiphub.local:3001/health/ready",{signal:AbortSignal.timeout(8000)})',
        '.then(async response=>{const body=await response.json().catch(()=>({}));',
        'const names=["trackingMongo","orderProjectionMongo","orderTrackingQueue"];',
        'const ready=response.status===200&&body.status==="ready"&&names.every(name=>body.checks?.[name]==="connected");',
        'console.log("SHIPHUB_TRACKING_READINESS:"+JSON.stringify({status:response.status,body,ready}));',
        'process.exitCode=ready?0:1;})',
        '.catch(error=>{console.log("SHIPHUB_TRACKING_READINESS:"+JSON.stringify({ready:false,error:error.message}));process.exitCode=1;});'
    ].join("");
    const overrides = JSON.stringify({
        containerOverrides: [{
            name: appContainer.name,
            command: ["node", "-e", probeCode]
        }]
    });
    const networkConfiguration =
        `awsvpcConfiguration={subnets=[${network.subnets.join(",")}],` +
        `securityGroups=[${network.securityGroups.join(",")}],` +
        `assignPublicIp=${network.assignPublicIp || "DISABLED"}}`;

    const started = JSON.parse(aws([
        "ecs", "run-task",
        "--cluster", CLUSTER,
        "--task-definition", backendService.taskDefinition,
        "--launch-type", "FARGATE",
        "--network-configuration", networkConfiguration,
        "--overrides", overrides,
        "--started-by", "tracking-readiness-check"
    ]));
    const task = started.tasks?.[0];
    if (!task?.taskArn || started.failures?.length) {
        fail(`Could not start private tracking probe task: ${JSON.stringify(started.failures || started)}`);
    }

    const taskId = task.taskArn.split("/").at(-1);
    const deadline = Date.now() + 120000;
    let stoppedTask;
    while (Date.now() < deadline) {
        const result = readAwsJson([
            "ecs", "describe-tasks",
            "--cluster", CLUSTER,
            "--tasks", task.taskArn
        ]);
        stoppedTask = result.tasks?.[0];
        if (stoppedTask?.lastStatus === "STOPPED") break;
        await sleep(3000);
    }

    if (stoppedTask?.lastStatus !== "STOPPED") {
        readAwsJson([
            "ecs", "stop-task",
            "--cluster", CLUSTER,
            "--task", task.taskArn,
            "--reason", "Tracking readiness probe timed out"
        ]);
        fail(`Tracking readiness probe task ${taskId} did not stop within 120 seconds.`);
    }

    const appResult = stoppedTask.containers?.find(
        container => container.name === appContainer.name
    );
    if (appResult?.exitCode !== 0) {
        fail(
            `Private tracking readiness probe failed in task ${taskId}: ` +
            `exit=${appResult?.exitCode ?? "missing"}, reason=${appResult?.reason || stoppedTask.stoppedReason || "unknown"}`
        );
    }

    const logStream = `${logPrefix}/${appContainer.name}/${taskId}`;
    const logDeadline = Date.now() + 30000;
    let readinessResult;
    while (Date.now() < logDeadline && !readinessResult) {
        const logs = readAwsJson([
            "logs", "get-log-events",
            "--log-group-name", logGroup,
            "--log-stream-name", logStream,
            "--start-from-head"
        ]);
        for (const event of logs.events || []) {
            const marker = event.message?.match(/SHIPHUB_TRACKING_READINESS:(\{.*\})/);
            if (marker) {
                readinessResult = JSON.parse(marker[1]);
                break;
            }
        }
        if (!readinessResult) await sleep(2000);
    }

    if (!readinessResult?.ready) {
        fail(`Private tracking readiness probe task ${taskId} exited successfully without a ready response.`);
    }

    console.log(`PASS private tracking readiness via ECS task ${taskId}: ${JSON.stringify(readinessResult.body.checks)}`);
}

async function checkReadiness() {
    console.log("\n[3/4] Checking application readiness and dependencies...");

    const response = await request("/health/ready");
    const body = await response.json().catch(() => ({}));

    if (!response.ok || body.status !== "ready") {
        fail(`Backend readiness failed: HTTP ${response.status}; ${JSON.stringify(body)}`);
    }

    if (body.checks && Object.values(body.checks).some(
        check => check === false ||
            (check && typeof check === "object" && check.status === "error")
    )) {
        fail(`Backend dependency readiness check failed: ${JSON.stringify(body.checks)}`);
    }

    console.log(`PASS backend readiness: ${JSON.stringify(body.checks || body.status)}`);

    if (TRACKING_BASE_URL) {
        try {
            const response = await fetch(`${TRACKING_BASE_URL}/health/ready`, {
                signal: AbortSignal.timeout(10000)
            });
            const body = await response.json().catch(() => ({}));
            validateTrackingReadiness(response.status, body);
            return;
        } catch (error) {
            if (error.message?.startsWith("DEPLOYMENT VERIFICATION FAILED:")) throw error;
            console.log(`Direct tracking URL is unreachable (${error.message}); checking through ECS networking.`);
        }
    } else {
        console.log("TRACKING_BASE_URL is not set; checking the private service through ECS networking.");
    }

    await checkTrackingReadinessInVpc();
}

function checkLabelStorageConfiguration() {
    const service = JSON.parse(aws([
        "ecs", "describe-services",
        "--cluster", CLUSTER,
        "--services", "shiphub-backend-api"
    ])).services?.[0];
    if (!service?.taskDefinition) {
        fail("Could not inspect the backend task definition for label storage configuration.");
    }

    const taskDefinition = JSON.parse(aws([
        "ecs", "describe-task-definition",
        "--task-definition", service.taskDefinition
    ])).taskDefinition;
    const appContainer = taskDefinition?.containerDefinitions?.find(
        container => container.name === "backend-api"
    );
    const bucketName = appContainer?.environment?.find(
        variable => variable.name === "S3_BUCKET_NAME"
    )?.value;

    if (!bucketName) {
        fail(
            `Backend task definition ${service.taskDefinition} does not set S3_BUCKET_NAME; ` +
            "label generation would fail. Add the production labels bucket to the task definition and redeploy."
        );
    }

    console.log(`PASS label storage configuration: S3 bucket is set (${bucketName}).`);
}

async function checkInternalPaths() {
    console.log("\n[4/4] Checking internal endpoints are not publicly exposed...");

    const metrics = await request("/metrics");
    if (metrics.status !== 404) {
        fail(`Public /metrics should return HTTP 404; received ${metrics.status}.`);
    }
    console.log("PASS /metrics is not publicly exposed.");

    const internal = await request("/internal/realtime/shipment-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            eventId: "deployment-verification-unauthorized",
            shipmentId: "deployment-verification-unauthorized"
        })
    });

    if (internal.status !== 401 && internal.status !== 403) {
        fail(
            `Unauthenticated internal realtime endpoint should return 401 or 403; received ${internal.status}.`
        );
    }
    console.log("PASS internal realtime endpoint rejects unauthenticated requests.");
}


const CORRELATION_ID = `deploy-verify-${randomUUID()}`;

async function api(path, options = {}) {
    return request(path, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            "x-correlation-id": CORRELATION_ID,
            ...(options.headers || {})
        }
    });
}

async function graphql(token, query, variables = {}) {
    const response = await api("/graphql", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query, variables })
    });

    const body = await response.json().catch(() => ({}));

    if (!response.ok || body.errors?.length) {
        fail(`GraphQL operation failed: ${JSON.stringify(body.errors || body)}`);
    }

    return body.data;
}

function sellerIdFromToken(token) {
    try {
        const payload = JSON.parse(
            Buffer.from(token.split(".")[1], "base64url").toString("utf8")
        );
        const id = Number(payload.sellerId);

        if (!Number.isSafeInteger(id) || id <= 0 || payload.role !== "seller") {
            throw new Error("JWT does not contain a valid seller identity.");
        }

        return id;
    } catch (error) {
        fail(`Could not identify seller from login token: ${error.message}`);
    }
}

async function loginSeller() {
    let email = process.env.VERIFY_SELLER_EMAIL;
    let password = process.env.VERIFY_SELLER_PASSWORD;

    if (Boolean(email) !== Boolean(password)) {
        fail("Set both VERIFY_SELLER_EMAIL and VERIFY_SELLER_PASSWORD, or neither.");
    }

    if (!email) {
        let savedSeller;
        try {
            savedSeller = JSON.parse(
                await readFile(VERIFY_SELLER_FILE, "utf8")
            );
            ({ email, password } = savedSeller);
        } catch (error) {
            if (error.code !== "ENOENT") {
                fail(`Could not read saved verification seller credentials: ${error.message}`);
            }
        }

        const needsRegistration = !email || !password || savedSeller?.registered !== true;
        let unique;
        if (needsRegistration) {
            if (!email || !password) {
                unique = randomUUID().replaceAll("-", "").slice(0, 16);
                email = `shiphub-deploy-verify-${unique}@example.test`;
                password = `Verify-${randomUUID()}-Aa9!`;
            } else {
                unique = email.match(/^shiphub-deploy-verify-([a-f0-9]+)@example\.test$/)?.[1];
            }
            if (!unique) {
                fail(`Saved verification seller file is invalid: ${VERIFY_SELLER_FILE}`);
            }
            // Persist before registering so a rate-limited retry uses the same
            // seller instead of creating another account on every run.
            await writeFile(VERIFY_SELLER_FILE, `${JSON.stringify({
                email,
                password,
                registered: false
            }, null, 2)}\n`, { mode: 0o600 });
            await chmod(VERIFY_SELLER_FILE, 0o600);
        }

        if (needsRegistration) {
            const registration = await api("/auth/register", {
                method: "POST",
                body: JSON.stringify({
                    seller_code: `VERIFY-${unique}`,
                    name: "ShipHub Deployment Verifier",
                    contact_email: email,
                    password,
                    city: "Bengaluru",
                    pickup_pincode: "560001"
                })
            });

            const registered = await registration.json().catch(() => ({}));
            if (!registration.ok) {
                fail(`Verification seller registration failed: ${JSON.stringify(registered)}. Credentials were saved in ${VERIFY_SELLER_FILE}; retry after the registration limit clears.`);
            }

            await writeFile(VERIFY_SELLER_FILE, `${JSON.stringify({
                email,
                password,
                registered: true
            }, null, 2)}\n`, { mode: 0o600 });
            await chmod(VERIFY_SELLER_FILE, 0o600);

            console.log("Created and saved a reusable verification seller account.");
        }
    }

    const response = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({ contact_email: email, password })
    });

    const body = await response.json().catch(() => ({}));
    const token = body.data?.token;

    if (!response.ok || !token) {
        fail(`Seller login failed: HTTP ${response.status}; ${JSON.stringify(body)}`);
    }

    return { token, sellerId: sellerIdFromToken(token) };
}

function connectSellerSocket(token) {
    return new Promise((resolve, reject) => {
        const socket = io(BASE_URL, {
            auth: { token },
            extraHeaders: { "x-correlation-id": CORRELATION_ID },
            transports: ["websocket"],
            timeout: 15000,
            reconnection: false
        });

        const timer = setTimeout(() => {
            socket.close();
            reject(new Error("Seller Socket.IO connection timed out."));
        }, 20000);

        socket.once("connect", () => {
            clearTimeout(timer);
            resolve(socket);
        });

        socket.once("connect_error", error => {
            clearTimeout(timer);
            socket.close();
            reject(new Error(`Seller Socket.IO authentication failed: ${error.message}`));
        });
    });
}

function waitForDeliveredEvent(socket, orderId, shipmentId) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            socket.close();
            reject(new Error(
                `No live DELIVERED event received for order ${orderId}, shipment ${shipmentId}.`
            ));
        }, 120000);

        socket.on("shipment:status_updated", payload => {
            if (
                payload.orderId === orderId &&
                payload.shipmentId === shipmentId &&
                payload.shipmentStatus === "DELIVERED" &&
                payload.orderStatus === "DELIVERED"
            ) {
                clearTimeout(timer);
                resolve(payload);
            }
        });
    });
}

async function waitForShipmentStatus(token, orderId, expectedStatus) {
    const deadline = Date.now() + 30000;

    while (Date.now() < deadline) {
        const data = await graphql(token, `
            query GetShipmentStatus($orderId: ID!) {
                shipment(orderId: $orderId) { status }
            }
        `, { orderId });

        if (data.shipment?.status === expectedStatus) return;
        await sleep(500);
    }

    fail(`Shipment did not reach ${expectedStatus} within 30 seconds.`);
}

async function waitForDeliveredProjection(token, orderId, trackingNumber) {
    const deadline = Date.now() + 120000;

    while (Date.now() < deadline) {
        const response = await api("/dashboard/orders", {
            headers: { Authorization: `Bearer ${token}` }
        });

        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            fail(`Seller dashboard query failed: HTTP ${response.status}; ${JSON.stringify(body)}`);
        }

        const order = body.data?.find(item => item.orderId === orderId);

        if (
            order?.shipmentStatus === "DELIVERED" &&
            order?.orderStatus === "DELIVERED" &&
            order?.trackingNumber === trackingNumber &&
            Number(order.shipmentStatusVersion) > 0
        ) {
            return order;
        }

        await sleep(1500);
    }

    fail(`Seller dashboard did not show order ${orderId} as DELIVERED within 120 seconds.`);
}

async function verifyShipmentJourney() {
    console.log("\n[5/5] Verifying complete shipment journey...");

    checkLabelStorageConfiguration();

    const { token } = await loginSeller();

    // Step 1: Create order
    const unique = randomUUID();

    const orderData = await graphql(token, `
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
                status
            }
        }
    `, {
        customer: `Deployment Verification ${unique.slice(0, 8)}`,
        product: "Verification Package",
        idempotencyKey: unique,
        shippingAddress: {
            street: "Deployment Verification",
            city: "Bengaluru",
            state: "Karnataka",
            postalCode: "560001",
            country: "India"
        },
        packageDetails: {
            weightKg: 1,
            lengthCm: 10,
            widthCm: 10,
            heightCm: 10
        }
    });

    const order = orderData.createOrder;

    if (!order?.id) {
        fail("Order creation did not return an order ID.");
    }

    console.log(`PASS order created: ${order.id}`);

    // Step 2: Get available shipping rates
    const rateData = await graphql(token, `
        query ShippingRates($orderId: ID!) {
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
    `, { orderId: order.id });

    const rates = rateData.shippingRates.rates;

    if (!rates?.length) {
        fail(
            `No shipping rates available: ${
                JSON.stringify(rateData.shippingRates.unavailableCarriers)
            }`
        );
    }

    const selectedRate = rates[0];

    console.log(
        `Selected rate: ${selectedRate.carrierCode} / ${selectedRate.serviceType}`
    );

    // Step 3: Save selected shipping rate
    await graphql(token, `
        mutation SelectShippingRate(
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
                }
            }
        }
    `, {
        orderId: order.id,
        carrierCode: selectedRate.carrierCode,
        serviceType: selectedRate.serviceType
    });

    console.log("PASS shipping rate selected.");

    // Step 4: Generate shipping label
    const labelData = await graphql(token, `
        mutation GenerateShippingLabel($orderId: ID!) {
            generateShippingLabel(orderId: $orderId) {
                id
                orderId
                trackingNumber
                status
                carrierCode
            }
        }
    `, { orderId: order.id });

    const shipment = labelData.generateShippingLabel;

    if (!shipment?.id || !shipment.trackingNumber) {
        fail("Shipping label did not return shipment ID and tracking number.");
    }

    console.log(
        `PASS label generated: shipment=${shipment.id}, tracking=${shipment.trackingNumber}`
    );

    // Step 5: Connect to realtime updates before creating the manifest.
    const socket = await connectSellerSocket(token);

    try {
        const deliveredEventPromise = waitForDeliveredEvent(
            socket,
            order.id,
            shipment.id
        );

        // Step 6: Create manifest
        const manifestData = await graphql(token, `
            mutation CreateManifest($shipmentIds: [ID!]!) {
                createManifest(shipmentIds: $shipmentIds) {
                    id
                    manifestReference
                    shipmentIds
                    trackingNumbers
                    shipmentCount
                }
            }
        `, {
            shipmentIds: [shipment.id]
        });

        const manifest = manifestData.createManifest;

        if (
            !manifest?.id ||
            !manifest.shipmentIds.includes(shipment.id)
        ) {
            fail("Manifest creation did not include the expected shipment.");
        }

        console.log(`PASS manifest created: ${manifest.manifestReference}`);

        // Manifesting does not trigger tracking updates. Simulate separate
        // carrier webhook deliveries in their valid state-transition order.
        const webhookSecret = process.env.CARRIER_WEBHOOK_SECRET;
        if (!webhookSecret) {
            fail("Set CARRIER_WEBHOOK_SECRET to simulate carrier webhook events.");
        }

        const sendCarrierEvent = async eventType => {
            const response = await request(
                `/webhooks/carrier/${encodeURIComponent(shipment.carrierCode)}`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-webhook-secret": webhookSecret
                    },
                    body: JSON.stringify({
                        eventId: `VERIFY-${randomUUID()}`,
                        shipmentId: shipment.id,
                        trackingNumber: shipment.trackingNumber,
                        carrierCode: shipment.carrierCode,
                        eventType,
                        timestamp: new Date().toISOString()
                    })
                }
            );

            if (response.status !== 202) {
                const body = await response.json().catch(() => ({}));
                fail(`Carrier ${eventType} webhook was rejected: HTTP ${response.status}; ${JSON.stringify(body)}`);
            }

            await waitForShipmentStatus(token, order.id, eventType);
        };

        await sendCarrierEvent("PICKED_UP");
        await sendCarrierEvent("IN_TRANSIT");
        await sendCarrierEvent("DELIVERED");

        // Step 7: Confirm the carrier DELIVERED event reached the seller.
        await deliveredEventPromise;

        console.log("PASS live DELIVERED event received.");

        // Step 8: Verify tracking read-model projection
        await waitForDeliveredProjection(
            token,
            order.id,
            shipment.trackingNumber
        );

        console.log("PASS dashboard delivery projection verified.");

        return {
            orderId: order.id,
            shipmentId: shipment.id
        };
    } finally {
        socket.close();
    }
}

async function verifyCorrelatedTraces(startTime) {
    console.log("\n[7] Checking correlated X-Ray traces across all services...");
    const deadline = Date.now() + 120000;
    const found = new Set();

    while (Date.now() < deadline) {
        const summaries = JSON.parse(aws([
            "xray", "get-trace-summaries",
            "--start-time", new Date(startTime).toISOString(),
            "--end-time", new Date().toISOString(),
            "--filter-expression",
            `annotation.correlationId = "${CORRELATION_ID}"`,
            "--region", REGION
        ]));

        const traceIds = (summaries.TraceSummaries || [])
            .map(trace => trace.Id)
            .filter(Boolean);

        for (let i = 0; i < traceIds.length; i += 5) {
            const batch = traceIds.slice(i, i + 5);

            const result = JSON.parse(aws([
                "xray", "batch-get-traces",
                "--trace-ids", ...batch,
                "--region", REGION
            ]));

            for (const trace of result.Traces || []) {
                for (const segment of trace.Segments || []) {
                    try {
                        const document = JSON.parse(segment.Document);

                        const inspect = node => {
                            if (!node || typeof node !== "object") return;

                            const resourceServiceName =
                                node.metadata?.default?.["otel.resource.service.name"];

                            const names = [node.name, resourceServiceName].filter(
                                value => typeof value === "string"
                            );

                            for (const service of TRACE_SERVICES) {
                                if (
                                    names.some(name =>
                                        name === service || name.startsWith(`${service}-`)
                                    )
                                ) {
                                    found.add(service);
                                }
                            }

                            for (const value of Object.values(node)) {
                                if (Array.isArray(value)) {
                                    value.forEach(inspect);
                                } else if (value && typeof value === "object") {
                                    inspect(value);
                                }
                            }
                        };

                        inspect(document);
                    } catch {
                        // Ignore malformed segment documents.
                    }
                }
            }
        }

        if (TRACE_SERVICES.every(service => found.has(service))) {
            break;
        }

        await sleep(10000);
    }

    try {
        assertTracesPresent(found, TRACE_SERVICES);
    } catch (error) {
        fail(error.message);
    }

    for (const service of TRACE_SERVICES) {
        console.log(`PASS correlated X-Ray service: ${service}`);
    }
}

const LOG_GROUPS = [
    "/ecs/shiphub/backend-api",
    "/ecs/shiphub/tracking-service",
    "/ecs/shiphub/carrier-mock",
    "/ecs/shiphub/carrier-tracking-worker"
];

const TRACE_SERVICES = [
    "shiphub-order-service",
    "shiphub-tracking-service",
    "shiphub-carrier-mock",
    "shiphub-carrier-tracking-worker"
];

const METRICS = [
    { name: "shiphub_orders_created_total", dimensions: ["Name=service,Value=backend-api"], positive: true },
    { name: "shiphub_tracking_events_processed_total", dimensions: ["Name=service,Value=tracking-service"], positive: true },
    { name: "shiphub_carrier_mock_requests_total", dimensions: ["Name=service,Value=carrier-mock", "Name=status_class,Value=2xx"], positive: true },
    { name: "shiphub_sqs_queue_depth", dimensions: ["Name=service,Value=carrier-tracking-worker"], positive: false }
];

async function verifyCorrelatedLogs(startTime) {
    console.log("\n[6] Checking correlation-ID logs in all four services...");

    const start = Math.floor((startTime.getTime() - 60000) / 1000);
    const deadline = Date.now() + 180000;
    const pending = new Map();
    const found = new Set();

    while (Date.now() < deadline && found.size < LOG_GROUPS.length) {
        for (const group of LOG_GROUPS) {
            if (found.has(group)) continue;

            if (!pending.has(group)) {
                const query = JSON.parse(aws([
                    "logs", "start-query",
                    "--log-group-names", group,
                    "--start-time", String(start),
                    "--end-time", String(Math.floor(Date.now() / 1000)),
                    "--query-string",
                    `fields @timestamp, @message | filter @message like /${CORRELATION_ID}/ | limit 10`
                ]));
                pending.set(group, query.queryId);
            }

            const result = JSON.parse(aws([
                "logs", "get-query-results",
                "--query-id", pending.get(group)
            ]));

            if (result.status === "Complete") {
                if (result.results?.length) {
                    found.add(group);
                    pending.delete(group);
                    console.log(`PASS correlated log found: ${group}`);
                } else {
                    pending.delete(group);
                }
            } else if (["Failed", "Cancelled", "Timeout"].includes(result.status)) {
                fail(`CloudWatch Logs query failed for ${group}: ${result.status}`);
            }
        }

        if (found.size < LOG_GROUPS.length) await sleep(8000);
    }

    try {
        assertLogsPresent(found, LOG_GROUPS, CORRELATION_ID);
    } catch (error) {
        fail(error.message);
    }
}

async function verifyMetrics(startTime) {
    console.log("\n[8] Checking fresh CloudWatch application metrics...");

    // CloudWatch timestamps 60-second datapoints at the beginning of each
    // period. Include the minute containing the verification journey so a
    // datapoint from that same minute is not incorrectly treated as stale.
    const metricPeriodMs = 60 * 1000;
    const metricWindowStart = new Date(
        Math.floor(startTime.getTime() / metricPeriodMs) * metricPeriodMs
    );
    const start = metricWindowStart.toISOString();
    const deadline = Date.now() + 180000;
    const found = new Set();

    while (Date.now() < deadline && found.size < METRICS.length) {
        for (const metric of METRICS) {
            if (found.has(metric.name)) continue;

            const args = [
                "cloudwatch", "get-metric-statistics",
                "--namespace", "ShipHub/ApplicationMetrics",
                "--metric-name", metric.name,
                "--dimensions", ...metric.dimensions,
                "--start-time", start,
                "--end-time", new Date().toISOString(),
                "--period", "60",
                "--statistics", metric.positive ? "Sum" : "Average"
            ];

            const result = JSON.parse(aws(args));
            const points = result.Datapoints || [];
            const fresh = points.filter(point =>
                new Date(point.Timestamp).getTime() >= metricWindowStart.getTime()
            );

            if (fresh.length && (
                !metric.positive ||
                fresh.some(point => point.Sum > 0)
            )) {
                found.add(metric.name);
                console.log(`PASS fresh CloudWatch metric: ${metric.name}`);
            }
        }

        if (found.size < METRICS.length) await sleep(15000);
    }

    try {
        assertMetricsPresent(found, METRICS);
    } catch (error) {
        fail(error.message);
    }

    console.log("NOTE: CloudWatch metrics are service-level, not correlation-ID-specific.");
}


async function verifyObservability(startTime) {
    await verifyCorrelatedLogs(startTime);
    await verifyCorrelatedTraces(startTime);
    await verifyMetrics(startTime);
}

async function main() {
    console.log("ShipHub post-deployment verification");
    console.log(`Cluster: ${CLUSTER}`);
    console.log(`Region: ${REGION}`);
    console.log(`Base URL: ${BASE_URL}`);

    await checkEcsServices();
    await checkTaskHealth();
    await checkReadiness();
    await checkInternalPaths();

    const journeyStartedAt = new Date();
    const journey = await verifyShipmentJourney();
    console.log(`PASS shipment journey: order=${journey.orderId}, shipment=${journey.shipmentId}`);

    await verifyObservability(journeyStartedAt);

    console.log("\nPASS: Deployment, security, shipment journey and observability verification completed.");
}

if (process.env.VERIFY_DEPLOY_NEGATIVE_TEST === "missing-metrics") {
    console.log("NEGATIVE CONTROL: simulating missing CloudWatch metrics.");

    try {
        assertMetricsPresent(new Set(), METRICS);
        console.error("ERROR: Missing-metrics test unexpectedly passed.");
        process.exit(2);
    } catch (error) {
        fail(error.message);
    }
} else {
    main().catch(error => fail(error.stack || error.message));
}
