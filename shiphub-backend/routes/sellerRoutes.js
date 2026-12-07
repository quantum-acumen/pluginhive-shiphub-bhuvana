
import express from "express";
import { authenticateSeller } from "../middleware/authMiddleware.js";

import {
    getSellerByIdController
} from "../controllers/sellerController.js";

const router = express.Router();

router.use(authenticateSeller);

router.get("/", (req, res) => {
    return res.status(403).json({
        success: false,
        message: "Access denied"
    });
});

router.get("/:id", (req, res, next) => {
    const requestedId = Number(req.params.id);

    if (
        !Number.isSafeInteger(requestedId) ||
        requestedId <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid seller ID"
        });
    }

    if (requestedId !== Number(req.seller.id)) {
        return res.status(403).json({
            success: false,
            message: "You cannot access another seller's account"
        });
    }

    return getSellerByIdController(req, res, next);
});

router.post("/", (req, res) => {
    return res.status(403).json({
        success: false,
        message: "Administrator access is required"
    });
});

router.put("/:id", (req, res) => {
    return res.status(403).json({
        success: false,
        message: "Administrator access is required"
    });
});

router.delete("/:id", (req, res) => {
    return res.status(403).json({
        success: false,
        message: "Administrator access is required"
    });
});

export default router;
