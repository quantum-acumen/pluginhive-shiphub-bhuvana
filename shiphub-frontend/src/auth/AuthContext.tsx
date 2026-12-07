/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

export interface Seller {
    id: number;
    seller_code: string;
    name: string;
    contact_email: string;
    city: string;
    pickup_pincode: string;
    is_active: boolean;
}

interface AuthContextType {
    token: string | null;
    seller: Seller | null;
    login: (email: string, password: string) => Promise<void>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_URL = import.meta.env.VITE_API_URL;

export function AuthProvider({ children }: { children: ReactNode }) {
    const [token, setToken] = useState<string | null>(
        () => sessionStorage.getItem("shiphub_token")
    );

    const [seller, setSeller] = useState<Seller | null>(() => {
        const saved = sessionStorage.getItem("shiphub_seller");
        return saved ? JSON.parse(saved) as Seller : null;
    });

    const login = async (email: string, password: string) => {
        let response: Response;

        try {
            response = await fetch(`${API_URL}/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contact_email: email,
                    password
                })
            });
        } catch {
            throw new Error("Unable to connect to ShipHub. Please try again.");
        }

        const result = await response.json().catch(() => null);

        if (response.status === 429) {
            throw new Error(
                result?.message ||
                "Too many login attempts. Please try again after 15 minutes."
            );
        }

        if (response.status === 401) {
            throw new Error("Invalid email or password.");
        }

        if (!response.ok || !result?.success || !result.data?.token) {
            throw new Error(
                result?.message || "Login failed. Please try again."
            );
        }

        const newToken = result.data.token as string;
        const newSeller = result.data.seller as Seller;

        sessionStorage.setItem("shiphub_token", newToken);
        sessionStorage.setItem("shiphub_seller", JSON.stringify(newSeller));

        setToken(newToken);
        setSeller(newSeller);
    };

    const logout = () => {
        sessionStorage.removeItem("shiphub_token");
        sessionStorage.removeItem("shiphub_seller");
        setToken(null);
        setSeller(null);
    };

    return (
        <AuthContext.Provider value={{ token, seller, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error("useAuth must be used inside AuthProvider");
    }

    return context;
}