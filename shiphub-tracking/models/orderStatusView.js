import mongoose from "mongoose";

const orderStatusViewSchema = new mongoose.Schema(
    {
        orderId: {
            type: String,
            required: true,
            unique: true
        },
        sellerId: {
            type: Number,
            required: true,
            index: true
        },
        customer: {
            type: mongoose.Schema.Types.Mixed
        },
        product: {
            type: mongoose.Schema.Types.Mixed
        },
        orderStatus: {
            type: String,
            default: "PENDING"
        },
        shipmentStatus: {
            type: String,
            default: "PENDING"
        },
        carrier: String,
        trackingNumber: String,
        shipmentStatusVersion: {
            type: Number,
            default: 0
        },
        orderStatusVersion: {
            type: Number,
            default: 0
        },
        orderCreatedAt: Date,
        lastEventAt: Date,
        projectedAt: Date
    },
    {
        timestamps: true,
        collection: "order_status_view"
    }
);

orderStatusViewSchema.index({
    sellerId: 1,
    orderCreatedAt: -1
});

export default orderStatusViewSchema;