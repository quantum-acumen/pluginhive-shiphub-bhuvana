import postgresPool from "../config/postgres.js";

const PUBLIC_SELLER_FIELDS = `
    id, seller_code, name, contact_email,
    city, pickup_pincode, is_active, created_at
`;

// Create a new seller
export const createSeller = async (seller) => {
    const {
        seller_code,
        name,
        contact_email,
        city = "Unknown",
        pickup_pincode = "560001",
        is_active = true
    } = seller;

    const result = await postgresPool.query(
        `INSERT INTO sellers
         (seller_code, name, contact_email, city, pickup_pincode, is_active)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${PUBLIC_SELLER_FIELDS}`,
        [seller_code, name, contact_email, city, pickup_pincode, is_active]
    );

    return result.rows[0];
};

// Get all sellers
export const getAllSellers = async () => {
    const result = await postgresPool.query(
        `SELECT ${PUBLIC_SELLER_FIELDS}
         FROM sellers
         ORDER BY id`
    );

    return result.rows;
};

// Get seller by ID
export const getSellerById = async (sellerId) => {
    const result = await postgresPool.query(
        `SELECT ${PUBLIC_SELLER_FIELDS}
         FROM sellers
         WHERE id = $1`,
        [sellerId]
    );

    return result.rows[0];
};

// Update seller
export const updateSeller = async (sellerId, seller) => {
    const {
        seller_code,
        name,
        contact_email,
        city,
        pickup_pincode,
        is_active
    } = seller;

    const result = await postgresPool.query(
        `UPDATE sellers
         SET seller_code = $1,
             name = $2,
             contact_email = $3,
             city = $4,
             pickup_pincode = $5,
             is_active = $6
         WHERE id = $7
         RETURNING ${PUBLIC_SELLER_FIELDS}`,
        [
            seller_code,
            name,
            contact_email,
            city,
            pickup_pincode,
            is_active,
            sellerId
        ]
    );

    return result.rows[0];
};

// Delete seller
export const deleteSeller = async (sellerId) => {
    const result = await postgresPool.query(
        `DELETE FROM sellers
         WHERE id = $1
         RETURNING ${PUBLIC_SELLER_FIELDS}`,
        [sellerId]
    );

    return result.rows[0];
};