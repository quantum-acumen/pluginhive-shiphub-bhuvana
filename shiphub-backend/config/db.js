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
    } catch (error) {
        writeLog("error", "MongoDB connection failed", {
            error: error.message
        });

        throw error;
    }
};

export default connectDB;