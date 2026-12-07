import express from "express";

import {
    createOrderController,
    getAllOrdersController,
    getOrderByIdController,
    updateOrderController
} from "../controllers/orderController.js";

import { authenticateSeller } from "../middleware/authMiddleware.js";

const router = express.Router();

// All order routes require a valid seller JWT.
router.use(authenticateSeller);

router.post("/", createOrderController);
router.get("/", getAllOrdersController);
router.get("/:id", getOrderByIdController);
router.patch("/:id", updateOrderController);

export default router;