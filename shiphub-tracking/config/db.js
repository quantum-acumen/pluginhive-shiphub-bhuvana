import mongoose from "mongoose";
import writeLog from "../utils/logger.js";

const MONGO_URI =
    process.env.MONGO_URI ||
    "mongodb://127.0.0.1:27017/shiphub_tracking";

const connectDB = async () => {
    const maxAttempts = 10;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            await mongoose.connect(MONGO_URI, {
                serverSelectionTimeoutMS: 5000
            });

            writeLog("info", "Tracking Service connected to MongoDB");

            return;
        } catch (error) {
            writeLog("error", "MongoDB connection attempt failed", {
                attempt,
                error: error.message
            });

            if (attempt === maxAttempts) {
                throw error;
            }

            await new Promise(resolve =>
                setTimeout(resolve, 3000)
            );
        }
    }
};

export default connectDB;
