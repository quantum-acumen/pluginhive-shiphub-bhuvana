import express from "express";

import {
    createSellerController,
    getAllSellersController,
    getSellerByIdController,
    updateSellerController,
    deleteSellerController
} from "../controllers/sellerController.js";

const router = express.Router();


const adminOnly = (req, res) => {
    return res.status(403).json({
        success: false,
        message: "Administrator access is required"
    });
};

router.post("/", adminOnly);
router.get("/", getAllSellersController);
router.get("/:id", getSellerByIdController);
router.put("/:id", adminOnly);
router.delete("/:id", adminOnly);
export default router;