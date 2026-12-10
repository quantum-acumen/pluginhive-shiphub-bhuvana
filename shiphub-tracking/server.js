import "dotenv/config";

import express from "express";
import mongoose from "mongoose";
import { startOrderEventWorker } from "./workers/orderEventWorker.js";
import connectDB from "./config/db.js";
import { randomUUID } from "node:crypto";
const app = express();

const PORT = Number(process.env.PORT || 3001);

app.use(express.json());
app.use((req, res, next) => {
    const incomingId = req.get("x-correlation-id");

    const isValid =
        typeof incomingId === "string" &&
        /^[a-zA-Z0-9._-]{1,128}$/.test(incomingId);

    req.correlationId = isValid
        ? incomingId
        : randomUUID();

    res.setHeader("x-correlation-id", req.correlationId);

    console.log(JSON.stringify({
        service: "tracking-service",
        method: req.method,
        path: req.path,
        correlationId: req.correlationId
    }));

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
            console.log(
                `Tracking Service running on port ${PORT}`
            );
        });
    } catch (error) {
        console.error(
            "Tracking Service startup failed:",
            error.message
        );

        process.exit(1);
    }
};

startServer();
