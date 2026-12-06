import { GraphQLError } from "graphql";

import {
    createOrder,
    getAllOrders,
    getOrderById,
    updateOrder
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
    deleteCarrier
} from "../services/carrierService.js";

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

        sellers: async () => {
            return await getAllSellers();
        },

        seller: async (_, { id }) => {
            const sellerId = parseSellerId(id);
            return await getSellerById(sellerId);
        },

        carriers: async () => {
            return await getAllCarriers();
        },

        carrier: async (_, { id }) => {
            const carrierId = parseCarrierId(id);
            return await getCarrierById(carrierId);
        }
    },

    Order: {
        seller: async (order) => {
            if (!order.sellerId) {
                return null;
            }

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
        createOrder: async (_, { customer, product, sellerId, idempotencyKey }) => {
            if (!idempotencyKey || idempotencyKey.length > 100) {
                throw new GraphQLError(
                    "A valid idempotency key is required (maximum 100 characters)",
                    { extensions: { code: "BAD_USER_INPUT" } }
                );
            }

            const parsedSellerId = parseSellerId(sellerId);
            const seller = await getSellerById(parsedSellerId);

            if (!seller) {
                throw new GraphQLError("Seller not found", {
                    extensions: { code: "BAD_USER_INPUT" }
                });
            }

            const result = await createOrder(
                customer,
                product,
                idempotencyKey,
                parsedSellerId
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

        createSeller: async (_, { input }) => {
            const seller = {
                seller_code: input.sellerCode,
                name: input.name,
                contact_email: input.contactEmail,
                city: input.city,
                pickup_pincode: input.pickupPincode,
                is_active: input.isActive
            };

            return await createSeller(seller);
        },

        updateSeller: async (_, { id, input }) => {
            const sellerId = parseSellerId(id);
            const existingSeller = await getSellerById(sellerId);

            if (!existingSeller) {
                throw new GraphQLError("Seller not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            const seller = {
                seller_code: input.sellerCode,
                name: input.name,
                contact_email: input.contactEmail,
                city: input.city,
                pickup_pincode: input.pickupPincode,
                is_active: input.isActive
            };

            return await updateSeller(sellerId, seller);
        },

        deleteSeller: async (_, { id }) => {
            const sellerId = parseSellerId(id);
            const deletedSeller = await deleteSeller(sellerId);

            if (!deletedSeller) {
                throw new GraphQLError("Seller not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return deletedSeller;
        },

        createCarrier: async (_, { input }) => {
            const carrier = {
                carrier_code: input.carrierCode,
                name: input.name,
                tracking_url_template: input.trackingUrlTemplate,
                is_active: input.isActive ?? true
            };

            return await createCarrier(carrier);
        },

        updateCarrier: async (_, { id, input }) => {
            const carrierId = parseCarrierId(id);
            const existingCarrier = await getCarrierById(carrierId);

            if (!existingCarrier) {
                throw new GraphQLError("Carrier not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            const carrier = {
                carrier_code: input.carrierCode,
                name: input.name,
                tracking_url_template: input.trackingUrlTemplate,
                is_active: input.isActive
            };

            return await updateCarrier(carrierId, carrier);
        },

        deleteCarrier: async (_, { id }) => {
            const carrierId = parseCarrierId(id);
            const deletedCarrier = await deleteCarrier(carrierId);

            if (!deletedCarrier) {
                throw new GraphQLError("Carrier not found", {
                    extensions: { code: "NOT_FOUND" }
                });
            }

            return deletedCarrier;
        }
    }
};