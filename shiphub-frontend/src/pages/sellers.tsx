
import { useCallback, useEffect, useState } from "react";
import { graphqlRequest } from "../lib/api";
import { useAuth } from "../auth/AuthContext";

interface SellerProfile {
    id: string;
    sellerCode: string | null;
    name: string;
    contactEmail: string | null;
    city: string | null;
    pickupPincode: string | null;
    isActive: boolean | null;
}

interface SellersResponse {
    sellers: SellerProfile[];
}

interface SellerResponse {
    updateSeller: SellerProfile;
}

interface DeleteSellerResponse {
    deleteSeller: SellerProfile;
}

interface SellerForm {
    sellerCode: string;
    name: string;
    contactEmail: string;
    city: string;
    pickupPincode: string;
    isActive: boolean;
}

function Sellers() {
    const { adminToken } = useAuth();

    const [sellers, setSellers] = useState<SellerProfile[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [editingId, setEditingId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const [form, setForm] = useState<SellerForm>({
        sellerCode: "",
        name: "",
        contactEmail: "",
        city: "",
        pickupPincode: "",
        isActive: true
    });

    const fetchSellers = useCallback(async () => {
        if (!adminToken) {
            throw new Error("Administrator authentication required.");
        }

        return await graphqlRequest<SellersResponse>(
            `
                query GetAllSellers {
                    sellers {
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
            {},
            adminToken
        );
    }, [adminToken]);

    const loadSellers = async () => {
        if (!adminToken) return;

        try {
            setLoading(true);
            setError("");

            const data = await fetchSellers();
            setSellers(data.sellers);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to load sellers."
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!adminToken) return;

        let isMounted = true;

        const loadInitialSellers = async () => {
            try {
                const data = await fetchSellers();

                if (isMounted) {
                    setSellers(data.sellers);
                    setError("");
                }
            } catch (err) {
                if (isMounted) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load sellers."
                    );
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        void loadInitialSellers();

        return () => {
            isMounted = false;
        };
    }, [adminToken, fetchSellers]);


    const startEditing = (seller: SellerProfile) => {
        setEditingId(seller.id);
        setMessage("");
        setError("");

        setForm({
            sellerCode: seller.sellerCode || "",
            name: seller.name,
            contactEmail: seller.contactEmail || "",
            city: seller.city || "",
            pickupPincode: seller.pickupPincode || "",
            isActive: seller.isActive ?? false
        });
    };

    const cancelEditing = () => {
        setEditingId(null);
    };

    const handleUpdate = async (
        event: React.FormEvent<HTMLFormElement>
    ) => {
        event.preventDefault();

        if (!adminToken || !editingId) return;

        try {
            setSaving(true);
            setError("");
            setMessage("");

            const data = await graphqlRequest<SellerResponse>(
                `
                    mutation UpdateSeller(
                        $id: ID!,
                        $input: UpdateSellerInput!
                    ) {
                        updateSeller(id: $id, input: $input) {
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
                {
                    id: editingId,
                    input: form
                },
                adminToken
            );

            setSellers((previous) =>
                previous.map((seller) =>
                    seller.id === editingId
                        ? data.updateSeller
                        : seller
                )
            );

            setEditingId(null);
            setMessage("Seller updated successfully.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to update seller."
            );
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!adminToken) return;

        const confirmed = window.confirm(
            "Are you sure you want to delete this seller?"
        );

        if (!confirmed) return;

        try {
            setDeletingId(id);
            setError("");
            setMessage("");

            await graphqlRequest<DeleteSellerResponse>(
                `
                    mutation DeleteSeller($id: ID!) {
                        deleteSeller(id: $id) {
                            id
                        }
                    }
                `,
                { id },
                adminToken
            );

            setSellers((previous) =>
                previous.filter((seller) => seller.id !== id)
            );

            if (editingId === id) {
                setEditingId(null);
            }

            setMessage("Seller deleted successfully.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to delete seller."
            );
        } finally {
            setDeletingId(null);
        }
    };

    if (!adminToken) {
        return <p>Please log in as an administrator.</p>;
    }

    return (
        <div className="orders-page">
            <div className="page-heading">
                <div>
                    <h1>Seller Management</h1>
                    <p>View and manage registered ShipHub sellers.</p>
                </div>

                <button
                    type="button"
                    onClick={() => void loadSellers()}
                    disabled={loading}
                >
                    Refresh
                </button>
            </div>

            {message && (
                <p className="message">{message}</p>
            )}

            {error && (
                <p className="error-message">{error}</p>
            )}

            <div className="stats-card">
                <div>
                    <p>Total Registered Sellers</p>
                    <h2>{sellers.length}</h2>
                </div>
                <div className="stats-icon">♙</div>
            </div>

            {loading ? (
                <p className="message">Loading sellers...</p>
            ) : sellers.length === 0 ? (
                <div className="orders-card">
                    <p>No sellers found.</p>
                </div>
            ) : (
                <div className="orders-card">
                    <div className="orders-toolbar">
                        <h2>Registered Sellers</h2>
                        <span>{sellers.length} sellers</span>
                    </div>

                    <div style={{ overflowX: "auto" }}>
                        <table
                            style={{
                                width: "100%",
                                borderCollapse: "collapse",
                                textAlign: "left"
                            }}
                        >
                            <thead>
                                <tr>
                                    <th style={{ padding: "12px" }}>ID</th>
                                    <th style={{ padding: "12px" }}>Code</th>
                                    <th style={{ padding: "12px" }}>Name</th>
                                    <th style={{ padding: "12px" }}>Email</th>
                                    <th style={{ padding: "12px" }}>City</th>
                                    <th style={{ padding: "12px" }}>Status</th>
                                    <th style={{ padding: "12px" }}>Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {sellers.map((seller) => (
                                    <tr key={seller.id}>
                                        <td style={{ padding: "12px" }}>
                                            {seller.id}
                                        </td>
                                        <td style={{ padding: "12px" }}>
                                            {seller.sellerCode || "—"}
                                        </td>
                                        <td style={{ padding: "12px" }}>
                                            {seller.name}
                                        </td>
                                        <td style={{ padding: "12px" }}>
                                            {seller.contactEmail || "—"}
                                        </td>
                                        <td style={{ padding: "12px" }}>
                                            {seller.city || "—"}
                                        </td>
                                        <td style={{ padding: "12px" }}>
                                            <span
                                                className={`status-badge ${
                                                    seller.isActive
                                                        ? "delivered"
                                                        : "cancelled"
                                                }`}
                                            >
                                                {seller.isActive
                                                    ? "Active"
                                                    : "Inactive"}
                                            </span>
                                        </td>
                                        <td style={{ padding: "12px" }}>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    startEditing(seller)
                                                }
                                            >
                                                Edit
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void handleDelete(seller.id)
                                                }
                                                disabled={
                                                    deletingId === seller.id
                                                }
                                                style={{ marginLeft: "8px" }}
                                            >
                                                {deletingId === seller.id
                                                    ? "Deleting..."
                                                    : "Delete"}
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {editingId && (
                <div className="orders-card" style={{ marginTop: "24px" }}>
                    <div className="orders-toolbar">
                        <h2>Edit Seller</h2>
                    </div>

                    <form onSubmit={handleUpdate}>
                        <div className="details-grid">
                            <div className="detail-item">
                                <label>Seller Code</label>
                                <input
                                    value={form.sellerCode}
                                    onChange={(event) =>
                                        setForm({
                                            ...form,
                                            sellerCode: event.target.value
                                        })
                                    }
                                    required
                                />
                            </div>

                            <div className="detail-item">
                                <label>Seller Name</label>
                                <input
                                    value={form.name}
                                    onChange={(event) =>
                                        setForm({
                                            ...form,
                                            name: event.target.value
                                        })
                                    }
                                    required
                                />
                            </div>

                            <div className="detail-item">
                                <label>Email</label>
                                <input
                                    type="email"
                                    value={form.contactEmail}
                                    onChange={(event) =>
                                        setForm({
                                            ...form,
                                            contactEmail: event.target.value
                                        })
                                    }
                                    required
                                />
                            </div>

                            <div className="detail-item">
                                <label>City</label>
                                <input
                                    value={form.city}
                                    onChange={(event) =>
                                        setForm({
                                            ...form,
                                            city: event.target.value
                                        })
                                    }
                                />
                            </div>

                            <div className="detail-item">
                                <label>Pickup Pincode</label>
                                <input
                                    value={form.pickupPincode}
                                    onChange={(event) =>
                                        setForm({
                                            ...form,
                                            pickupPincode: event.target.value
                                        })
                                    }
                                />
                            </div>

                            <div className="detail-item">
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={form.isActive}
                                        onChange={(event) =>
                                            setForm({
                                                ...form,
                                                isActive: event.target.checked
                                            })
                                        }
                                    />
                                    {" "}Active Seller
                                </label>
                            </div>
                        </div>

                        <div style={{ marginTop: "20px" }}>
                            <button type="submit" disabled={saving}>
                                {saving ? "Saving..." : "Save Changes"}
                            </button>

                            <button
                                type="button"
                                onClick={cancelEditing}
                                disabled={saving}
                                style={{ marginLeft: "10px" }}
                            >
                                Cancel
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}

export default Sellers;
