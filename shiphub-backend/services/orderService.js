import Order from "../models/order.js";
import { randomUUID } from "node:crypto";
import log from "../utils/logger.js";
import {
    ordersCreatedTotal,
    orderCreatedPublishFailuresTotal,
    orderUpdatedPublishFailuresTotal
} from "../utils/metrics.js";
import {
    publishOrderCreated,
    publishOrderUpdated
} from "./orderTrackingEventPublisher.js";
const publishCreatedEvent = async (order, correlationId) => {
    try {
        await publishOrderCreated({
            order,
            correlationId
        });
    } catch (error) {
        orderCreatedPublishFailuresTotal.inc();
        log("error", "Failed to publish OrderCreated event", {
            orderId: order.id,
            correlationId,
            error: error.message,
            outcome: "FAILED"
        });
    }
};
const publishUpdatedEvent = async (order) => {
    const correlationId = randomUUID();

    try { 
        await publishOrderUpdated({
            order,
            orderStatusVersion: order.orderStatusVersion,
            correlationId
        });
    } catch (error) {
        orderUpdatedPublishFailuresTotal.inc();

        log("error", "Failed to publish OrderUpdated event", {
            orderId: order.id,
            orderStatusVersion: order.orderStatusVersion,
            correlationId,
            error: error.message,
            outcome: "FAILED"
        });
    }
};
export const createOrder = async (
    customer,
    product,
    idempotencyKey,
    sellerId = null,
    shipmentDetails = {},
    correlationId = undefined
) => {
    const normalizedCustomer = customer.trim();
    const normalizedProduct = product.trim();
    const existingOrder = await Order.findOne({ idempotencyKey });
    if (existingOrder) {  
        if (
            existingOrder.customer !== normalizedCustomer ||  // ik same but diff order details
            existingOrder.product !== normalizedProduct ||
            (sellerId !== null &&
                existingOrder.sellerId !== Number(sellerId))
        ) {
            return { conflict: true }; //409
        }
        await publishCreatedEvent(existingOrder, correlationId);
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
        ordersCreatedTotal.inc();
        await publishCreatedEvent(savedOrder, correlationId);   
        return { order: savedOrder, duplicate: false };
    } catch (error) {
        if (error.code !== 11000) {   //not ik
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

        await publishCreatedEvent(duplicateOrder, correlationId);
        return { order: duplicateOrder, duplicate: true };
    }
};
export const getAllOrders = async (
    status,
    page,
    limit,
    sellerId = null
) => {
    const filter = {};
    if (status) {
        filter.status = status;
    }
    if (sellerId !== null) {
        filter.sellerId = Number(sellerId);
    }
    const skip = (page - 1) * limit;  // skips the orders
    const [paginatedOrders, totalRecords] = await Promise.all([  // performing 2 db operations
        Order.find(filter) //retrieve based on filter
            .sort({ createdAt: -1 })  //desc
            .skip(skip)  //these pages
            .limit(limit), // that page how many to retrieve

        Order.countDocuments(filter)  //count based on filter
    ]);
    return {
        data: paginatedOrders,
        currentPage: page,
        pageSize: limit,
        totalRecords,
        totalPages: Math.ceil(totalRecords / limit)
    };
};
export const getOrderById = async (id, sellerId = null) => {
    const filter = { id };
    if (sellerId !== null) {
        filter.sellerId = Number(sellerId);
    }

    return await Order.findOne(filter);
};

export const updateOrder = async (id, updates, sellerId = null) => {
    const filter = { id };

    if (sellerId !== null) {
        filter.sellerId = Number(sellerId);
    }

    const order = await Order.findOne(filter);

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

    const setFields = {};

    for (const field of allowedFields) {
        if (updates[field] !== undefined) {
            setFields[field] = updates[field];
        }
    }

    if (updates.shippingAddress !== undefined) {
        for (const [key, value] of Object.entries(updates.shippingAddress)) {
            setFields[`shippingAddress.${key}`] = value;
        }
    }

    const updatedOrder = await Order.findOneAndUpdate(
        {
            _id: order._id,
            ...(sellerId !== null ? { sellerId: Number(sellerId) } : {})
        },
        {
            $set: setFields,
            $inc: { orderStatusVersion: 1 }
        },
        {
            new: true,
            runValidators: true
        }
    );

    if (updatedOrder) {
        await publishUpdatedEvent(updatedOrder);
    }

    return updatedOrder;
};

export const saveSelectedShippingRate = async (
    id,
    rate,
    sellerId = null
) => {
    const filter = { id };
    if (sellerId !== null) {
        filter.sellerId = Number(sellerId);
    }
    const order = await Order.findOne(filter);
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
export const searchOrdersByFilters = async (
    filters,
    sellerId
) => {
    const query = {
        sellerId: Number(sellerId)
    };

    if (filters.status) {
        query.status = filters.status.toUpperCase();
    }

    if (filters.carrier) {
        query.carrier = {
            $regex: filters.carrier,
            $options: "i"
        };
    }

    if (filters.trackingNumber) {
        query.trackingNumber = filters.trackingNumber;
    }

    if (filters.from || filters.to) {
        query.createdAt = {};

        if (filters.from) {
            query.createdAt.$gte = new Date(filters.from);
        }

        if (filters.to) {
            query.createdAt.$lte = new Date(filters.to);
        }
    }

    const orders = await Order.find(query)
        .sort({ createdAt: -1 })
        .limit(50);

    return orders;
};

export const explainOrderSearch = async (
    filters,
    sellerId
) => {
    const query = {
        sellerId: Number(sellerId)
    };

    if (filters.status) {
        query.status = filters.status.toUpperCase();
    }

    if (filters.carrier) {
        query.carrier = {
            $regex: filters.carrier,
            $options: "i"
        };
    }

    if (filters.trackingNumber) {
        query.trackingNumber = filters.trackingNumber;
    }

    if (filters.from || filters.to) {
        query.createdAt = {};

        if (filters.from) {
            query.createdAt.$gte = new Date(filters.from);
        }

        if (filters.to) {
            query.createdAt.$lte = new Date(filters.to);
        }
    }

    return Order.find(query)
        .sort({ createdAt: -1 })
        .limit(50)
        .explain("executionStats");
};