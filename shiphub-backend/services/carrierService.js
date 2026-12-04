import postgresPool from "../config/postgres.js";

// Create carrier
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

// Get all carriers
export const getAllCarriers = async () => {
    const result = await postgresPool.query(
        "SELECT * FROM carriers ORDER BY id"
    );

    return result.rows;
};

// Get carrier by ID
export const getCarrierById = async (id) => {
    const result = await postgresPool.query(
        "SELECT * FROM carriers WHERE id = $1",
        [id]
    );

    return result.rows[0];
};

// Update carrier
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

// Delete carrier
export const deleteCarrier = async (id) => {
    const result = await postgresPool.query(
        "DELETE FROM carriers WHERE id = $1 RETURNING *",
        [id]
    );

    return result.rows[0];
};