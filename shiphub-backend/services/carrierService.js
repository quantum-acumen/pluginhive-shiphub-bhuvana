import postgresPool from "../config/postgres.js";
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

    return result.rows[0];
};
export const deleteCarrier = async (id) => {
    const result = await postgresPool.query(
        "DELETE FROM carriers WHERE id = $1 RETURNING *",
        [id]
    );

    return result.rows[0];
};

export const getAvailableCarrierCodesForSeller = async (sellerId) => {
    const result = await postgresPool.query(
        `SELECT c.carrier_code
         FROM carriers c
         WHERE c.is_active = TRUE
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
        [sellerId]
    );

    return result.rows.map((row) => row.carrier_code);
};
