import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import orderRoutes from "./routes/orderRoutes.js";
import sellerRoutes from "./routes/sellerRoutes.js";
import carrierRoutes from "./routes/carrierRoutes.js";
import webhookRoutes from "./routes/webhookRoutes.js";

import connectDB from "./config/db.js";
import { connectPostgres } from "./config/postgres.js";

import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express5";

import { typeDefs } from "./graphql/typeDefs.js";
import { resolvers } from "./graphql/resolvers.js";
import authRoutes from "./routes/authRoutes.js";
import jwt from "jsonwebtoken";
import postgresPool from "./config/postgres.js";
import { GraphQLError } from "graphql";
dotenv.config();

const app = express();

const apolloServer = new ApolloServer({
    typeDefs,
    resolvers
});

app.use(cors({
    origin: process.env.FRONTEND_URL
}));

app.use(express.json());

app.use((req, res, next) => {
    console.log(`${req.method} ${req.url}`);
    next();
});

// Day 14: carrier tracking webhook
app.use("/webhooks", webhookRoutes);
app.use("/auth", authRoutes);
// Existing REST routes
app.use("/orders", orderRoutes);
app.use("/sellers", sellerRoutes);
app.use("/carriers", carrierRoutes);

const PORT = process.env.PORT || 3000;

const startServer = async () => {
    await connectDB();
    await connectPostgres();

    await apolloServer.start();

    app.use(
        "/graphql",
        expressMiddleware(apolloServer, {
            context: async ({ req }) => {
                const authHeader = req.headers.authorization;

                // Public GraphQL operations may have no token.
                if (!authHeader) {
                    return { seller: null };
                }

                if (!authHeader.startsWith("Bearer ")) {
                    throw new GraphQLError("Invalid authorization header", {
                        extensions: { code: "UNAUTHENTICATED" }
                    });
                }

                try {
                    if (!process.env.JWT_SECRET) {
                        throw new Error("JWT_SECRET is not configured");
                    }

                    const token = authHeader.slice(7).trim();
                    const decoded = jwt.verify(token, process.env.JWT_SECRET);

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
                        throw new Error("Seller account is inactive or unavailable");
                    }

                    return { seller: result.rows[0] };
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

                    if (error.message === "JWT_SECRET is not configured") {
                        throw error;
                    }

                    throw new GraphQLError(
                        "Authentication failed. Please log in again.",
                        { extensions: { code: "UNAUTHENTICATED" } }
                    );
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
        console.error("Server Error:", err);

        if (res.headersSent) {
            return next(err);
        }

        if (err.type === "entity.parse.failed") {
            return res.status(400).json({
                success: false,
                message: "Invalid JSON format"
            });
        }

        if (err.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: Object.values(err.errors).map(
                    error => error.message
                )
            });
        }

        if (err.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Duplicate value already exists"
            });
        }

        if (err.name === "CastError") {
            return res.status(400).json({
                success: false,
                message: "Invalid data format"
            });
        }

        if (err.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "Record already exists"
            });
        }

        if (err.code === "23503") {
            return res.status(409).json({
                success: false,
                message: "Cannot modify or delete this record because it is referenced by another record"
            });
        }

        if (err.code === "23502" || err.code === "22P02") {
            return res.status(400).json({
                success: false,
                message: "Invalid or missing database field"
            });
        }

        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    });

    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
        console.log(`GraphQL endpoint: http://localhost:${PORT}/graphql`);
        console.log(`Carrier webhook: http://localhost:${PORT}/webhooks/carrier`);
    });
};

startServer();
