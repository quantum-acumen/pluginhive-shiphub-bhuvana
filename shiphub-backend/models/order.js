
import mongoose from "mongoose";
// Package dimensions schema
const packageDetailsSchema = new mongoose.Schema(
    {
        weightKg: {
            type: Number,
            required: true,
            min: 0.01
        },
        lengthCm: {
            type: Number,
            required: true,
            min: 0.1
        },
        widthCm: {
            type: Number,
            required: true,
            min: 0.1
        },
        heightCm: {
            type: Number,
            required: true,
            min: 0.1
        }
    },
    { _id: false }
);
// Selected shipping service schema
const selectedShippingRateSchema = new mongoose.Schema(
    {
        carrierCode: {
            type: String,
            required: true,
            trim: true
        },
        carrierName: {
            type: String,
            required: true,
            trim: true
        },
        serviceType: {
            type: String,
            required: true,
            trim: true
        },
        price: {
            type: Number,
            required: true,
            min: 0
        },
        currency: {
            type: String,
            required: true,
            trim: true
        },
        estimatedDeliveryDays: {
            type: Number,
            required: true,
            min: 1
        },
        selectedAt: {
            type: Date
        }
    },
    { _id: false }
);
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
            type: Number
        },
        orderStatusVersion: {
            type: Number,
            default: 0,
            min: 0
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

        // NEW: Store package dimensions
        packageDetails: {
            type: packageDetailsSchema,
            default: undefined
        },

        // NEW: Store the selected carrier service
        selectedShippingRate: {
            type: selectedShippingRateSchema,
            default: undefined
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
        }
    },
    {
        timestamps: true
    }
);
// Seller-specific order listing and status filtering
orderSchema.index({
    sellerId: 1,
    status: 1,
    createdAt: -1
});

// Seller-specific carrier filtering
orderSchema.index({
    sellerId: 1,
    carrier: 1,
    createdAt: -1
});

// Seller-specific tracking number lookup
orderSchema.index({
    sellerId: 1,
    trackingNumber: 1
});

// Seller-specific date filtering
orderSchema.index({
    sellerId: 1,
    createdAt: -1
});
const Order = mongoose.model("Order", orderSchema);
export default Order;
