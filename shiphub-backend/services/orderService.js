import Order from "../models/order.js";
import { randomUUID } from "node:crypto";

export const createOrder = async (
    customer,
    product,
    idempotencyKey,
    sellerId = null,
    shipmentDetails = {}
) => {
    const normalizedCustomer = customer.trim();
    const normalizedProduct = product.trim();

    const existingOrder = await Order.findOne({ idempotencyKey });

    if (existingOrder) {
        if (
            existingOrder.customer !== normalizedCustomer ||
            existingOrder.product !== normalizedProduct ||
            (sellerId !== null &&
                existingOrder.sellerId !== Number(sellerId))
        ) {
            return { conflict: true };
        }

        return { order: existingOrder, duplicate: true };
    }

    const newOrder = new Order({
        id: `ORD-${randomUUID()}`,
        customer: normalizedCustomer,
        product: normalizedProduct,
        sellerId: sellerId === null ? undefined : Number(sellerId),
        shippingAddress: shipmentDetails.shippingAddress,
        packageDetails: shipmentDetails.packageDetails,
        status: "PENDING",
        idempotencyKey
    });

    try {
        const savedOrder = await newOrder.save();

        return { order: savedOrder, duplicate: false };
    } catch (error) {
        if (error.code !== 11000) {
            throw error;
        }

        const duplicateOrder = await Order.findOne({ idempotencyKey });

        if (!duplicateOrder) {
            throw error;
        }

        if (
            duplicateOrder.customer !== normalizedCustomer ||
            duplicateOrder.product !== normalizedProduct ||
            (sellerId !== null &&
                duplicateOrder.sellerId !== Number(sellerId))
        ) {
            return { conflict: true };
        }

        return { order: duplicateOrder, duplicate: true };
    }
};

export const getAllOrders = async (status, page, limit) => {
    const filter = {};

    if (status) {
        filter.status = status;
    }

    const skip = (page - 1) * limit;

    const [paginatedOrders, totalRecords] = await Promise.all([
        Order.find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit),

        Order.countDocuments(filter)
    ]);

    return {
        data: paginatedOrders,
        currentPage: page,
        pageSize: limit,
        totalRecords,
        totalPages: Math.ceil(totalRecords / limit)
    };
};

export const getOrderById = async (id) => {
    return await Order.findOne({ id });
};

export const updateOrder = async (id, updates) => {
    const order = await Order.findOne({ id });

    if (!order) {
        return null;
    }

    const allowedFields = [
        "customer",
        "product",
        "status",
        "trackingNumber",
        "carrier",
        "packageDetails"
    ];

    for (const field of allowedFields) {
        if (updates[field] !== undefined) {
            order[field] = updates[field];
        }
    }

    if (updates.shippingAddress !== undefined) {
        order.shippingAddress = {
            ...(order.shippingAddress?.toObject?.() || {}),
            ...updates.shippingAddress
        };
    }

    return await order.save();
};

export const saveSelectedShippingRate = async (id, rate) => {
    const order = await Order.findOne({ id });

    if (!order) {
        return null;
    }

    order.selectedShippingRate = {
        ...rate,
        selectedAt: new Date()
    };

    order.carrier = rate.carrierName;

    return await order.save();
};
