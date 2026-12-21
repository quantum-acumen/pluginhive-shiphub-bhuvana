//signup and login
import express from "express";
import rateLimit from "express-rate-limit";
import {
    registerController,
    loginController
} from "../controllers/authController.js";
const router = express.Router();
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many login attempts. Please try again after 15 minutes."
    }
});
const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many registration attempts. Please try again later."
    }
});
router.post("/register", registerLimiter, registerController);
router.post("/login", loginLimiter, loginController);
export default router;