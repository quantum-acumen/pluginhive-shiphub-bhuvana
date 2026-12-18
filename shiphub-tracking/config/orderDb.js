import mongoose from "mongoose";
import orderStatusViewSchema from "../models/orderStatusView.js";
import log from "../utils/logger.js";
import { ORDER_MONGO_URI } from "./databaseConfig.js";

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