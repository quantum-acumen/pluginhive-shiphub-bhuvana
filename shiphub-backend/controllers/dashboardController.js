
import OrderStatusView from "../models/orderStatusView.js";

export const getDashboardOrders = async (req, res) => {
    try {
        const orders = await OrderStatusView.find({
            sellerId: req.seller.id
        })
            .sort({ orderCreatedAt: -1 })
            .lean();

        return res.status(200).json({
            success: true,
            count: orders.length,
            data: orders
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Unable to fetch dashboard orders"
        });
    }
};
