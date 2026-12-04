import express from "express";
import {
    createOrderController,
    getAllOrdersController,
    getOrderByIdController
} from "../controllers/orderController.js";
const router = express.Router();
router.post("/", createOrderController);
router.get("/", getAllOrdersController);
router.get("/:id", getOrderByIdController);
export default router;