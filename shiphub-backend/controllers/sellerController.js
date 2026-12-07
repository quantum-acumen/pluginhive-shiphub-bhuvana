
import {
    createSeller,
    getAllSellers,
    getSellerById,
    updateSeller,
    deleteSeller
} from "../services/sellerService.js";

// Create seller
export const createSellerController = async (req, res, next) => {
    try {
        const {
            seller_code,
            name,
            contact_email,
            city,
            pickup_pincode,
            is_active
        } = req.body || {};

        if (
            typeof seller_code !== "string" ||
            !seller_code.trim() ||
            typeof name !== "string" ||
            !name.trim() ||
            typeof contact_email !== "string" ||
            !contact_email.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Seller code, name and contact email must be valid strings"
            });
        }

        const seller = await createSeller({
            seller_code,
            name,
            contact_email,
            city,
            pickup_pincode,
            is_active
        });

        return res.status(201).json({
            success: true,
            data: seller
        });
    } catch (error) {
        next(error);
    }
};

// Get all sellers
export const getAllSellersController = async (req, res, next) => {
    try {
        const sellers = await getAllSellers();

        return res.status(200).json({
            success: true,
            count: sellers.length,
            data: sellers
        });
    } catch (error) {
        next(error);
    }
};

// Get seller by ID
export const getSellerByIdController = async (req, res, next) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid seller ID"
            });
        }

        const seller = await getSellerById(id);

        if (!seller) {
            return res.status(404).json({
                success: false,
                message: "Seller not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: seller
        });
    } catch (error) {
        next(error);
    }
};

// Update seller
export const updateSellerController = async (req, res, next) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid seller ID"
            });
        }

        const {
            seller_code,
            name,
            contact_email,
            city,
            pickup_pincode,
            is_active
        } = req.body || {};

        if (!seller_code || !name || !contact_email) {
            return res.status(400).json({
                success: false,
                message: "Seller code, name and contact email are required"
            });
        }

        const seller = await updateSeller(id, {
            seller_code,
            name,
            contact_email,
            city,
            pickup_pincode,
            is_active
        });

        if (!seller) {
            return res.status(404).json({
                success: false,
                message: "Seller not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: seller
        });
    } catch (error) {
        next(error);
    }
};

// Delete seller
export const deleteSellerController = async (req, res, next) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid seller ID"
            });
        }

        const seller = await deleteSeller(id);

        if (!seller) {
            return res.status(404).json({
                success: false,
                message: "Seller not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Seller deleted successfully",
            data: seller
        });
    } catch (error) {
        next(error);
    }
};
