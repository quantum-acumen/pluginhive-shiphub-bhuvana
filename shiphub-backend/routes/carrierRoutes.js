import express from "express";

import {
    createCarrierController,
    getAllCarriersController,
    getCarrierByIdController,
    updateCarrierController,
    deleteCarrierController
} from "../controllers/carrierController.js";

const router = express.Router();

router.post("/", createCarrierController);
router.get("/", getAllCarriersController);
router.get("/:id", getCarrierByIdController);
router.put("/:id", updateCarrierController);
router.delete("/:id", deleteCarrierController);

export default router;