
import jwt from "jsonwebtoken";
import postgresPool from "../config/postgres.js";

export const authenticateSeller = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader?.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is required"
            });
        }

        const token = authHeader.slice(7).trim();

        if (!token || !process.env.JWT_SECRET) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication"
            });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ["HS256"]
        });

        if (
            decoded.role !== "seller" ||
            !Number.isSafeInteger(decoded.sellerId) ||
            decoded.sellerId <= 0
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token"
            });
        }

        const result = await postgresPool.query(
            `SELECT id, seller_code, name, contact_email,
                    city, pickup_pincode, is_active
             FROM sellers
             WHERE id = $1 AND is_active = TRUE`,
            [decoded.sellerId]
        );

        if (!result.rows[0]) {
            return res.status(401).json({
                success: false,
                message: "Seller account is unavailable"
            });
        }

        req.seller = result.rows[0];
        return next();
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

        return next(error);
    }
};
