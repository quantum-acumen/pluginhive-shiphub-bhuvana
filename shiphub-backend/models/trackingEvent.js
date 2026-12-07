
import mongoose from "mongoose";

const trackingEventSchema = new mongoose.Schema({
    eventId: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },

    carrierCode: {
        type: String,
        required: true,
        trim: true
    },

    shipmentId: {
        type: String,
        required: true,
        index: true
    },

    trackingNumber: {
        type: String,
        required: true,
        trim: true
    },

    eventType: {
        type: String,
        enum: ["PICKED_UP", "IN_TRANSIT", "DELIVERED"],
        required: true
    },

    eventTimestamp: {
        type: Date,
        required: true
    },

    processingStatus: {
        type: String,
        enum: ["RECEIVED", "PROCESSING", "PROCESSED", "IGNORED", "FAILED"],
        default: "RECEIVED",
        required: true
    },

    attempts: {
        type: Number,
        default: 0
    },

    lastError: {
        type: String,
        default: null
    },

    ignoredReason: {
        type: String,
        default: null
    },

    receivedAt: {
        type: Date,
        default: Date.now
    },

    processedAt: {
        type: Date,
        default: null
    }
}, {
    timestamps: true
});

trackingEventSchema.index({ shipmentId: 1, eventTimestamp: -1 });


const TrackingEvent = mongoose.model("TrackingEvent", trackingEventSchema);

export default TrackingEvent;
