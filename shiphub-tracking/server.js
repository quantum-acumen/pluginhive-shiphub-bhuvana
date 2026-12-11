import "dotenv/config";

import express from "express";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

import { startOrderEventWorker } from "./workers/orderEventWorker.js";
import connectDB from "./config/db.js";
import log from "./utils/logger.js";

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(express.json());

app.use((req, res, next) => {
    const incomingId = req.get("x-correlation-id");

    const isValid =
        typeof incomingId === "string" &&
        /^[a-zA-Z0-9._-]{1,128}$/.test(incomingId);

    req.correlationId = isValid ? incomingId : randomUUID();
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

// Health endpoint
app.get("/health", (req, res) => {
    const databaseConnected =
        mongoose.connection.readyState === 1;

    if (!databaseConnected) {
        return res.status(503).json({
            success: false,
            service: "tracking-service",
            status: "unhealthy",
            database: "disconnected"
        });
    }

    return res.status(200).json({
        success: true,
        service: "tracking-service",
        status: "healthy",
        database: "connected"
    });
});

// Start server only after MongoDB connects.
const startServer = async () => {
    try {
        await connectDB();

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
