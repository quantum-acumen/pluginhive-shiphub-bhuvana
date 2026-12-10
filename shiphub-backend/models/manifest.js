import mongoose from "mongoose";
const manifestSchema = new mongoose.Schema({
    manifestReference: {
        type: String,
        required: true,
        unique: true
    },
    carrierCode: {
        type: String,
        required: true
    },
    carrierName: {
        type: String,
        required: true
    },
    shipmentIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Shipment"
    }],

    trackingNumbers: [{
        type: String
    }],

    shipmentCount: {
        type: Number,
        required: true
    },
    manifestS3Key: {
        type: String,
        default: null
    },
}, {
    timestamps: true
});

const Manifest = mongoose.model("Manifest", manifestSchema);

export default Manifest;
