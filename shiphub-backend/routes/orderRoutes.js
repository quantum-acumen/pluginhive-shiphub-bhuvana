import express from "express";
import {
    createOrderController,
    getAllOrdersController,
    getOrderByIdController,
    updateOrderController,
    searchOrdersController
} from "../controllers/orderController.js";
import { simulateCarrierTrackingEvent } from "../controllers/manualTrackingController.js";
import { authenticateSeller } from "../middleware/authMiddleware.js";
const router = express.Router();
router.use(authenticateSeller);
router.post("/", createOrderController);
router.get("/", getAllOrdersController);
router.get("/search", searchOrdersController);
router.post(
    "/:orderId/shipments/:shipmentId/tracking-events",
    simulateCarrierTrackingEvent
);
router.get("/:id", getOrderByIdController);
router.patch("/:id", updateOrderController);
export default router;
