import { trace } from "@opentelemetry/api";

import "dotenv/config";

import express from "express";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

import { startOrderEventWorker } from "./workers/orderEventWorker.js";
import connectDB from "./config/db.js";
import {
    connectOrderDB,
    orderConnection
} from "./config/orderDb.js";

import log from "./utils/logger.js";
import {
    GetQueueAttributesCommand
} from "@aws-sdk/client-sqs";

import sqsClient from "./config/sqs.js";
import { trackingMetricsHandler } from "./utils/metrics.js";

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(express.json());
app.get("/metrics", (req, res) => {
    if (process.env.NODE_ENV === "production" && process.env.METRICS_ALLOW_REMOTE !== "true") {
        const address = req.socket.remoteAddress;
        const isLoopback =
            address === "127.0.0.1" ||
            address === "::1" ||
            address === "::ffff:127.0.0.1";

        if (!isLoopback) {
            return res.sendStatus(404);
        }
    }

    return trackingMetricsHandler(req, res);
});

app.use((req, res, next) => {
    const incomingId = req.get("x-correlation-id");

    const isValid =
        typeof incomingId === "string" &&
        /^[a-zA-Z0-9._-]{1,128}$/.test(incomingId);

    req.correlationId = isValid ? incomingId : randomUUID();

    const activeSpan = trace.getActiveSpan();
    if (activeSpan) {
        activeSpan.setAttribute("correlationId", req.correlationId);
    }

    req.startedAt = performance.now();

    res.setHeader("x-correlation-id", req.correlationId);

    log("info", "HTTP request received", {
        correlationId: req.correlationId,
        method: req.method,
        path: req.path,
        outcome: "STARTED"
    });

    res.on("finish", () => {
        log("info", "HTTP request completed", {
            correlationId: req.correlationId,
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            durationMs: Number(
                (performance.now() - req.startedAt).toFixed(2)
            ),
            outcome: res.statusCode >= 500 ? "FAILED" : "COMPLETED"
        });
    });

    next();
});

// Liveness: confirms the Tracking Service process is running.
app.get("/health/live", (req, res) => {
    return res.status(200).json({
        success: true,
        service: "tracking-service",
        status: "alive"
    });
});

// Readiness: checks both MongoDB connections and SQS.
const readinessHandler = async (req, res) => {
    const checks = {
        trackingMongo: mongoose.connection.readyState === 1
            ? "connected"
            : "disconnected",

        orderProjectionMongo: orderConnection.readyState === 1
            ? "connected"
            : "disconnected",

        orderTrackingQueue: "disconnected"
    };

    try {
        if (!process.env.ORDER_TO_TRACKING_QUEUE_URL) {
            throw new Error("Queue URL is not configured");
        }

        await sqsClient.send(
            new GetQueueAttributesCommand({
                QueueUrl: process.env.ORDER_TO_TRACKING_QUEUE_URL,
                AttributeNames: ["QueueArn"]
            })
        );

        checks.orderTrackingQueue = "connected";
    } catch (error) {
        log("error", "SQS readiness check failed", {
            error: error.message
        });
    }

    const ready = Object.values(checks).every(
        status => status === "connected"
    );

    return res.status(ready ? 200 : 503).json({
        success: ready,
        service: "tracking-service",
        status: ready ? "ready" : "not-ready",
        checks
    });
};

app.get("/health/ready", readinessHandler);
app.get("/health", readinessHandler);

// Start server only after both MongoDB connections succeed.
const startServer = async () => {
    try {
        await connectDB();
        await connectOrderDB();

        startOrderEventWorker();

        app.listen(PORT, "0.0.0.0", () => {
            log("info", "Tracking service started", {
                port: PORT,
                outcome: "STARTED"
            });
        });
    } catch (error) {
        log("error", "Tracking service startup failed", {
            error: error.message,
            outcome: "FAILED"
        });

        process.exit(1);
    }
};

startServer();
