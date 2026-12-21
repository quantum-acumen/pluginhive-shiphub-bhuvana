import mongoose from "mongoose";
import dotenv from "dotenv";
import writeLog from "../utils/logger.js";

dotenv.config();

const validateMongoUri = () => {
    const uri = process.env.MONGO_URI;

    if (!uri) {
        throw new Error("MONGO_URI is not configured");
    }

    if (process.env.NODE_ENV === "production") {
        const parsedUri = new URL(uri);
        if (!["mongodb:", "mongodb+srv:"].includes(parsedUri.protocol)) {
            throw new Error(
                "MONGO_URI must use mongodb:// or mongodb+srv://"
            );
        }
        if (
            ["localhost", "127.0.0.1", "::1"].includes(
                parsedUri.hostname
            )
        ) {
            throw new Error(
                "MONGO_URI must not use localhost in production"
            );
        }
    }

    return uri;
};

const connectDB = async () => {
    try {
        const mongoUri = validateMongoUri();

        await mongoose.connect(mongoUri);

        writeLog("info", "MongoDB connected successfully");
    }catch (error) {
        const serverErrors = [];

        if (error.reason?.servers) {
            for (const [address, server] of error.reason.servers) {
                serverErrors.push({
                    address,
                    errorName: server.error?.name,
                    errorMessage: server.error?.message
                });
            }
        }

        writeLog("error", "MongoDB connection failed", {
            errorName: error.name,
            errorCode: error.code,
            errorMessage: error.message,
            serverErrors
        });

        throw error;
    }
};

export default connectDB;