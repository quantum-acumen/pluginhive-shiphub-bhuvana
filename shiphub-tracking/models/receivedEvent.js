
import mongoose from "mongoose";

const receivedEventSchema = new mongoose.Schema({
    eventId: {
        type: String,
        required: true,
        unique: true
    },
    eventName: {
        type: String,
        required: true
    },
    version: {
        type: Number,
        required: true
    },
    correlationId: {
        type: String,
        required: true
    },
    occurredAt: {
        type: Date,
        required: true
    },
    data: {
        type: mongoose.Schema.Types.Mixed,
        required: true
    }
}, {
    timestamps: true
});

export default mongoose.model("ReceivedEvent", receivedEventSchema);
