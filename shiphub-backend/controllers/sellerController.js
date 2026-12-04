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
        } = req.body;

        if (!seller_code || seller_code.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid seller code is required"
            });
        }

        if (!name || name.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid seller name is required"
            });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!contact_email || !emailRegex.test(contact_email)) {
            return res.status(400).json({
                success: false,
                message: "Valid contact email is required"
            });
        }

        if (pickup_pincode && !/^\d{6}$/.test(pickup_pincode)) {
            return res.status(400).json({
                success: false,
                message: "Pickup pincode must contain exactly 6 digits"
            });
        }

        const seller = await createSeller({
            seller_code: seller_code.trim(),
            name: name.trim(),
            contact_email: contact_email.trim(),
            city: city?.trim() || "Unknown",
            pickup_pincode: pickup_pincode || "560001",
            is_active: is_active ?? true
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
        const sellerId = Number(req.params.id);

        if (!Number.isInteger(sellerId) || sellerId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid seller ID"
            });
        }

        const seller = await getSellerById(sellerId);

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
        const sellerId = Number(req.params.id);

        if (!Number.isInteger(sellerId) || sellerId <= 0) {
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
        } = req.body;

        if (!seller_code || seller_code.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid seller code is required"
            });
        }

        if (!name || name.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid seller name is required"
            });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!contact_email || !emailRegex.test(contact_email)) {
            return res.status(400).json({
                success: false,
                message: "Valid contact email is required"
            });
        }

        if (pickup_pincode && !/^\d{6}$/.test(pickup_pincode)) {
            return res.status(400).json({
                success: false,
                message: "Pickup pincode must contain exactly 6 digits"
            });
        }

        const seller = await updateSeller(sellerId, {
            seller_code: seller_code.trim(),
            name: name.trim(),
            contact_email: contact_email.trim(),
            city: city?.trim() || "Unknown",
            pickup_pincode: pickup_pincode || "560001",
            is_active: is_active ?? true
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
        const sellerId = Number(req.params.id);

        if (!Number.isInteger(sellerId) || sellerId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid seller ID"
            });
        }

        const seller = await deleteSeller(sellerId);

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