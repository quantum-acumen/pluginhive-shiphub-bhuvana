import mongoose from "mongoose";
import Shipment from "../models/shipment.js";
import Manifest from "../models/manifest.js";
import Order from "../models/order.js";
import logger from "../utils/logger.js";
import {
    generateCarrierLabel,
    createCarrierManifest
} from "./carrierFulfilmentService.js";

import { pdfExists, uploadPdf } from "./s3StorageService.js";
import { publishShipmentStatusChanged } from "./orderTrackingEventPublisher.js";
import { labelsCreatedTotal } from "../utils/metrics.js";
/* -------------------- SHIPMENT STATUS TRANSITIONS -------------------- */
export const allowedTransitions = {
    PENDING: ["LABEL_CREATED", "LABEL_FAILED", "CANCELLED"],
    LABEL_FAILED: ["LABEL_CREATED", "CANCELLED"],
    LABEL_CREATED: ["MANIFESTED", "CANCELLED"],
    MANIFESTED: ["PICKED_UP"],
    PICKED_UP: ["IN_TRANSIT"],
    IN_TRANSIT: ["DELIVERED"],
    DELIVERED: [],
    CANCELLED: []
};

export const isValidShipmentTransition = (current, next) => {
    return (allowedTransitions[current] || []).includes(next);
};

/* -------------------- ORDER STATUS MAPPING -------------------- */

// Shipment status -> Order status
const orderStatusForShipment = {
    PENDING: "PENDING",
    LABEL_CREATED: "PROCESSING",
    LABEL_FAILED: "PROCESSING",
    MANIFESTED: "PROCESSING",
    PICKED_UP: "SHIPPED",
    IN_TRANSIT: "SHIPPED",
    DELIVERED: "DELIVERED",
    CANCELLED: "CANCELLED"
};
const publishShipmentProjectionEvent = async (shipment, correlationId) => {
    try {
        const order = await Order.findOne({ id: shipment.orderId });

        if (!order) {
            throw new Error(`Order not found: ${shipment.orderId}`);
        }

        await publishShipmentStatusChanged({ // event
            orderId: order.id,
            sellerId: order.sellerId,
            shipmentId: String(shipment._id),
            shipmentStatus: shipment.status,
            orderStatus: order.status,
            carrier: shipment.carrierName,
            trackingNumber: shipment.trackingNumber,
            statusVersion: shipment.statusHistory.length,
            correlationId
        });
    } catch (error) {
        logger("error", "Failed to publish shipment projection event", {
            orderId: shipment.orderId,
            shipmentId: String(shipment._id),
            error: error.message
        });
    }
};
const updateOrderStatus = async (orderId, shipmentStatus) => {
    const orderStatus = orderStatusForShipment[shipmentStatus];

    if (!orderStatus) {
        throw new Error(
            `No order status mapping found for shipment status: ${shipmentStatus}`
        );
    }

    await Order.findOneAndUpdate(
        { id: orderId },
        {
            $set: {
                status: orderStatus
            }
        },
        {
            runValidators: true
        }
    );
};

/* -------------------- SHIPMENT HISTORY -------------------- */

const addHistory = (shipment, status, note, eventId = undefined) => {
    shipment.status = status;

    shipment.statusHistory.push({
        status,
        note,
        changedAt: new Date(),
        ...(eventId ? { eventId } : {})
    });
};

/* -------------------- GET SHIPMENT -------------------- */

export const getShipmentById = async (shipmentId) => {
    if (!mongoose.isValidObjectId(shipmentId)) {
        throw new Error("Invalid shipment ID");
    }

    return Shipment.findById(shipmentId);
};

export const getShipmentByOrderId = async (orderId) => {
    return Shipment.findOne({ orderId });
};

/* -------------------- GENERATE SHIPPING LABEL -------------------- */

export const generateShippingLabel = async (order, pickup, correlationId) => {
    if (!order.selectedShippingRate) {
        throw new Error(
            "Select a shipping service before generating a label"
        );
    }

    if (order.status === "CANCELLED") {
        throw new Error(
            "Cannot generate a label for a cancelled order"
        );
    }

    let shipment = await Shipment.findOne({
        orderId: order.id
    });

    // Avoid a duplicate label request unless the shipment says LABEL_CREATED
    // but its PDF has disappeared from S3. In that recovery case, rebuild the
    // PDF under the existing shipment key.
    if (
        shipment &&
        shipment.status !== "LABEL_FAILED" &&
        shipment.status !== "PENDING"
    ) {
        const canRepairMissingLabel =
            shipment.status === "LABEL_CREATED" && !shipment.manifestId;
        const storedLabelExists = canRepairMissingLabel &&
            shipment.labelS3Key &&
            await pdfExists(shipment.labelS3Key);

        if (!canRepairMissingLabel || storedLabelExists) {
            return shipment;
        }

        logger("warn", "Rebuilding missing stored shipping label", {
            orderId: order.id,
            shipmentId: String(shipment._id)
        });
    }

    if (!shipment) {
        shipment = await Shipment.create({
            orderId: order.id,
            carrierCode: order.selectedShippingRate.carrierCode,
            carrierName: order.selectedShippingRate.carrierName,
            serviceType: order.selectedShippingRate.serviceType,
            price: order.selectedShippingRate.price,
            currency: order.selectedShippingRate.currency,
            estimatedDeliveryDays:
                order.selectedShippingRate.estimatedDeliveryDays,
            pickupAddress: {
                city: pickup.city,
                postalCode: pickup.pickupPincode
            },
            deliveryAddress: {
                street: order.shippingAddress.street,
                city: order.shippingAddress.city,
                state: order.shippingAddress.state,
                postalCode: order.shippingAddress.postalCode,
                country: order.shippingAddress.country
            },
            packageDetails: order.packageDetails,
            status: "PENDING",
            statusHistory: [
                {
                    status: "PENDING",
                    note: "Shipment created",
                    changedAt: new Date()
                }
            ]
        });
    } else {
        if (
            shipment.carrierCode !==
                order.selectedShippingRate.carrierCode ||
            shipment.serviceType !==
                order.selectedShippingRate.serviceType
        ) {
            throw new Error(
                "The selected carrier cannot be changed after shipment creation"
            );
        }
    }

    try {
        // Ask the carrier service to generate the label.
        const label = await generateCarrierLabel({
            shipmentId: String(shipment._id),
            orderId: order.id,
            carrierCode: shipment.carrierCode,
            carrierName: shipment.carrierName,
            serviceType: shipment.serviceType,
            pickup: shipment.pickupAddress,
            delivery: shipment.deliveryAddress,
            packageDetails: shipment.packageDetails,
            correlationId
        });

        // Upload the actual PDF to the private S3 bucket.
        const labelS3Key = `labels/${shipment._id}.pdf`;
        await uploadPdf({
            key: labelS3Key,
            base64Data: label.labelPdfBase64
        });

        // Store the S3 key, not a permanent signed URL.
        shipment.labelS3Key = labelS3Key; //where stord
        shipment.trackingNumber = label.trackingNumber;
        shipment.labelReference = label.labelReference;
        shipment.labelUrl = label.labelUrl;
        shipment.labelError = null;

        addHistory(
            shipment,
            "LABEL_CREATED",
            "Shipping label generated successfully"
        );

        await shipment.save();
        labelsCreatedTotal.inc();

        // Update the corresponding order.
        await Order.findOneAndUpdate(
            { id: order.id },
            {
                $set: {
                    status: "PROCESSING",
                    trackingNumber: label.trackingNumber,
                    carrier: shipment.carrierName
                }
            }
        );

        await publishShipmentProjectionEvent(shipment);

        return shipment;

    } catch (error) {
        shipment.labelError = error.message;
        addHistory(
            shipment,
            "LABEL_FAILED",
            error.message
        );

        await shipment.save();

        await updateOrderStatus(
            order.id,
            "LABEL_FAILED"
        );

        await publishShipmentProjectionEvent(shipment);

        throw error;

    
    }
};

/* -------------------- UPDATE SHIPMENT STATUS -------------------- */

export const updateShipmentStatus = async (
    shipmentId,
    nextStatus
) => {
    if (!mongoose.isValidObjectId(shipmentId)) {
        throw new Error("Invalid shipment ID");
    }

    const shipment = await Shipment.findById(shipmentId);

    if (!shipment) {
        throw new Error("Shipment not found");
    }

    if (!isValidShipmentTransition(shipment.status, nextStatus)) {
        throw new Error(
            `Invalid shipment transition: ${shipment.status} to ${nextStatus}`
        );
    }

    addHistory(
        shipment,
        nextStatus,
        `Shipment status changed to ${nextStatus}`
    );

    await shipment.save();

    await updateOrderStatus(
        shipment.orderId,
        nextStatus
    );

    await publishShipmentProjectionEvent(shipment);

    return shipment;

};

/* -------------------- CREATE SHIPMENT MANIFEST -------------------- */

export const createShipmentManifest = async (shipmentIds, correlationId) => {
    if (!Array.isArray(shipmentIds) || shipmentIds.length === 0) {
        throw new Error("At least one shipment is required");
    }

    const uniqueIds = [
        ...new Set(shipmentIds.map(String))
    ];

    if (uniqueIds.length !== shipmentIds.length) {
        throw new Error("Duplicate shipment IDs are not allowed");
    }

    if (!uniqueIds.every(mongoose.isValidObjectId)) {
        throw new Error("One or more shipment IDs are invalid");
    }

    const shipments = await Shipment.find({
        _id: {
            $in: uniqueIds
        }
    });

    if (shipments.length !== uniqueIds.length) {
        throw new Error("One or more shipments were not found");
    }

    const first = shipments[0];

    if (shipments.some(s => s.status !== "LABEL_CREATED")) {
        throw new Error(
            "Only shipments with LABEL_CREATED status can be manifested"
        );
    }

    if (
        shipments.some(s => s.carrierCode !== first.carrierCode)
    ) {
        throw new Error(
            "All shipments must use the same carrier"
        );
    }

    if (shipments.some(s => s.manifestId)) {
        throw new Error(
            "A shipment is already assigned to a manifest"
        );
    }
    // Request manifest generation from the carrier.
    const carrierManifest = await createCarrierManifest({   // recv pdf
        carrierCode: first.carrierCode,
        shipmentIds: shipments.map(s => String(s._id)),
        trackingNumbers: shipments.map(s => s.trackingNumber)
    });
    // Upload the actual manifest PDF to S3.
    const manifestS3Key =
        `manifests/${carrierManifest.manifestReference}.pdf`;  //file name
    await uploadPdf({
        key: manifestS3Key,
        base64Data: carrierManifest.manifestPdfBase64
    });

    // Save manifest information and its S3 object key.
    const manifest = await Manifest.create({
        manifestReference: carrierManifest.manifestReference,
        carrierCode: first.carrierCode,
        carrierName: first.carrierName,
        shipmentIds: shipments.map(s => s._id),
        trackingNumbers: shipments.map(s => s.trackingNumber),
        shipmentCount: shipments.length,
        manifestS3Key
    });

    // Attach the manifest to every shipment.
    for (const shipment of shipments) {
        shipment.manifestId = manifest._id;

        addHistory(
            shipment,
            "MANIFESTED",
            `Added to manifest ${manifest.manifestReference}`
        );

        await shipment.save();

        await updateOrderStatus(
            shipment.orderId,
            "MANIFESTED"
        );
        await publishShipmentProjectionEvent(shipment, correlationId);
    }

    return manifest;
};

/* -------------------- GET MANIFEST -------------------- */

export const getManifestById = async (id) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new Error("Invalid manifest ID");
    }

    return Manifest.findById(id);
};

/* -------------------- APPLY CARRIER TRACKING EVENT -------------------- */

export const applyCarrierTrackingEvent = async ({
    shipmentId,
    carrierCode,
    trackingNumber,
    eventId,
    nextStatus,
    correlationId
}) => {
    if (!mongoose.isValidObjectId(shipmentId)) {
        throw new Error("Invalid shipment ID");
    }

    const shipment = await Shipment.findOne({
        _id: shipmentId,
        carrierCode,
        trackingNumber
    });

    if (!shipment) {
        return {
            outcome: "NOT_FOUND"
        };
    }

    // Check whether this exact event was already applied.
    const alreadyApplied = shipment.statusHistory.some(
        history => history.eventId === eventId
    );

    if (alreadyApplied) {
        return {
            outcome: "DUPLICATE",
            shipment
        };
    }

    if (!isValidShipmentTransition(shipment.status, nextStatus)) {
        return {
            outcome: "INVALID_TRANSITION",
            currentStatus: shipment.status,
            nextStatus
        };
    }

    const previousStatus = shipment.status; //add new status

    // Atomic update: only one worker can apply this event.
    const updatedShipment = await Shipment.findOneAndUpdate( //find corrext doc
        {
            _id: shipmentId,
            carrierCode,
            trackingNumber,
            status: previousStatus,
            "statusHistory.eventId": {
                $ne: eventId
            }
        },
        {
            $set: {
                status: nextStatus
            },
            $push: { //push to status history
                statusHistory: {
                    eventId,
                    status: nextStatus,
                    note: `Carrier tracking event ${eventId} applied`,
                    changedAt: new Date()
                }
            }
        },
        {
            new: true,
            runValidators: true
        }
    );

    if (updatedShipment) {
        await updateOrderStatus(
            updatedShipment.orderId,
            nextStatus
        );

        await publishShipmentProjectionEvent(updatedShipment, correlationId);

        return {
            outcome: "APPLIED",
            shipment: updatedShipment
        };
    }

    // Another worker may have applied this event first.
    const latestShipment = await Shipment.findById(shipmentId);

    if (
        latestShipment?.statusHistory.some(
            history => history.eventId === eventId
        )
    ) {
        return {
            outcome: "DUPLICATE",
            shipment: latestShipment
        };
    }

    return {
        outcome: "CONFLICT",
        currentStatus: latestShipment?.status
    };
};
