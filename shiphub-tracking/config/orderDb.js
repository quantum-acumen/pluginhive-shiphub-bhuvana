import mongoose from "mongoose";
import orderStatusViewSchema from "../models/orderStatusView.js";
import log from "../utils/logger.js";

const ORDER_MONGO_URI =
    process.env.ORDER_MONGO_URI ||
    "mongodb://127.0.0.1:27017/shiphub";

export const orderConnection = mongoose.createConnection(
    ORDER_MONGO_URI
);

export const connectOrderDB = async () => {
    await orderConnection.asPromise();

    log("info", "Order projection database connected", {
        database: orderConnection.name,
        outcome: "CONNECTED"
    });
};

export const OrderStatusView =
    orderConnection.model(
        "OrderStatusView",
        orderStatusViewSchema
    );