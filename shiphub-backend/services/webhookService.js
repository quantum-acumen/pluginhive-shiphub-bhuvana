
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import TrackingEvent from "../models/trackingEvent.js";

import {
    applyCarrierTrackingEvent
} from "./shipmentService.js";
import writeLog from "../utils/logger.js";
const allowedEventTypes = [
    "PICKED_UP",
    "IN_TRANSIT",
    "DELIVERED"
];

// Longer than the worker's 60-second SQS visibility timeout.
const PROCESSING_LEASE_MS = 70 * 1000;

export const validateCarrierTrackingEvent = (event) => {
    if (!event || typeof event !== "object" || Array.isArray(event)) {
        return "Request body must be a JSON object";
    }

    const requiredStrings = [
        "eventId",
        "carrierCode",
        "shipmentId",
        "trackingNumber",
        "eventType",
        "timestamp"
    ];

    for (const field of requiredStrings) {
        if (
            typeof event[field] !== "string" ||
            event[field].trim().length === 0
        ) {
            return `${field} is required and must be a non-empty string`;
        }
    }

    if (!allowedEventTypes.includes(event.eventType)) {
        return "Invalid eventType";
    }

    if (!mongoose.isValidObjectId(event.shipmentId)) {
        return "Invalid shipmentId";
    }

    if (Number.isNaN(Date.parse(event.timestamp))) {
        return "Invalid event timestamp";
    }

    return null;
};

// Only the worker holding the current claim token
// can update the processing result.
const markEvent = async (eventId, claimToken, values) => {
    const result = await TrackingEvent.updateOne(
        {
            eventId,
            claimToken,
            processingStatus: "PROCESSING"
        },
        {
            $set: {
                ...values,
                leaseExpiresAt: null
            },
            $unset: {
                claimToken: ""
            }
        }
    );

    if (
        result.matchedCount === 0 ||
        (
            result.matchedCount == null &&
            result.modifiedCount === 0
        )
    ) {
        throw new Error(
            "Processing lease lost: worker no longer owns this event"
        );
    }

    return true;
};
const claimEvent = async (eventId) => {  // one worker can process to only one event at a time 
    const now = new Date();
    const claimToken = randomUUID();

    const event = await TrackingEvent.findOneAndUpdate(
        {
            eventId,
            $or: [
                { processingStatus: "RECEIVED" },
                { processingStatus: "RETRYABLE" },
                {
                    processingStatus: "PROCESSING",
                    leaseExpiresAt: { $lte: now }
                }
            ]
        },
        {
            $set: {
                processingStatus: "PROCESSING",
                claimToken,
                leaseExpiresAt: new Date(
                    now.getTime() + PROCESSING_LEASE_MS
                ),
                failureType: null,
                lastError: null
            },
            $inc: {
                attempts: 1
            }
        },
        {
            new: true
        }
    );

    return event;
};

export const processCarrierTrackingEvent = async (payload) => {
    const validationError = validateCarrierTrackingEvent(payload);

    if (validationError) {
        return {
            httpStatus: 400,
            body: {
                success: false,
                message: validationError,
                failureType: "PERMANENT"
            }
        };
    }

    const eventData = {
        eventId: payload.eventId.trim(),
        correlationId: payload.correlationId,
        carrierCode: payload.carrierCode.trim(),
        shipmentId: payload.shipmentId.trim(),
        trackingNumber: payload.trackingNumber.trim(),
        eventType: payload.eventType,
        eventTimestamp: new Date(payload.timestamp)
    };

    // Create the durable event record.
    // The unique index prevents duplicate records.
    try {
        await TrackingEvent.create(eventData);
    } catch (error) {
        if (error.code !== 11000) {
            throw error;
        }
    }

    // Only one worker can acquire the active claim.
    const event = await claimEvent(eventData.eventId);

    if (!event) {
        const existingEvent = await TrackingEvent.findOne({
            eventId: eventData.eventId
        });

        if (!existingEvent) {
            throw new Error(
                "Tracking event record could not be found"
            );
        }

        if (
            [
                "PROCESSED",
                "IGNORED",
                "REJECTED"
            ].includes(existingEvent.processingStatus)
        ) {
            return {
                httpStatus: 200,
                body: {
                    success: true,
                    duplicate: true,
                    message: "Event was already handled",
                    eventId: eventData.eventId
                }
            };
        }

        return {
            httpStatus: 503,
            body: {
                success: false,
                message: "Event is currently being processed; retry later",
                eventId: eventData.eventId
            }
        };
    }

    const claimToken = event.claimToken;

    if (!claimToken) {
        throw new Error("Worker claim token is missing");
    }

    try {
        const result = await applyCarrierTrackingEvent({
            shipmentId: eventData.shipmentId,
            carrierCode: eventData.carrierCode,
            trackingNumber: eventData.trackingNumber,
            eventId: eventData.eventId,
            nextStatus: eventData.eventType,
            correlationId: eventData.correlationId
        });

        if (result.outcome === "NOT_FOUND") {
            await markEvent(eventData.eventId, claimToken, {
                processingStatus: "REJECTED",
                failureType: "PERMANENT",
                lastError: "Matching shipment was not found"
            });

            return {
                httpStatus: 400,
                body: {
                    success: false,
                    permanent: true,
                    message: "Shipment not found for this carrier and tracking number",
                    eventId: eventData.eventId
                }
            };
        }

        if (result.outcome === "INVALID_TRANSITION") {
            const reason =
                `Event ${eventData.eventType} cannot be applied ` +
                `when shipment is ${result.currentStatus}`;

            await markEvent(eventData.eventId, claimToken, {
                processingStatus: "IGNORED",
                failureType: "PERMANENT",
                ignoredReason: reason,
                processedAt: new Date()
            });

            return {
                httpStatus: 200,
                body: {
                    success: true,
                    ignored: true,
                    message: reason,
                    eventId: eventData.eventId
                }
            };
        }

        if (result.outcome === "CONFLICT") {
            throw new Error(
                `Shipment status changed concurrently to ${result.currentStatus}`
            );
        }

        if (
            result.outcome === "APPLIED" ||
            result.outcome === "DUPLICATE"
        ) {
            await markEvent(eventData.eventId, claimToken, {
                processingStatus: "PROCESSED",
                failureType: null,
                lastError: null,
                processedAt: new Date()
            });

            return {
                httpStatus: 200,
                body: {
                    success: true,
                    applied: result.outcome === "APPLIED",
                    duplicate: result.outcome === "DUPLICATE",
                    message: result.outcome === "DUPLICATE"
                        ? "Event was already applied"
                        : "Tracking event processed successfully",
                    eventId: eventData.eventId,
                    shipmentId: eventData.shipmentId,
                    status: eventData.eventType
                }
            };
        }

        throw new Error(
            `Unknown event processing outcome: ${result.outcome}`
        );

    } catch (error) {
        try {
            await markEvent(eventData.eventId, claimToken, {
                processingStatus: "RETRYABLE",
                failureType: "TEMPORARY",
                lastError: error.message
            });
        } catch (saveError) {
            writeLog("error", "Unable to record temporary tracking failure", {
                error: saveError.message
            });
        }

        throw error;
    }
};
