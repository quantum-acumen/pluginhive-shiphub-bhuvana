import jwt from "jsonwebtoken";
import postgresPool from "../config/postgres.js";

export const authenticateSeller = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is required"
            });
        }

        const token = authHeader.slice(7).trim();

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is required"
            });
        }

        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is not configured");
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        if (
            decoded.role !== "seller" ||
            !Number.isInteger(decoded.sellerId) ||
            decoded.sellerId <= 0
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token"
            });
        }

        // Check the database on every request so inactive sellers
        // cannot continue using an otherwise valid token.
        const result = await postgresPool.query(
            `SELECT id, seller_code, name, contact_email,
                    city, pickup_pincode, is_active
             FROM sellers
             WHERE id = $1 AND is_active = TRUE`,
            [decoded.sellerId]
        );

        const seller = result.rows[0];

        if (!seller) {
            return res.status(401).json({
                success: false,
                message: "Seller account is inactive or no longer exists"
            });
        }

        req.seller = seller;

        next();
    } catch (error) {
        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError"
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired authentication token"
            });
        }

        next(error);
    }
};