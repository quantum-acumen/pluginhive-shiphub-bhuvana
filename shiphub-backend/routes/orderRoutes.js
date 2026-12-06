import express from "express";
import {
    createOrderController,
    getAllOrdersController,
    getOrderByIdController,
    updateOrderController
} from "../controllers/orderController.js";

const router = express.Router();

router.post("/", createOrderController);
router.get("/", getAllOrdersController);
router.get("/:id", getOrderByIdController);
router.patch("/:id", updateOrderController);

export default router;