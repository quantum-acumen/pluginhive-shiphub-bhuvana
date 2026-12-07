import {
    registerSeller,
    loginSeller
} from "../services/authService.js";

export const registerController = async (req, res, next) => {
    try {
        const {
            seller_code,
            name,
            contact_email,
            password,
            city,
            pickup_pincode
        } = req.body || {};

        if (
            typeof seller_code !== "string" ||
            seller_code.trim().length < 2
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid seller code is required"
            });
        }

        if (typeof name !== "string" || name.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid seller name is required"
            });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (
            typeof contact_email !== "string" ||
            !emailRegex.test(contact_email.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid email address is required"
            });
        }

        if (typeof password !== "string" || password.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must contain at least 8 characters"
            });
        }

        if (
            pickup_pincode !== undefined &&
            !/^\d{6}$/.test(pickup_pincode)
        ) {
            return res.status(400).json({
                success: false,
                message: "Pickup pincode must contain exactly 6 digits"
            });
        }

        const seller = await registerSeller({
            seller_code: seller_code.trim(),
            name: name.trim(),
            contact_email: contact_email.trim().toLowerCase(),
            password,
            city: typeof city === "string" ? city.trim() || "Unknown" : "Unknown",
            pickup_pincode: pickup_pincode || "560001"
        });

        return res.status(201).json({
            success: true,
            message: "Seller registered successfully. Please log in.",
            data: seller
        });
    } catch (error) {
        next(error);
    }
};

export const loginController = async (req, res, next) => {
    try {
        const { contact_email, password } = req.body || {};

        if (
            typeof contact_email !== "string" ||
            !contact_email.trim() ||
            typeof password !== "string" ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required"
            });
        }

        const result = await loginSeller(
            contact_email.trim(),
            password
        );

        if (!result) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password, or account is inactive"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Login successful",
            data: result
        });
    } catch (error) {
        next(error);
    }
};