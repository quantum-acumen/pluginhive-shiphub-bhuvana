import {
    createCarrier,
    getAllCarriers,
    getCarrierById,
    updateCarrier,
    deleteCarrier
} from "../services/carrierService.js";
export const createCarrierController = async (req, res, next) => {
    try {
        const {
            carrier_code,
            name,
            tracking_url_template,
            is_active
        } = req.body || {};
        if (typeof carrier_code !== "string" || carrier_code.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid carrier code is required"
            });
        }
        if (typeof name !== "string" || name.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid carrier name is required"
            });
        }
        if (
            typeof tracking_url_template !== "string" ||
            !tracking_url_template.trim().startsWith("https://")
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid HTTPS tracking URL template is required"
            });
        }
        const carrier = await createCarrier({
            carrier_code: carrier_code.trim(),
            name: name.trim(),
            tracking_url_template: tracking_url_template.trim(),
            is_active: is_active ?? true
        });

        return res.status(201).json({
            success: true,
            data: carrier
        });
    } catch (error) {
        next(error);
    }
};
export const getAllCarriersController = async (req, res, next) => {
    try {
        const carriers = await getAllCarriers();

        return res.status(200).json({
            success: true,
            count: carriers.length,
            data: carriers
        });
    } catch (error) {
        next(error);
    }
};
export const getCarrierByIdController = async (req, res, next) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid carrier ID"
            });
        }

        const carrier = await getCarrierById(id);

        if (!carrier) {
            return res.status(404).json({
                success: false,
                message: "Carrier not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: carrier
        });
    } catch (error) {
        next(error);
    }
};
export const updateCarrierController = async (req, res, next) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid carrier ID"
            });
        }

        const {
            carrier_code,
            name,
            tracking_url_template,
            is_active
        } = req.body || {};

        if (typeof carrier_code !== "string" || carrier_code.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid carrier code is required"
            });
        }

        if (typeof name !== "string" || name.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid carrier name is required"
            });
        }

        if (
            typeof tracking_url_template !== "string" ||
            !tracking_url_template.trim().startsWith("https://")
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid HTTPS tracking URL template is required"
            });
        }

        const carrier = await updateCarrier(id, {
            carrier_code: carrier_code.trim(),
            name: name.trim(),
            tracking_url_template: tracking_url_template.trim(),
            is_active: is_active ?? true
        });

        if (!carrier) {
            return res.status(404).json({
                success: false,
                message: "Carrier not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: carrier
        });
    } catch (error) {
        next(error);
    }
};
export const deleteCarrierController = async (req, res, next) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid carrier ID"
            });
        }

        const carrier = await deleteCarrier(id);

        if (!carrier) {
            return res.status(404).json({
                success: false,
                message: "Carrier not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Carrier deleted successfully",
            data: carrier
        });
    } catch (error) {
        next(error);
    }
};