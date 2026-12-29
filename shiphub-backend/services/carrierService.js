import { invalidateRateCache } from "./rateCache.js";
import postgresPool from "../config/postgres.js";
const RATE_SUPPORTED_CARRIER_CODES = ["MOCK_EXPRESS", "SWIFT_POST"];
export const createCarrier = async (carrier) => {
    const {
        carrier_code,
        name,
        tracking_url_template,
        is_active = true
    } = carrier;
    const result = await postgresPool.query(
        `INSERT INTO carriers
         (carrier_code, name, tracking_url_template, is_active)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [carrier_code, name, tracking_url_template, is_active]
    );
    await invalidateRateCache();
    return result.rows[0];
};
export const getAllCarriers = async () => {
    const result = await postgresPool.query(
        "SELECT * FROM carriers ORDER BY id"
    );
    return result.rows;
};
export const getCarrierById = async (id) => {
    const result = await postgresPool.query(
        "SELECT * FROM carriers WHERE id = $1",
        [id]
    );

    return result.rows[0];
};
export const updateCarrier = async (carrierId, carrier) => {
    const {
        carrier_code,
        name,
        tracking_url_template,
        is_active
    } = carrier;

    const result = await postgresPool.query(
        `UPDATE carriers
         SET carrier_code = $1,
             name = $2,
             tracking_url_template = $3,
             is_active = $4
         WHERE id = $5
         RETURNING *`,
        [carrier_code, name, tracking_url_template, is_active, carrierId]
    );
    await invalidateRateCache();
    return result.rows[0];
};
export const deleteCarrier = async (id) => {
    const result = await postgresPool.query(
        "DELETE FROM carriers WHERE id = $1 RETURNING *",
        [id]
    );

    await invalidateRateCache();
    return result.rows[0];
};

// returning code for seller
export const getAvailableCarrierCodesForSeller = async (sellerId) => {
    const result = await postgresPool.query(
        `SELECT c.carrier_code
         FROM carriers c
         WHERE c.is_active = TRUE
           AND c.carrier_code = ANY($2::text[])
           AND (
               NOT EXISTS (  
                   SELECT 1
                   FROM seller_carriers sc
                   WHERE sc.seller_id = $1
               )
               OR EXISTS (     
                   SELECT 1
                   FROM seller_carriers sc
                   WHERE sc.seller_id = $1
                     AND sc.carrier_id = c.id
                     AND sc.is_enabled = TRUE
               )
           )
         ORDER BY c.id`,
        [sellerId, RATE_SUPPORTED_CARRIER_CODES]
    );

    return result.rows.map((row) => row.carrier_code);
};
// Return carrier assignments for one seller. This data is intended for admin management.
export const getSellerCarrierAssignments = async (sellerId) => {
    const result = await postgresPool.query(
        `SELECT
            sc.seller_id,
            sc.carrier_id,
            sc.account_reference,
            sc.account_number,
            sc.is_enabled,
            c.carrier_code,
            c.name AS carrier_name,
            c.is_active AS carrier_is_active
         FROM seller_carriers sc
         JOIN carriers c ON c.id = sc.carrier_id
         WHERE sc.seller_id = $1
         ORDER BY c.name`,
        [sellerId]
    );
    return result.rows;
};
export const assignCarrierToSeller = async ({
    seller_id,
    carrier_id,
    account_reference,
    account_number
}) => {
    const result = await postgresPool.query(
        `INSERT INTO seller_carriers
            (seller_id, carrier_id, account_reference, account_number, is_enabled)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (seller_id, carrier_id)
         DO UPDATE SET
            account_reference = EXCLUDED.account_reference,
            account_number = EXCLUDED.account_number,
            is_enabled = TRUE
         RETURNING *`,
        [seller_id, carrier_id, account_reference, account_number]
    );
    await invalidateRateCache();
    return result.rows[0];
};
export const updateSellerCarrierStatus = async (sellerId, carrierId, isEnabled) => {
    const result = await postgresPool.query(
        `UPDATE seller_carriers
         SET is_enabled = $3
         WHERE seller_id = $1 AND carrier_id = $2
         RETURNING *`,
        [sellerId, carrierId, isEnabled]
    );
    await invalidateRateCache();
    return result.rows[0];
};
