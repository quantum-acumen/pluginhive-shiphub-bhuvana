import express from "express";

import {
    getAllCarriersController,
    getCarrierByIdController
} from "../controllers/carrierController.js";

const router = express.Router();

const adminOnly = (req, res) => {
    return res.status(403).json({
        success: false,
        message: "Administrator access is required"
    });
};

router.post("/", adminOnly);
router.get("/", getAllCarriersController);
router.get("/:id", getCarrierByIdController);
router.put("/:id", adminOnly);
router.delete("/:id", adminOnly);

export default router;