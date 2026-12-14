
import express from "express";
import { authenticateSeller } from "../middleware/authMiddleware.js";
import { getDashboardOrders } from "../controllers/dashboardController.js";

const router = express.Router();

router.get("/orders", authenticateSeller, getDashboardOrders);

export default router;
