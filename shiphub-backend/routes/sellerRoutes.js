import express from "express";

import {
    createSellerController,
    getAllSellersController,
    getSellerByIdController,
    updateSellerController,
    deleteSellerController
} from "../controllers/sellerController.js";

const router = express.Router();

router.post("/", createSellerController);
router.get("/", getAllSellersController);
router.get("/:id", getSellerByIdController);
router.put("/:id", updateSellerController);
router.delete("/:id", deleteSellerController);

export default router;