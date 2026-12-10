import mongoose from "mongoose";
const shipmentStatusValues = [
    "PENDING",
    "LABEL_CREATED",
    "LABEL_FAILED",
    "MANIFESTED",
    "PICKED_UP",
    "IN_TRANSIT",
    "DELIVERED",
    "CANCELLED"
];
const statusHistorySchema = new mongoose.Schema({
    status: {
        type: String,
        enum: shipmentStatusValues,
        required: true
    },
    note: {
        type: String,
        default: ""
    },
    changedAt: {
        type: Date,
        default: Date.now
    },
    eventId: {
        type: String,
        default: null
    },
}, { _id: false });
const shipmentSchema = new mongoose.Schema({
    orderId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },

    carrierCode: {
        type: String,
        required: true
    },

    carrierName: {
        type: String,
        required: true
    },

    serviceType: {
        type: String,
        required: true
    },

    price: {
        type: Number,
        required: true
    },

    currency: {
        type: String,
        required: true
    },

    estimatedDeliveryDays: {
        type: Number,
        required: true
    },

    pickupAddress: {
        city: String,
        postalCode: String
    },

    deliveryAddress: {
        street: String,
        city: String,
        state: String,
        postalCode: String,
        country: String
    },

    packageDetails: {
        weightKg: Number,
        lengthCm: Number,
        widthCm: Number,
        heightCm: Number
    },

    trackingNumber: {
        type: String,
        default: null
    },

    labelReference: {
        type: String,
        default: null
    },

    labelUrl: {
        type: String,
        default: null
    },
    labelS3Key: {
        type: String,
        default: null
    },
    status: {
        type: String,
        enum: shipmentStatusValues,
        default: "PENDING",
        required: true
    },

    statusHistory: {
        type: [statusHistorySchema],
        default: []
    },

    labelError: {
        type: String,
        default: null
    },

    manifestId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Manifest",
        default: null
    }
}, {
    timestamps: true
});
shipmentSchema.index({ status: 1, createdAt: -1 });
const Shipment = mongoose.model("Shipment", shipmentSchema);
export default Shipment;
