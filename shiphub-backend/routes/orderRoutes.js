import express from "express";
import orders from "../data/orders.js";
const router = express.Router();
router.post("/", (req, res) => {
    const { customer, product, status } = req.body;
    if (!customer || !product) {
        return res.status(400).json({
            success: false,
            message: "Customer and product are required"
        });
    }
    const newOrder = {
        id: `ORD-${Date.now()}`,
        customer,
        product,
        status: status || "PENDING"
    };
    orders.push(newOrder);
    res.status(201).json({
        success: true,
        data: newOrder
    });
});
router.get("/", (req, res) => {

    const { status } = req.query;

    const filteredOrders = status
        ? orders.filter(order => order.status === status.toUpperCase())
        : orders;

    res.status(200).json({
        success: true,
        count: filteredOrders.length,
        data: filteredOrders
    });
});
router.get("/:id", (req, res) => {
    const order = orders.find(
        order => order.id === req.params.id
    );
    if (!order) {
        return res.status(404).json({
            success: false,
            message: `Order ${req.params.id} not found`
        });
    }
    res.status(200).json({
        success: true,
        data: order
    });
});
export default router;