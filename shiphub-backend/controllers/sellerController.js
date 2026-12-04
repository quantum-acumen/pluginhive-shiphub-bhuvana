import {
    createSeller,
    getAllSellers,
    getSellerById,
    updateSeller,
    deleteSeller
} from "../services/sellerService.js";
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

        if (typeof seller_code !== "string" || seller_code.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid seller code is required"
            });
        }

        if (typeof name !== "string" || name.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid seller name is required"
            });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (typeof contact_email !== "string" || !emailRegex.test(contact_email.trim())) {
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
        } = req.body || {};
        if (typeof seller_code !== "string" || seller_code.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid seller code is required"
            });
        }

        if (typeof name !== "string" || name.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Valid seller name is required"
            });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (typeof contact_email !== "string" || !emailRegex.test(contact_email.trim())) {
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
            city: typeof city === "string" ? city.trim() || "Unknown" : "Unknown",
            pickup_pincode: typeof pickup_pincode === "string" ? pickup_pincode : "560001",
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