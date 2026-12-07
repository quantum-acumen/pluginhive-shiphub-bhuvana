
import { useEffect, useState } from "react";
import { graphqlRequest } from "../lib/api";
import { useAuth } from "../auth/AuthContext";


interface SellerProfile {
    id: string;
    sellerCode: string;
    name: string;
    contactEmail: string;
    city: string;
    pickupPincode: string;
    isActive: boolean;
}

interface SellerResponse {
    seller: SellerProfile | null;
}

function Sellers() {
    const { seller } = useAuth();

    const [profile, setProfile] = useState<SellerProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

   
    useEffect(() => {
        if (!seller?.id) return;

        let cancelled = false;

        const loadProfile = async () => {
            try {
                const data = await graphqlRequest<SellerResponse>(
                `
                    query GetMySeller($id: ID!) {
                        seller(id: $id) {
                            id
                            sellerCode
                            name
                            contactEmail
                            city
                            pickupPincode
                            isActive
                        }
                    }
                    `,
                    { id: String(seller.id) }
                );

                if (!cancelled) {
                    setProfile(data.seller);
                    if (!data.seller) setError("Seller profile not found.");
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load seller profile."
                    );
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        void loadProfile();

        return () => {
            cancelled = true;
        };
    }, [seller?.id]);

    if (!seller) {
        return <p>Please log in to view your seller profile.</p>;
    }

    return (
        <div className="orders-page">
            <div className="page-heading">
                <div>
                    <h1>My Seller Profile</h1>
                    <p>View your registered seller information.</p>
                </div>
            </div>

            {loading ? (
                <p className="message">Loading seller profile...</p>
            ) : error ? (
                <p className="error-message">{error}</p>
            ) : profile ? (
                <>
                    <div className="stats-card">
                        <div>
                            <p>Seller ID</p>
                            <h2>{profile.id}</h2>
                        </div>
                        <div className="stats-icon">♙</div>
                    </div>

                    <div className="orders-card">
                        <div className="orders-toolbar">
                            <h2>My Account Details</h2>
                            <span
                                className={`status-badge ${
                                    profile.isActive ? "delivered" : "cancelled"
                                }`}
                            >
                                {profile.isActive ? "Active" : "Inactive"}
                            </span>
                        </div>

                        <div className="details-grid">
                            <div className="detail-item">
                                <p>Seller Code</p>
                                <h3>{profile.sellerCode}</h3>
                            </div>

                            <div className="detail-item">
                                <p>Seller Name</p>
                                <h3>{profile.name}</h3>
                            </div>

                            <div className="detail-item">
                                <p>Email</p>
                                <h3>{profile.contactEmail}</h3>
                            </div>

                            <div className="detail-item">
                                <p>City</p>
                                <h3>{profile.city || "—"}</h3>
                            </div>

                            <div className="detail-item">
                                <p>Pickup Pincode</p>
                                <h3>{profile.pickupPincode || "—"}</h3>
                            </div>
                        </div>
                    </div>
                </>
            ) : null}
        </div>
    );
}

export default Sellers;
