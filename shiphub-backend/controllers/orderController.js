import {
    createOrder,
    getAllOrders,
    getOrderById,
    updateOrder,
    searchOrdersByFilters,
    explainOrderSearch
} from "../services/orderService.js";
import {
    searchOrdersByText,
    isSearchEnabled
} from "../services/searchService.js";
export const createOrderController = async (req, res, next) => {
    try {
        const { customer, product } = req.body || {};
        if (typeof customer !== "string" || !customer.trim()) {
            return res.status(400).json({
                success: false,
                message: "Customer name is required"
            });
        }
        if (typeof product !== "string" || !product.trim()) {
            return res.status(400).json({
                success: false,
                message: "Product name is required"
            });
        }
        const idempotencyKey = req.get("Idempotency-Key");
        if (!idempotencyKey || !idempotencyKey.trim()) {
            return res.status(400).json({
                success: false,
                message: "Idempotency-Key header is required"
            });
        }
        if (idempotencyKey.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Idempotency-Key cannot exceed 100 characters"
            });
        }
        const result = await createOrder(
            customer,
            product,
            idempotencyKey.trim(),
            req.seller.id,
            {},
            req.correlationId
        );
        if (result.conflict) {
            return res.status(409).json({
                success: false,
                message: "Idempotency key already used with different request data"
            });
        }
        if (result.duplicate) {
            return res.status(200).json({
                success: true,
                message: "Duplicate request. Existing order returned.",
                data: result.order
            });
        }
        return res.status(201).json({
            success: true,
            message: "Order created successfully",
            data: result.order
        });

    } catch (error) {
        next(error);
    }
};
export const getAllOrdersController = async (req, res, next) => {
    try {
        const { status } = req.query;
        const DEFAULT_PAGE_SIZE = 10;
        const MAX_PAGE_SIZE = 50;
        const page = req.query.page === undefined  //status contains page => str to num
            ? 1
            : Number(req.query.page);
        const limit = req.query.limit === undefined  // limit => str to no.
            ? DEFAULT_PAGE_SIZE
            : Number(req.query.limit);
        if (
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Page and limit must be positive integers"
            });
        }
        if (limit > MAX_PAGE_SIZE) {
            return res.status(400).json({
                success: false,
                message: `Page size cannot exceed ${MAX_PAGE_SIZE}`
            });
        }
        const validStatuses = [
            "PENDING",
            "PROCESSING",
            "SHIPPED",
            "DELIVERED",
            "CANCELLED"
        ];
        let requestedStatus;
        if (status !== undefined) {
            if (typeof status !== "string" || !status.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid status value"
                });
            }
            requestedStatus = status.trim().toUpperCase();
            if (!validStatuses.includes(requestedStatus)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid order status",
                    validStatuses
                });
            }
        }
        const result = await getAllOrders(
            requestedStatus,
            page,
            limit,
            req.seller.id
        );
        return res.status(200).json({
            success: true,
            pagination: {
                currentPage: result.currentPage,
                pageSize: result.pageSize,
                totalRecords: result.totalRecords,
                totalPages: result.totalPages
            },
            data: result.data
        });
    } catch (error) {
        next(error);
    }
};
export const getOrderByIdController = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!/^ORD-(?:[0-9]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID "
            });
        }
        const order = await getOrderById(id, req.seller.id);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: `Order not found`
            });
        }
        return res.status(200).json({
            success: true,
            data: order
        });
    } catch (error) {
        next(error);
    }
};
export const updateOrderController = async (req, res, next) => {
    try {
        const { id } = req.params;
        const updates = req.body || {};
        if (!/^ORD-(?:[0-9]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID"
            });
        }
        if (!Object.keys(updates).length) {
            return res.status(400).json({
                success: false,
                message: "Provide at least one field to update"
            });
        }
        const allowedFields = [
            "customer",
            "product",
            "shippingAddress"
        ];
        const invalidFields = Object.keys(updates).filter(
            field => !allowedFields.includes(field)
        );
        if (invalidFields.length) {
            return res.status(400).json({
                success: false,
                message: `Invalid fields: ${invalidFields.join(", ")}`
            });
        }
        if (
            updates.customer !== undefined &&
            (typeof updates.customer !== "string" || !updates.customer.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: "Customer must be a non-empty string"
            });
        }
        if (
            updates.product !== undefined &&
            (typeof updates.product !== "string" || !updates.product.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: "Product must be a non-empty string"
            });
        }
        const updatedOrder = await updateOrder(
            id,
            updates,
            req.seller.id,
            req.correlationId
        );
        if (!updatedOrder) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }
        return res.status(200).json({
            success: true,
            message: "Order updated successfully",
            data: updatedOrder
        });
    } catch (error) {
        next(error);
    }
};
export const searchOrdersController = async (req, res, next) => {
    try {
        const {
            q,
            status,
            carrier,
            trackingNumber,
            from,
            to,
            explain
        } = req.query;

        // Free-text search through OpenSearch
        if (q) {
            if (!isSearchEnabled()) {
                return res.status(503).json({
                    success: false,
                    message: "Free-text search is currently unavailable"
                });
            }
            const results = await searchOrdersByText(
                String(q),
                req.seller.id
            );

            return res.status(200).json({
                success: true,
                searchType: "opensearch",
                data: results
            });
        }

        // Validate dates
        if (
            (from && !Number.isFinite(Date.parse(from))) ||
            (to && !Number.isFinite(Date.parse(to)))
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid date format"
            });
        }

        if (from && to && new Date(from) > new Date(to)) {
            return res.status(400).json({
                success: false,
                message: "From date must be before to date"
            });
        }

        const validStatuses = [
            "PENDING",
            "PROCESSING",
            "SHIPPED",
            "DELIVERED",
            "CANCELLED"
        ];

        if (
            status &&
            !validStatuses.includes(String(status).toUpperCase())
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid status"
            });
        }

        const filters = {
            status,
            carrier,
            trackingNumber,
            from,
            to
        };

        if (explain === "true") {
            const result = await explainOrderSearch(
                filters,
                req.seller.id
            );

            return res.status(200).json({
                success: true,
                explain: result
            });
        }

        const orders = await searchOrdersByFilters(
            filters,
            req.seller.id
        );

        return res.status(200).json({
            success: true,
            count: orders.length,
            data: orders
        });

    } catch (error) {
        next(error);
    }
};