import mongoose from "mongoose";
const orderSchema = new mongoose.Schema(
    {
        id: {
            type: String,
            unique: true,
            trim: true,
            required: true
        },
        customer: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 100
        },
        product: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 150
        },
        sellerId: {
            type: Number,
        },
        status: {
            type: String,
            enum: [
                "PENDING",
                "PROCESSING",
                "SHIPPED",
                "DELIVERED",
                "CANCELLED"
            ],
            default: "PENDING"
        },
        shippingAddress: {
            street: {
                type: String,
                trim: true
            },
            city: {
                type: String,
                trim: true
            },
            state: {
                type: String,
                trim: true
            },
            postalCode: {
                type: String,
                trim: true
            },
            country: {
                type: String,
                trim: true
            }
        },

        trackingNumber: {
            type: String,
            trim: true
        },

        carrier: {
            type: String,
            trim: true
        },
        idempotencyKey: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },
    },
    {
        timestamps: true
    }
);
orderSchema.index({ status: 1, createdAt: -1 });
const Order = mongoose.model("Order", orderSchema);
export default Order;