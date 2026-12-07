
import {
    registerSeller,
    loginSeller,
    loginAdmin
} from "../services/authService.js";

const hasUnexpectedFields = (body, allowedFields) =>
    Object.keys(body).some((key) => !allowedFields.includes(key));

export const registerController = async (req, res, next) => {
    try {
        const body = req.body || {};

        const allowedFields = [
            "seller_code",
            "name",
            "contact_email",
            "password",
            "city",
            "pickup_pincode"
        ];

        if (
            typeof body !== "object" ||
            Array.isArray(body) ||
            hasUnexpectedFields(body, allowedFields)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid registration fields"
            });
        }

        const {
            seller_code,
            name,
            contact_email,
            password,
            city,
            pickup_pincode
        } = body;

        if (
            typeof seller_code !== "string" ||
            seller_code.trim().length < 2 ||
            seller_code.trim().length > 50
        ) {
            return res.status(400).json({
                success: false,
                message: "Seller code must contain 2 to 50 characters"
            });
        }

        if (
            typeof name !== "string" ||
            name.trim().length < 2 ||
            name.trim().length > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Seller name must contain 2 to 100 characters"
            });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (
            typeof contact_email !== "string" ||
            contact_email.length > 254 ||
            !emailRegex.test(contact_email.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid email address is required"
            });
        }

        if (
            typeof password !== "string" ||
            password.length < 8 ||
            Buffer.byteLength(password, "utf8") > 72
        ) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 8 characters and no more than 72 bytes"
            });
        }

        if (
            city !== undefined &&
            (typeof city !== "string" || city.trim().length > 100)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid city"
            });
        }

        if (
            pickup_pincode !== undefined &&
            (typeof pickup_pincode !== "string" ||
                !/^\d{6}$/.test(pickup_pincode))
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
            city: city?.trim() || "Unknown",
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
        const body = req.body || {};

        if (
            typeof body !== "object" ||
            Array.isArray(body) ||
            hasUnexpectedFields(body, ["contact_email", "password"])
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid login fields"
            });
        }

        const { contact_email, password } = body;

        if (
            typeof contact_email !== "string" ||
            !contact_email.trim() ||
            contact_email.length > 254 ||
            typeof password !== "string" ||
            !password ||
            Buffer.byteLength(password, "utf8") > 72
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid email and password are required"
            });
        }

        const email = contact_email.trim().toLowerCase();

        // Check whether this is the configured admin account.
        const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

        if (adminEmail && email === adminEmail) {
            const result = await loginAdmin(email, password);

            if (!result) {
                return res.status(401).json({
                    success: false,
                    message: "Invalid email or password"
                });
            }

            return res.status(200).json({
                success: true,
                message: "Admin login successful",
                data: result
            });
        }

        // Otherwise, check the existing seller account.
        const result = await loginSeller(email, password);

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
