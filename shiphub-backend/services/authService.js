import postgresPool from "../config/postgres.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const getPublicSeller = (seller) => ({
    id: seller.id,
    seller_code: seller.seller_code,
    name: seller.name,
    contact_email: seller.contact_email,
    city: seller.city,
    pickup_pincode: seller.pickup_pincode,
    is_active: seller.is_active,
    created_at: seller.created_at
});

export const registerSeller = async (sellerData) => {
    const {
        seller_code,
        name,
        contact_email,
        password,
        city = "Unknown",
        pickup_pincode = "560001"
    } = sellerData;

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await postgresPool.query(
        `INSERT INTO sellers
         (seller_code, name, contact_email, password_hash, city, pickup_pincode)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, seller_code, name, contact_email,
                   city, pickup_pincode, is_active, created_at`,
        [
            seller_code,
            name,
            contact_email,
            passwordHash,
            city,
            pickup_pincode
        ]
    );

    return result.rows[0];
};

export const loginSeller = async (contactEmail, password) => {
    const result = await postgresPool.query(
        `SELECT id, seller_code, name, contact_email,
                password_hash, city, pickup_pincode,
                is_active, created_at
         FROM sellers
         WHERE LOWER(contact_email) = LOWER($1)`,
        [contactEmail]
    );

    const seller = result.rows[0];

    // Use the same response for an unknown email and a wrong password.
    if (!seller || !seller.password_hash) {
        return null;
    }

    const passwordMatches = await bcrypt.compare(
        password,
        seller.password_hash
    );

    if (!passwordMatches || !seller.is_active) {
        return null;
    }

    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is not configured");
    }

    const token = jwt.sign(
        {
            sellerId: Number(seller.id),
            role: "seller"
        },
        process.env.JWT_SECRET,
        {
            expiresIn: process.env.JWT_EXPIRES_IN || "1h"
        }
    );

    return {
        token,
        seller: getPublicSeller(seller)
    };
};
export const loginAdmin = async (email, password) => {
    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const adminPasswordHash = process.env.ADMIN_PASSWORD_HASH;

    if (!adminEmail || !adminPasswordHash) {
        throw new Error("Admin login is not configured");
    }

    const emailMatches = email.trim().toLowerCase() === adminEmail;
    const passwordMatches = await bcrypt.compare(
        password,
        adminPasswordHash
    );

    if (!emailMatches || !passwordMatches) {
        return null;
    }

    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is not configured");
    }

    const token = jwt.sign(
        {
            role: "admin",
            email: adminEmail
        },
        process.env.JWT_SECRET,
        {
            expiresIn: process.env.JWT_EXPIRES_IN || "1h"
        }
    );

    return {
        token,
        admin: {
            email: adminEmail,
            role: "admin"
        }
    };
};