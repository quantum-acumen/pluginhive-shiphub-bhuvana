import {
    jest,
    describe,
    test,
    expect,
    beforeEach
} from "@jest/globals";

import jwt from "jsonwebtoken";

// Mock the database so these tests never change real test records.
const postgresPoolMock = {
    query: jest.fn()
};

// Mock the login service so controller behaviour can be tested separately.
const loginSellerMock = jest.fn();
const loginAdminMock = jest.fn();

jest.unstable_mockModule("../config/postgres.js", () => ({
    default: postgresPoolMock
}));

jest.unstable_mockModule("../services/authService.js", () => ({
    registerSeller: jest.fn(),
    loginSeller: loginSellerMock,
    loginAdmin: loginAdminMock
}));

const { loginController } = await import("../controllers/authController.js");
const { authenticateSeller } = await import("../middleware/authMiddleware.js");

const mockResponse = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
};

describe("Authentication and JWT tests", () => {
    const secret = "test-only-jwt-secret-for-shiphub";

    beforeEach(() => {
        jest.clearAllMocks();

        process.env.JWT_SECRET = secret;
        delete process.env.ADMIN_EMAIL;

        postgresPoolMock.query.mockResolvedValue({
            rows: [{
                id: 10,
                seller_code: "TEST-SELLER",
                name: "Test Seller",
                contact_email: "seller@example.com",
                city: "Bengaluru",
                pickup_pincode: "560001",
                is_active: true
            }]
        });
    });

    test("should return 200 when seller login succeeds", async () => {
        loginSellerMock.mockResolvedValue({
            token: "test-seller-token",
            seller: {
                id: 10,
                name: "Test Seller",
                contact_email: "seller@example.com"
            }
        });

        const req = {
            body: {
                contact_email: "seller@example.com",
                password: "correct-password"
            }
        };

        const res = mockResponse();
        const next = jest.fn();

        await loginController(req, res, next);

        expect(loginSellerMock).toHaveBeenCalledWith(
            "seller@example.com",
            "correct-password"
        );
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].success).toBe(true);
        expect(next).not.toHaveBeenCalled();
    });

    test("should return 401 when login credentials are incorrect", async () => {
        loginSellerMock.mockResolvedValue(null);

        const req = {
            body: {
                contact_email: "seller@example.com",
                password: "wrong-password"
            }
        };

        const res = mockResponse();

        await loginController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json.mock.calls[0][0].success).toBe(false);
    });

    test("should return 400 when login input is invalid", async () => {
        const req = {
            body: {
                contact_email: "",
                password: ""
            }
        };

        const res = mockResponse();

        await loginController(req, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
        expect(loginSellerMock).not.toHaveBeenCalled();
    });

    test("should reject a request when the JWT is missing", async () => {
        const req = { headers: {} };
        const res = mockResponse();
        const next = jest.fn();

        await authenticateSeller(req, res, next);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(next).not.toHaveBeenCalled();
        expect(postgresPoolMock.query).not.toHaveBeenCalled();
    });

    test("should reject an invalid JWT", async () => {
        const req = {
            headers: {
                authorization: "Bearer invalid-token"
            }
        };

        const res = mockResponse();
        const next = jest.fn();

        await authenticateSeller(req, res, next);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(next).not.toHaveBeenCalled();
        expect(postgresPoolMock.query).not.toHaveBeenCalled();
    });

    test("should reject an expired JWT", async () => {
        const expiredToken = jwt.sign(
            { sellerId: 10, role: "seller" },
            secret,
            { expiresIn: "-1s" }
        );

        const req = {
            headers: {
                authorization: `Bearer ${expiredToken}`
            }
        };

        const res = mockResponse();
        const next = jest.fn();

        await authenticateSeller(req, res, next);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json.mock.calls[0][0].message).toMatch(/expired/i);
        expect(next).not.toHaveBeenCalled();
        expect(postgresPoolMock.query).not.toHaveBeenCalled();
    });

    test("should accept a valid seller JWT", async () => {
        const token = jwt.sign(
            { sellerId: 10, role: "seller" },
            secret,
            { expiresIn: "1h" }
        );

        const req = {
            headers: {
                authorization: `Bearer ${token}`
            }
        };

        const res = mockResponse();
        const next = jest.fn();

        await authenticateSeller(req, res, next);

        expect(postgresPoolMock.query).toHaveBeenCalledWith(
            expect.stringContaining("WHERE id = $1 AND is_active = TRUE"),
            [10]
        );
        expect(req.seller.id).toBe(10);
        expect(next).toHaveBeenCalledTimes(1);
        expect(res.status).not.toHaveBeenCalled();
    });
});
