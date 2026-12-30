
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import connectDB from "./config/db.js";
import { connectPostgres } from "./config/postgres.js";
import postgresPool from "./config/postgres.js";
import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express5";
import { GraphQLError } from "graphql";
import orderRoutes from "./routes/orderRoutes.js";
import sellerRoutes from "./routes/sellerRoutes.js";
import carrierRoutes from "./routes/carrierRoutes.js";
import webhookRoutes from "./routes/webhookRoutes.js";
import internalOrderRoutes from "./routes/internalOrderRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import { typeDefs } from "./graphql/typeDefs.js";
import { resolvers } from "./graphql/resolvers.js";
import { createServer } from "node:http";
import { initializeRealtime } from "./services/realtimeService.js";
import realtimeRoutes from "./routes/realtimeRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import correlationIdMiddleware from "./middleware/correlationId.js";
import log from "./utils/logger.js";
import { metricsHandler, errorsTotal } from "./utils/metrics.js";
import { GetQueueAttributesCommand } from "@aws-sdk/client-sqs";
import sqsClient from "./config/sqs.js";

const app = express();

app.disable("x-powered-by");
app.use(helmet());

app.use(cors({
    origin: process.env.FRONTEND_URL,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: [
        "Content-Type",
        "Authorization",
        "x-webhook-secret",
        "x-correlation-id"
    ]
}));

app.use(express.json({ limit: "1mb" }));
app.use(correlationIdMiddleware);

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

    return metricsHandler(req, res);
});

app.get("/health/live", (req, res) => {
    return res.status(200).json({
        success: true,
        service: "order-service",
        status: "alive"
    });
});

const checkQueue = async (queueUrl) => {
    if (!queueUrl) {
        throw new Error("Queue URL is not configured");
    }

    await sqsClient.send(
        new GetQueueAttributesCommand({
            QueueUrl: queueUrl,
            AttributeNames: ["QueueArn"]
        })
    );

    return "connected";
};

const readinessHandler = async (req, res) => {
    const checks = {
        mongo: mongoose.connection.readyState === 1
            ? "connected"
            : "disconnected",
        postgres: "disconnected",
        carrierTrackingQueue: "disconnected",
        orderTrackingQueue: "disconnected"
    };

    try {
        await postgresPool.query("SELECT 1");
        checks.postgres = "connected";
    } catch (error) {
        log("error", "PostgreSQL readiness check failed", {
            error: error.message
        });
    }

    try {
        await checkQueue(process.env.SQS_QUEUE_URL);
        checks.carrierTrackingQueue = "connected";
    } catch (error) {
        log("error", "Carrier tracking SQS readiness check failed", {
            error: error.message
        });
    }

    try {
        await checkQueue(process.env.ORDER_TO_TRACKING_QUEUE_URL);
        checks.orderTrackingQueue = "connected";
    } catch (error) {
        log("error", "Order tracking SQS readiness check failed", {
            error: error.message
        });
    }

    const ready = Object.values(checks).every(
        status => status === "connected"
    );

    return res.status(ready ? 200 : 503).json({
        success: ready,
        service: "order-service",
        status: ready ? "ready" : "not-ready",
        checks
    });
};

app.get("/health/ready", readinessHandler);
app.get("/health", readinessHandler);

app.use("/webhooks", webhookRoutes);
app.use("/internal/orders", internalOrderRoutes);
app.use("/auth", authRoutes);
app.use("/orders", orderRoutes);
app.use("/sellers", sellerRoutes);
app.use("/carriers", carrierRoutes);
app.use("/internal/realtime", realtimeRoutes);
app.use("/dashboard", dashboardRoutes);

const apolloServer = new ApolloServer({
    typeDefs,
    resolvers,
    includeStacktraceInErrorResponses: false
});

import { validateProductionConfig } from "./config/productionConfig.js";

const PORT = process.env.PORT || 3000;

const startServer = async () => {
    validateProductionConfig();

    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
        throw new Error("JWT_SECRET must be configured with at least 32 characters");
    }

    if (!process.env.CARRIER_WEBHOOK_SECRET) {
        throw new Error("CARRIER_WEBHOOK_SECRET is not configured");
    }

    await connectDB();
    await connectPostgres();
    await apolloServer.start();
    app.use(
        "/graphql",
        expressMiddleware(apolloServer, {
            context: async ({ req }) => {
                const authHeader = req.headers.authorization;

                if (!authHeader) {
                    return {
                        seller: null,
                        admin: null,
                        correlationId: req.correlationId
                    };
                }

                if (!authHeader.startsWith("Bearer ")) {
                    throw new GraphQLError("Invalid authorization header", {
                        extensions: { code: "UNAUTHENTICATED" }
                    });
                }

                try {
                    const token = authHeader.slice(7).trim();

                    const decoded = jwt.verify(
                        token,
                        process.env.JWT_SECRET,
                        { algorithms: ["HS256"] }
                    );

                    if (decoded.role === "admin") {
                        const configuredEmail =
                            process.env.ADMIN_EMAIL?.trim().toLowerCase();

                        if (
                            !configuredEmail ||
                            typeof decoded.email !== "string" ||
                            decoded.email.toLowerCase() !== configuredEmail
                        ) {
                            throw new Error("Invalid admin token");
                        }

                        return {
                            seller: null,
                            admin: {
                                email: decoded.email,
                                role: "admin"
                            },
                            correlationId: req.correlationId
                        };
                    }

                    if (
                        decoded.role !== "seller" ||
                        !Number.isSafeInteger(decoded.sellerId) ||
                        decoded.sellerId <= 0
                    ) {
                        throw new Error("Invalid seller token");
                    }

                    const result = await postgresPool.query(
                        `SELECT id, seller_code, name, contact_email,
                                city, pickup_pincode, is_active
                         FROM sellers
                         WHERE id = $1 AND is_active = TRUE`,
                        [decoded.sellerId]
                    );

                    if (!result.rows[0]) {
                        throw new Error("Seller unavailable");
                    }

                    return {
                        seller: result.rows[0],
                        admin: null,
                        correlationId: req.correlationId
                    };
                } catch (error) {
                    if (
                        error.name === "JsonWebTokenError" ||
                        error.name === "TokenExpiredError" ||
                        error.name === "NotBeforeError"
                    ) {
                        throw new GraphQLError("Invalid or expired token", {
                            extensions: { code: "UNAUTHENTICATED" }
                        });
                    }

                    if (
                        error.message === "Invalid seller token" ||
                        error.message === "Seller unavailable" ||
                        error.message === "Invalid admin token"
                    ) {
                        throw new GraphQLError("Authentication failed", {
                            extensions: { code: "UNAUTHENTICATED" }
                        });
                    }

                    throw error;
                }
            }
        })
    );

    app.use((req, res) => {
        res.status(404).json({
            success: false,
            message: "Route not found"
        });
    });

    app.use((err, req, res, next) => {
        if (res.headersSent) {
            return next(err);
        }

        errorsTotal.inc();

        log("error", "Request failed", {
            correlationId: req.correlationId,
            errorName: err.name || "Error",
            outcome: "FAILED"
        });

        if (err.type === "entity.parse.failed") {
            return res.status(400).json({
                success: false,
                message: "Invalid JSON format"
            });
        }

        if (err.type === "entity.too.large") {
            return res.status(413).json({
                success: false,
                message: "Request body is too large"
            });
        }

        if (err.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: "Validation failed"
            });
        }

        if (err.code === 11000 || err.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "Record already exists"
            });
        }

        if (err.name === "CastError" || err.code === "22P02") {
            return res.status(400).json({
                success: false,
                message: "Invalid data format"
            });
        }

        if (err.code === "23503") {
            return res.status(409).json({
                success: false,
                message: "This record is referenced by another record"
            });
        }

        if (err.code === "23502") {
            return res.status(400).json({
                success: false,
                message: "A required database field is missing"
            });
        }

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    });

    const httpServer = createServer(app);

    initializeRealtime(httpServer);

    httpServer.listen(PORT, () => {
        log("info", "Order service started", {
            port: PORT,
            outcome: "STARTED"
        });
    });
};
startServer().catch((error) => {
    log("error", "Order service startup failed", {
        errorName: error.name || "Error",
        errorMessage: error.message || "Unknown startup error",
        errorCode: error.code || null,
        outcome: "STARTUP_FAILED"
    });

    process.exit(1);
});
