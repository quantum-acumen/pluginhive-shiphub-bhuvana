import mongoose from "mongoose";
import Shipment from "../models/shipment.js";
import TrackingEvent from "../models/trackingEvent.js";
import {
    isValidShipmentTransition,
    updateShipmentStatus
} from "./shipmentService.js";

const allowedEventTypes = [
    "PICKED_UP",
    "IN_TRANSIT",
    "DELIVERED"
];

const validateEvent = (event) => {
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

const updateEvent = async (event, values) => {
    Object.assign(event, values);
    await event.save();
};

export const processCarrierTrackingEvent = async (payload) => {
    const validationError = validateEvent(payload);

    if (validationError) {
        return {
            httpStatus: 400,
            body: {
                success: false,
                message: validationError
            }
        };
    }

    const eventData = {
        eventId: payload.eventId.trim(),
        carrierCode: payload.carrierCode.trim(),
        shipmentId: payload.shipmentId.trim(),
        trackingNumber: payload.trackingNumber.trim(),
        eventType: payload.eventType,
        eventTimestamp: new Date(payload.timestamp)
    };

    let event;

    try {
        event = await TrackingEvent.create(eventData);
    } catch (error) {
        if (error.code !== 11000) {
            throw error;
        }

        event = await TrackingEvent.findOne({
            eventId: eventData.eventId
        });

        if (!event) {
            throw error;
        }

        if (
            event.processingStatus === "PROCESSED" ||
            event.processingStatus === "IGNORED"
        ) {
            return {
                httpStatus: 200,
                body: {
                    success: true,
                    duplicate: true,
                    message: "Event was already processed",
                    eventId: event.eventId
                }
            };
        }

        // Another request may currently be processing this event.
        if (event.processingStatus === "PROCESSING") {
            return {
                httpStatus: 503,
                body: {
                    success: false,
                    message: "Event is currently being processed; retry later",
                    eventId: event.eventId
                }
            };
        }

        // A previous processing attempt failed. Allow a retry.
        event.processingStatus = "PROCESSING";
        event.attempts += 1;
        event.lastError = null;
        await event.save();
    }

    if (event.processingStatus === "RECEIVED") {
        event.processingStatus = "PROCESSING";
        event.attempts += 1;
        await event.save();
    }

    try {
        const shipment = await Shipment.findOne({
            _id: eventData.shipmentId,
            carrierCode: eventData.carrierCode,
            trackingNumber: eventData.trackingNumber
        });

        if (!shipment) {
            await updateEvent(event, {
                processingStatus: "FAILED",
                lastError: "Matching shipment was not found"
            });

            return {
                httpStatus: 404,
                body: {
                    success: false,
                    message: "Shipment not found for this carrier and tracking number"
                }
            };
        }

        // A retry may arrive after the shipment update succeeded
        // but before the event record was marked PROCESSED.
        if (shipment.status === eventData.eventType) {
            await updateEvent(event, {
                processingStatus: "PROCESSED",
                processedAt: new Date(),
                lastError: null
            });

            return {
                httpStatus: 200,
                body: {
                    success: true,
                    duplicate: true,
                    message: "Shipment already has this status",
                    eventId: event.eventId
                }
            };
        }

        if (
            !isValidShipmentTransition(
                shipment.status,
                eventData.eventType
            )
        ) {
            const reason =
                `Event ${eventData.eventType} cannot be applied ` +
                `when shipment is ${shipment.status}`;

            await updateEvent(event, {
                processingStatus: "IGNORED",
                ignoredReason: reason,
                processedAt: new Date()
            });

            return {
                httpStatus: 200,
                body: {
                    success: true,
                    ignored: true,
                    message: reason,
                    eventId: event.eventId
                }
            };
        }

        await updateShipmentStatus(
            eventData.shipmentId,
            eventData.eventType
        );

        await updateEvent(event, {
            processingStatus: "PROCESSED",
            processedAt: new Date(),
            lastError: null
        });

        return {
            httpStatus: 200,
            body: {
                success: true,
                message: "Tracking event processed successfully",
                eventId: event.eventId,
                shipmentId: eventData.shipmentId,
                status: eventData.eventType
            }
        };
    } catch (error) {
        try {
            await updateEvent(event, {
                processingStatus: "FAILED",
                lastError: "Webhook processing failed"
            });
        } catch (saveError) {
            console.error("Unable to record webhook processing failure:", saveError);
        }

        throw error;
    }
};
