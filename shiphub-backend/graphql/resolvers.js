import { GraphQLError } from "graphql";
import { createOrder, getAllOrders, getOrderById, updateOrder, saveSelectedShippingRate} from "../services/orderService.js";
import { getAllSellers, getSellerById, updateSeller, deleteSeller} from "../services/sellerService.js";
import { getAllCarriers, getCarrierById, getAvailableCarrierCodesForSeller, createCarrier, updateCarrier, deleteCarrier} from "../services/carrierService.js";
import { getShippingRates } from "../services/carrierRateService.js";
import { generateShippingLabel, updateShipmentStatus, createShipmentManifest, getShipmentByOrderId, getShipmentById, getManifestById} from "../services/shipmentService.js";
import postgresPool from "../config/postgres.js";
import mongoose from "mongoose";
import TrackingEvent from "../models/trackingEvent.js";
import OrderStatusView from "../models/orderStatusView.js";
import { publishOrderReadyForShipment } from "../services/orderTrackingEventPublisher.js";
import { createSignedPdfUrl } from "../services/s3StorageService.js";
import log from "../utils/logger.js";
import { isSearchEnabled, searchOrdersByText } from "../services/searchService.js";
const validOrderId = (id) =>
    /^ORD-(?:[0-9]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(id);
const parseSellerId = (id) => {
    const sellerId = Number(id);
    if (!Number.isSafeInteger(sellerId) || sellerId <= 0) {
        throw new GraphQLError("Invalid seller ID", {
            extensions: { code: "BAD_USER_INPUT" }
        });
    }
    return sellerId;
};
const parseCarrierId = (id) => {
    const carrierId = Number(id);
    if (!Number.isSafeInteger(carrierId) || carrierId <= 0) {
        throw new GraphQLError("Invalid carrier ID", {
            extensions: { code: "BAD_USER_INPUT" }
        });
    }
    return carrierId;
};
const validateShipment = (order) => {
    const address = order.shippingAddress;
    const pkg = order.packageDetails;
    if (
        !address?.city ||
        !address?.postalCode ||
        !/^\d{6}$/.test(address.postalCode)
    ) {
        throw new GraphQLError(
            "A delivery city and valid 6-digit postal code are required",
            { extensions: { code: "BAD_USER_INPUT" } }
        );
    }
    if (
        !pkg ||
        !["weightKg", "lengthCm", "widthCm", "heightCm"].every(   //builtin js array method
            (field) => Number.isFinite(pkg[field]) && pkg[field] > 0
        )
    ) {
        throw new GraphQLError(
            "Valid package weight and dimensions are required",
            { extensions: { code: "BAD_USER_INPUT" } }
        );
    }
};
const requireSeller = (context) => {
    if (!context?.seller) {
        throw new GraphQLError("Please log in to continue", {
            extensions: { code: "UNAUTHENTICATED" }
        });
    }
    return context.seller;
};
const requireAdmin = (context) => {
    if (!context?.admin) {
        throw new GraphQLError(
            "Administrator access is required for this operation",
            { extensions: { code: "FORBIDDEN" } }
        );
    }
    return context.admin;
};
const requireOwnedOrder = async (orderId, sellerId) => {
    const order = await getOrderById(orderId, sellerId);
    if (!order) {
        throw new GraphQLError("Order not found", {
            extensions: { code: "NOT_FOUND" }
        });
    }
    return order;
};
const requireOwnedShipment = async (shipmentId, sellerId) => {
    const shipment = await getShipmentById(shipmentId);
    if (!shipment) {
        throw new GraphQLError("Shipment not found", {
            extensions: { code: "NOT_FOUND" }
        });
    }
    await requireOwnedOrder(shipment.orderId, sellerId);
    return shipment;
};
const requireOwnedManifest = async (manifestId, sellerId) => {
    const manifest = await getManifestById(manifestId);
    if (!manifest) {
        throw new GraphQLError("Manifest not found", {
            extensions: { code: "NOT_FOUND" }
        });
    }
    for (const shipmentId of manifest.shipmentIds || []) {
        await requireOwnedShipment(String(shipmentId), sellerId);
    }
    return manifest;
};
const loadRatesForOrder = async (order, authenticatedSeller) => {  // req shipping rates
    if (!order) {
        throw new GraphQLError("Order not found", {
            extensions: { code: "NOT_FOUND" }
        });
    }
    if (!order.sellerId) {
        throw new GraphQLError("Order has no seller assigned", {
            extensions: { code: "BAD_USER_INPUT" }
        });
    }
    validateShipment(order);
    const seller = authenticatedSeller ||
        await getSellerById(Number(order.sellerId));
    if (!seller || !seller.is_active) {
        throw new GraphQLError("Seller not found or inactive", {
            extensions: { code: "BAD_USER_INPUT" }
        });
    }
    if (Number(seller.id) !== Number(order.sellerId)) {
        throw new GraphQLError("Order not found", {
            extensions: { code: "NOT_FOUND" }
        });
    }
    if (
        !seller.city ||
        !/^\d{6}$/.test(String(seller.pickup_pincode || ""))
    ) {
        throw new GraphQLError(
            "Seller pickup city and valid 6-digit pincode are required",
            { extensions: { code: "BAD_USER_INPUT" } }
        );
    }
    const allowedCarrierCodes = await getAvailableCarrierCodesForSeller(Number(order.sellerId));
    try {
        return await getShippingRates({
            pickup: {
                city: seller.city,
                pincode: String(seller.pickup_pincode)
            },
            delivery: {
                city: order.shippingAddress.city,
                pincode: order.shippingAddress.postalCode
            },
            packageDetails: {
                weightKg: order.packageDetails.weightKg,
                lengthCm: order.packageDetails.lengthCm,
                widthCm: order.packageDetails.widthCm,
                heightCm: order.packageDetails.heightCm
            },
            allowedCarrierCodes
        });
    } catch (error) {
        const code =
            error.code === "CARRIER_ALL_UNAVAILABLE" ||
            error.code === "CARRIER_TIMEOUT"
                ? "SERVICE_UNAVAILABLE"
                : "CARRIER_ERROR";

        throw new GraphQLError(error.message, {
            extensions: {
                code,
                unavailableCarriers: error.unavailableCarriers || []
            }
        });
    }
};
const loadPickupForShipment = async (order) => {
    if (!order.sellerId) {
        throw new GraphQLError("Order has no seller assigned", {
            extensions: { code: "BAD_USER_INPUT" }
        });
    }
    const result = await postgresPool.query(
        `SELECT city, pickup_pincode
         FROM sellers
         WHERE id = $1 AND is_active = TRUE`,
        [Number(order.sellerId)]
    );
    if (result.rows.length === 0) {
        throw new GraphQLError(
            "Active seller or pickup address not found",
            { extensions: { code: "BAD_USER_INPUT" } }
        );
    }
    const seller = result.rows[0];
    if (
        !seller.city ||
        !/^\d{6}$/.test(String(seller.pickup_pincode || ""))
    ) {
        throw new GraphQLError(
            "Seller pickup address is incomplete",
            { extensions: { code: "BAD_USER_INPUT" } }
        );
    }
    return {
        city: seller.city,
        pickupPincode: String(seller.pickup_pincode)
    };
};
const handleShipmentError = (error) => {
    if (error instanceof GraphQLError) {
        throw error;
    }
    const code =
        error.code === "CARRIER_UNAVAILABLE" ||
        error.code === "CARRIER_REQUEST_FAILED" ||
        error.code === "CARRIER_INVALID_RESPONSE" ||
        error.code === "CARRIER_TIMEOUT"
            ? "SERVICE_UNAVAILABLE"
            : error.message === "Shipment not found" ||
                error.message === "Manifest not found"
                ? "NOT_FOUND"
                : error.message?.includes("Invalid shipment transition")
                    ? "BAD_USER_INPUT"
                    : "BAD_USER_INPUT";

    throw new GraphQLError(
        "Unable to complete the shipment operation. Please try again.",
        { extensions: { code } }
    );
};
export const resolvers = {

    Query: {
        searchOrders: async (_, { q, status }, context) => {
            const text = typeof q === "string" ? q.trim() : "";
            if (!text || text.length > 150) {
                throw new GraphQLError("Search text must contain 1 to 150 characters", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }
            if (!isSearchEnabled()) {
                throw new GraphQLError("Order search is currently unavailable", {
                    extensions: { code: "SERVICE_UNAVAILABLE" }
                });
            }

            const sellerId = context?.admin
                ? null
                : Number(requireSeller(context).id);
            return searchOrdersByText(text, sellerId, status);
        },
        orderStatusViews: async (_, { limit = 6 }, context) => {
            const safeLimit = Number.isSafeInteger(limit)
                ? Math.min(Math.max(limit, 1), 20)
                : 6;
            const filter = context?.admin
                ? {}
                : { sellerId: Number(requireSeller(context).id) };

            return OrderStatusView.find(filter)
                .sort({ orderCreatedAt: -1 })
                .limit(safeLimit)
                .select({
                    orderId: 1,
                    orderStatus: 1,
                    shipmentStatus: 1,
                    carrier: 1,
                    trackingNumber: 1,
                    lastEventAt: 1,
                    projectedAt: 1,
                    updatedAt: 1
                })
                .lean();
        },
        orders: async (_, { status, page = 1, limit = 10 }, context) => {
            // Admin can view all orders
            if (context?.admin) {
                return await getAllOrders(status, page, limit);
            }

            // Sellers can view only their own orders
            const seller = requireSeller(context);

            return await getAllOrders(
                status,
                page,
                limit,
                seller.id
            );
        },
        order: async (_, { id }, context) => {
            const seller = requireSeller(context);

            if (!validOrderId(id)) {
                throw new GraphQLError("Invalid order ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            return await requireOwnedOrder(id, seller.id);
        },
        

        sellers: async (_, __, context) => {
            requireAdmin(context);
            return await getAllSellers();
        },

        seller: async (_, { id }, context) => {
            const currentSeller = requireSeller(context);
            const requestedSellerId = parseSellerId(id);

            if (Number(currentSeller.id) !== requestedSellerId) {
                throw new GraphQLError("Access denied", {
                    extensions: { code: "FORBIDDEN" }
                });
            }

            return await getSellerById(requestedSellerId);
        },

        carriers: async () => await getAllCarriers(),

        carrier: async (_, { id }) =>
            await getCarrierById(parseCarrierId(id)),

        shippingRates: async (_, { orderId }, context) => {
            const seller = requireSeller(context);
            if (!validOrderId(orderId)) {
                throw new GraphQLError("Invalid order ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            const order = await requireOwnedOrder(orderId, seller.id);

            return await loadRatesForOrder(order, seller);
        },

        shipment: async (_, { orderId }, context) => {
            const seller = requireSeller(context);

            if (!validOrderId(orderId)) {
                throw new GraphQLError("Invalid order ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            await requireOwnedOrder(orderId, seller.id);

            return await getShipmentByOrderId(orderId);
        },

        manifest: async (_, { id }, context) => {
            const seller = requireSeller(context);

            return await requireOwnedManifest(id, seller.id);
        },
        trackingEvents: async (_, { shipmentId }, context) => {
            const seller = requireSeller(context);

            if (!mongoose.isValidObjectId(shipmentId)) {
                throw new GraphQLError("Invalid shipment ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            const shipment = await requireOwnedShipment(
                shipmentId,
                seller.id
            );

            const events = await TrackingEvent.find({
                shipmentId: String(shipment._id)
            })
                .sort({ eventTimestamp: -1 })
                .lean();

            return events.map((event) => ({
                eventId: event.eventId,
                shipmentId: event.shipmentId,
                trackingNumber: event.trackingNumber,
                carrierCode: event.carrierCode,
                eventType: event.eventType,
                eventTimestamp: event.eventTimestamp?.toISOString(),
                processingStatus: event.processingStatus,
                attempts: event.attempts,
                ignoredReason: event.ignoredReason,
                receivedAt: event.receivedAt?.toISOString(),
                processedAt: event.processedAt?.toISOString()
            }));
        },
        labelDownloadUrl: async (_, { shipmentId }, context) => {
            const seller = requireSeller(context);

            if (!mongoose.isValidObjectId(shipmentId)) {
                throw new GraphQLError("Invalid shipment ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            const shipment = await requireOwnedShipment(
                shipmentId,
                seller.id
            );

            if (!shipment.labelS3Key) {
                throw new GraphQLError("Shipping label not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return await createSignedPdfUrl(shipment.labelS3Key); //aws generate temporary link
        },

        manifestDownloadUrl: async (_, { manifestId }, context) => {
            const seller = requireSeller(context);

            if (!mongoose.isValidObjectId(manifestId)) {
                throw new GraphQLError("Invalid manifest ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            const manifest = await requireOwnedManifest(
                manifestId,
                seller.id
            );

            if (!manifest.manifestS3Key) {
                throw new GraphQLError("Manifest PDF not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return await createSignedPdfUrl(manifest.manifestS3Key);
        },
    },

    /* -------------------- ORDER FIELD RESOLVERS -------------------- */

    Order: {
        seller: async (order) => {
            if (!order.sellerId) return null;

            return await getSellerById(Number(order.sellerId));
        },

        // Also protect nested shipment access.
        shipment: async (order, _, context) => {
            const seller = requireSeller(context);

            await requireOwnedOrder(order.id, seller.id);

            return await getShipmentByOrderId(order.id);
        }
    },

    Seller: {
        sellerCode: (seller) => seller.seller_code,
        contactEmail: (seller) => seller.contact_email,
        pickupPincode: (seller) => seller.pickup_pincode,
        isActive: (seller) => seller.is_active
    },

    Carrier: {
        carrierCode: (carrier) => carrier.carrier_code,
        trackingUrlTemplate: (carrier) => carrier.tracking_url_template,
        isActive: (carrier) => carrier.is_active
    },

    Shipment: {
        id: (shipment) => String(shipment._id),

        manifestId: (shipment) =>
            shipment.manifestId
                ? String(shipment.manifestId)
                : null,

        statusHistory: (shipment) =>
            shipment.statusHistory || []
    },

    Manifest: {
        id: (manifest) => String(manifest._id),

        shipmentIds: (manifest) =>
            (manifest.shipmentIds || []).map(
                (id) => String(id)
            )
    },

    Mutation: {

        createOrder: async (
            _,
            {
                customer,
                product,
                idempotencyKey,
                shippingAddress,
                packageDetails
            },
            context
        ) => {
            const seller = requireSeller(context);

            if (!idempotencyKey || idempotencyKey.length > 100) {
                throw new GraphQLError(
                    "A valid idempotency key is required (maximum 100 characters)",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }

            if (
                !shippingAddress?.city ||
                !/^\d{6}$/.test(shippingAddress.postalCode || "")
            ) {
                throw new GraphQLError(
                    "A delivery city and valid 6-digit postal code are required",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }

            if (
                !packageDetails ||
                !["weightKg", "lengthCm", "widthCm", "heightCm"].every(
                    (field) =>
                        Number.isFinite(packageDetails[field]) &&
                        packageDetails[field] > 0
                )
            ) {
                throw new GraphQLError(
                    "Valid package weight and dimensions are required",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }

            const result = await createOrder(
                customer,
                product,
                idempotencyKey,
                Number(seller.id),
                { shippingAddress, packageDetails },
                context.correlationId
            );


            if (result.conflict) {
                throw new GraphQLError(
                    "Idempotency key was already used with different order details",
                    { extensions: { code: "CONFLICT" } }
                );
            }

            return result.order;
        },


        generateShippingLabel: async (_, { orderId }, context) => {
            const seller = requireSeller(context);
            try {
                const order = await requireOwnedOrder(orderId, seller.id);
                const pickup = await loadPickupForShipment(order);  // address
                const shipment = await generateShippingLabel(
                    order,
                    pickup,
                    context.correlationId
                );
                try {
                    await publishOrderReadyForShipment({
                        order,
                        pickup,
                        correlationId: context.correlationId
                    });
                } catch (publishError) {
                    log("error", "Failed to publish OrderReadyForShipment event", {
                        orderId: order.id,
                        correlationId: context.correlationId,
                        error: publishError.message,
                        outcome: "FAILED"
                    });
                }
                return shipment;
            } catch (error) {
                handleShipmentError(error);
            }
        },

        updateShipmentStatus: async (_, { shipmentId, status }, context) => {
            const seller = requireSeller(context);

            try {
                await requireOwnedShipment(shipmentId, seller.id);

                return await updateShipmentStatus(
                    shipmentId,
                    status,
                    context.correlationId
                );
            } catch (error) {
                handleShipmentError(error);
            }
        },

        createManifest: async (_, { shipmentIds }, context) => {
            const seller = requireSeller(context);

            try {
                if (!Array.isArray(shipmentIds) || shipmentIds.length === 0) {
                    throw new GraphQLError(
                        "At least one shipment ID is required",
                        { extensions: { code: "BAD_USER_INPUT" } }
                    );
                }

                for (const shipmentId of shipmentIds) {
                    await requireOwnedShipment(shipmentId, seller.id);
                }

                return await createShipmentManifest(
                    shipmentIds,
                    context.correlationId
                );
            } catch (error) {
                handleShipmentError(error);
            }
        },

        updateOrder: async (_, { id, input }, context) => {
            const seller = requireSeller(context);

            if (!validOrderId(id)) {
                throw new GraphQLError("Invalid order ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            await requireOwnedOrder(id, seller.id);

            if (Object.keys(input).length === 0) {
                throw new GraphQLError(
                    "Provide at least one field to update",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }

            if (
                Object.hasOwn(input, "status") ||
                Object.hasOwn(input, "trackingNumber") ||
                Object.hasOwn(input, "carrier")
            ) {
                throw new GraphQLError(
                    "Order status, tracking number and carrier are managed by shipment fulfilment",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }
            return await updateOrder(
                id,
                input,
                seller.id,
                context.correlationId
            );
        },

        selectShippingRate: async (
            _,
            { orderId, carrierCode, serviceType },
            context
        ) => {
            const seller = requireSeller(context);

            if (!validOrderId(orderId)) {
                throw new GraphQLError("Invalid order ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            const order = await requireOwnedOrder(orderId, seller.id);

            const existingShipment = await getShipmentByOrderId(orderId);

            if (
                existingShipment &&
                existingShipment.status !== "PENDING" &&
                existingShipment.status !== "LABEL_FAILED"
            ) {
                throw new GraphQLError(
                    "Shipping service cannot be changed after label generation",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }

           const ratesResult = await loadRatesForOrder(order, seller);
            const rates = ratesResult.rates;

            const selectedRate = rates.find(
                (rate) =>
                    rate.carrierCode === carrierCode &&
                    rate.serviceType === serviceType
            );
            if (!selectedRate) {
                throw new GraphQLError(
                    "This carrier service is unavailable. Please compare rates again.",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }

            return await saveSelectedShippingRate(
                orderId,
                selectedRate,
                seller.id
            );
        },
        createSeller: async (_, __, context) => {
            requireAdmin(context);

            throw new GraphQLError(
                "Seller accounts must be registered through the seller registration process so a password can be created.",
                { extensions: { code: "BAD_USER_INPUT" } }
            );
        },

        updateSeller: async (_, { id, input }, context) => {
            requireAdmin(context);

            const sellerId = parseSellerId(id);

            const existing = await getSellerById(sellerId);

            if (!existing) {
                throw new GraphQLError("Seller not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            const updated = await updateSeller(sellerId, {
                seller_code: input.sellerCode ?? existing.seller_code,
                name: input.name ?? existing.name,
                contact_email: input.contactEmail ?? existing.contact_email,
                city: input.city ?? existing.city,
                pickup_pincode: input.pickupPincode ?? existing.pickup_pincode,
                is_active: input.isActive ?? existing.is_active
            });

            return updated;
        },

        deleteSeller: async (_, { id }, context) => {
            requireAdmin(context);

            const deleted = await deleteSeller(parseSellerId(id));

            if (!deleted) {
                throw new GraphQLError("Seller not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return deleted;
        },

        createCarrier: async (_, { input }, context) => {
            requireAdmin(context);

            return await createCarrier({
                carrier_code: input.carrierCode,
                name: input.name,
                tracking_url_template: input.trackingUrlTemplate,
                is_active: input.isActive ?? true
            });
        },

        updateCarrier: async (_, { id, input }, context) => {
            requireAdmin(context);

            const carrierId = parseCarrierId(id);
            const existing = await getCarrierById(carrierId);

            if (!existing) {
                throw new GraphQLError("Carrier not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return await updateCarrier(carrierId, {
                carrier_code: input.carrierCode ?? existing.carrier_code,
                name: input.name ?? existing.name,
                tracking_url_template:
                    input.trackingUrlTemplate ?? existing.tracking_url_template,
                is_active: input.isActive ?? existing.is_active
            });
        },

        deleteCarrier: async (_, { id }, context) => {
            requireAdmin(context);

            const deleted = await deleteCarrier(parseCarrierId(id));

            if (!deleted) {
                throw new GraphQLError("Carrier not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return deleted;
        }
    }
};
