import mongoose from "mongoose";
import dotenv from "dotenv";
import writeLog from "../utils/logger.js";
dotenv.config();
const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        writeLog("info", "MongoDB connected successfully");
    } catch (error) {
        writeLog("error", "MongoDB connection failed", {
            error: error.message
        });
        process.exit(1);
    }
};
export default connectDB;