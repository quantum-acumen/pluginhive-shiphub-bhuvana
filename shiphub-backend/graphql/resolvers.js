
import { GraphQLError } from "graphql";

import {
    createOrder,
    getAllOrders,
    getOrderById,
    updateOrder,
    saveSelectedShippingRate
} from "../services/orderService.js";

import {
    createSeller,
    getAllSellers,
    getSellerById,
    updateSeller,
    deleteSeller
} from "../services/sellerService.js";

import {
    createCarrier,
    getAllCarriers,
    getCarrierById,
    updateCarrier,
    deleteCarrier,
    getAvailableCarrierCodesForSeller
} from "../services/carrierService.js";

import { getShippingRates } from "../services/carrierRateService.js";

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
        !["weightKg", "lengthCm", "widthCm", "heightCm"].every(
            (field) =>
                Number.isFinite(pkg[field]) && pkg[field] > 0
        )
    ) {
        throw new GraphQLError(
            "Valid package weight and dimensions are required",
            { extensions: { code: "BAD_USER_INPUT" } }
        );
    }
};

const loadRatesForOrder = async (order) => {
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

    const seller = await getSellerById(Number(order.sellerId));

    if (!seller || !seller.is_active) {
        throw new GraphQLError("Seller not found or inactive", {
            extensions: { code: "BAD_USER_INPUT" }
        });
    }

    if (!seller.city || !/^\d{6}$/.test(seller.pickup_pincode || "")) {
        throw new GraphQLError(
            "Seller pickup city and valid 6-digit pincode are required",
            { extensions: { code: "BAD_USER_INPUT" } }
        );
    }

    const allowedCarrierCodes =
        await getAvailableCarrierCodesForSeller(Number(order.sellerId));

    try {
        return await getShippingRates({
            pickup: {
                city: seller.city,
                pincode: seller.pickup_pincode
            },
            delivery: {
                city: order.shippingAddress.city,
                pincode: order.shippingAddress.postalCode
            },
            package: {
                weightKg: order.packageDetails.weightKg,
                lengthCm: order.packageDetails.lengthCm,
                widthCm: order.packageDetails.widthCm,
                heightCm: order.packageDetails.heightCm
            },
            allowedCarrierCodes
        });
    } catch (error) {
        const code = error.code === "CARRIER_TIMEOUT"
            ? "SERVICE_UNAVAILABLE"
            : "CARRIER_ERROR";

        throw new GraphQLError(error.message, {
            extensions: { code }
        });
    }
};

export const resolvers = {
    Query: {
        orders: async (_, { status, page = 1, limit = 10 }) => {
            return await getAllOrders(status, page, limit);
        },

        order: async (_, { id }) => {
            if (!validOrderId(id)) {
                throw new GraphQLError("Invalid order ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            return await getOrderById(id);
        },

        sellers: async () => await getAllSellers(),

        seller: async (_, { id }) => {
            return await getSellerById(parseSellerId(id));
        },

        carriers: async () => await getAllCarriers(),

        carrier: async (_, { id }) => {
            return await getCarrierById(parseCarrierId(id));
        },

        shippingRates: async (_, { orderId }) => {
            if (!validOrderId(orderId)) {
                throw new GraphQLError("Invalid order ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            const order = await getOrderById(orderId);

            return await loadRatesForOrder(order);
        }
    },

    Order: {
        seller: async (order) => {
            if (!order.sellerId) return null;
            return await getSellerById(Number(order.sellerId));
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

    Mutation: {
        createOrder: async (
            _,
            {
                customer,
                product,
                sellerId,
                idempotencyKey,
                shippingAddress,
                packageDetails
            }
        ) => {
            if (!idempotencyKey || idempotencyKey.length > 100) {
                throw new GraphQLError(
                    "A valid idempotency key is required (maximum 100 characters)",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }

            const parsedSellerId = parseSellerId(sellerId);
            const seller = await getSellerById(parsedSellerId);

            if (!seller || !seller.is_active) {
                throw new GraphQLError("Seller not found or inactive", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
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
                parsedSellerId,
                { shippingAddress, packageDetails }
            );

            if (result.conflict) {
                throw new GraphQLError(
                    "Idempotency key was already used with different order details",
                    { extensions: { code: "CONFLICT" } }
                );
            }

            return result.order;
        },

        updateOrder: async (_, { id, input }) => {
            if (!validOrderId(id)) {
                throw new GraphQLError("Invalid order ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            if (Object.keys(input).length === 0) {
                throw new GraphQLError(
                    "Provide at least one field to update",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }

            return await updateOrder(id, input);
        },

        selectShippingRate: async (
            _,
            { orderId, carrierCode, serviceType }
        ) => {
            if (!validOrderId(orderId)) {
                throw new GraphQLError("Invalid order ID", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            const order = await getOrderById(orderId);
            const rates = await loadRatesForOrder(order);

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

            return await saveSelectedShippingRate(orderId, selectedRate);
        },

        createSeller: async (_, { input }) => {
            return await createSeller({
                seller_code: input.sellerCode,
                name: input.name,
                contact_email: input.contactEmail,
                city: input.city,
                pickup_pincode: input.pickupPincode,
                is_active: input.isActive
            });
        },

        updateSeller: async (_, { id, input }) => {
            const sellerId = parseSellerId(id);
            const existingSeller = await getSellerById(sellerId);

            if (!existingSeller) {
                throw new GraphQLError("Seller not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return await updateSeller(sellerId, {
                seller_code: input.sellerCode,
                name: input.name,
                contact_email: input.contactEmail,
                city: input.city,
                pickup_pincode: input.pickupPincode,
                is_active: input.isActive
            });
        },

        deleteSeller: async (_, { id }) => {
            const deletedSeller = await deleteSeller(parseSellerId(id));

            if (!deletedSeller) {
                throw new GraphQLError("Seller not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return deletedSeller;
        },

        createCarrier: async (_, { input }) => {
            return await createCarrier({
                carrier_code: input.carrierCode,
                name: input.name,
                tracking_url_template: input.trackingUrlTemplate,
                is_active: input.isActive ?? true
            });
        },

        updateCarrier: async (_, { id, input }) => {
            const carrierId = parseCarrierId(id);
            const existingCarrier = await getCarrierById(carrierId);

            if (!existingCarrier) {
                throw new GraphQLError("Carrier not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return await updateCarrier(carrierId, {
                carrier_code: input.carrierCode,
                name: input.name,
                tracking_url_template: input.trackingUrlTemplate,
                is_active: input.isActive
            });
        },

        deleteCarrier: async (_, { id }) => {
            const deletedCarrier = await deleteCarrier(parseCarrierId(id));

            if (!deletedCarrier) {
                throw new GraphQLError("Carrier not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return deletedCarrier;
        }
    }
};
