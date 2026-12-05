import Order from "../models/order.js";
import { randomUUID } from "node:crypto";
export const createOrder = async (customer, product, idempotencyKey) => {
    const normalizedCustomer = customer.trim();
    const normalizedProduct = product.trim();
    const existingOrder = await Order.findOne({ idempotencyKey });
    if (existingOrder) {
        if (
            existingOrder.customer !== normalizedCustomer ||
            existingOrder.product !== normalizedProduct
        ) {
            return { conflict: true };
        }

        return {
            order: existingOrder,
            duplicate: true
        };
    }
    const newOrder = new Order({
        id: `ORD-${randomUUID()}`,
        customer: normalizedCustomer,
        product: normalizedProduct,
        status: "PENDING",
        idempotencyKey
    });
    try {
        const savedOrder = await newOrder.save();

        return {
            order: savedOrder,
            duplicate: false
        };

    } catch (error) {
        if (error.code !== 11000) {
            throw error;
        }

        const existingOrder = await Order.findOne({ idempotencyKey });

        if (!existingOrder) {
            throw error;
        }

        if (
            existingOrder.customer !== normalizedCustomer ||
            existingOrder.product !== normalizedProduct
        ) {
            return { conflict: true };
        }

        return {
            order: existingOrder,
            duplicate: true
        };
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