import { useEffect, useState } from "react";

interface Seller {
    id: number;
    seller_code: string;
    name: string;
    contact_email: string;
    city: string;
    pickup_pincode: string;
    is_active: boolean;
}

interface SellerForm {
    seller_code: string;
    name: string;
    contact_email: string;
    city: string;
    pickup_pincode: string;
    is_active: boolean;
}

const API_URL = import.meta.env.VITE_API_URL;

const emptyForm: SellerForm = {
    seller_code: "",
    name: "",
    contact_email: "",
    city: "",
    pickup_pincode: "",
    is_active: true
};

function Sellers() {
    const [sellers, setSellers] = useState<Seller[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [form, setForm] = useState<SellerForm>(emptyForm);
    const [saving, setSaving] = useState(false);

    const getSellers = async (): Promise<Seller[]> => {
        const response = await fetch(`${API_URL}/sellers`);
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Failed to fetch sellers");
        }

        return result.data;
    };

    const fetchSellers = async () => {
        try {
            setLoading(true);
            setError("");

            const data = await getSellers();
            setSellers(data);
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Something went wrong"
            );
        } finally {
            setLoading(false);
        }
    };

   useEffect(() => {
        let cancelled = false;

        getSellers()
            .then((data) => {
                if (!cancelled) {
                    setSellers(data);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Something went wrong"
                    );
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, []);
    const openAddForm = () => {
        setEditingId(null);
        setForm(emptyForm);
        setError("");
        setSuccess("");
        setShowForm(true);
    };

    const openEditForm = (seller: Seller) => {
        setEditingId(seller.id);

        setForm({
            seller_code: seller.seller_code,
            name: seller.name,
            contact_email: seller.contact_email,
            city: seller.city,
            pickup_pincode: seller.pickup_pincode,
            is_active: seller.is_active
        });

        setError("");
        setSuccess("");
        setShowForm(true);
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();

        setSaving(true);
        setError("");
        setSuccess("");

        try {
            const response = await fetch(
                editingId
                    ? `${API_URL}/sellers/${editingId}`
                    : `${API_URL}/sellers`,
                {
                    method: editingId ? "PUT" : "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(form)
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || "Failed to save seller");
            }

            setShowForm(false);
            setForm(emptyForm);
            setEditingId(null);

            setSuccess(
                editingId
                    ? "Seller updated successfully."
                    : "Seller created successfully."
            );

            await fetchSellers();
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Something went wrong"
            );
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: number) => {
        const confirmed = window.confirm(
            "Are you sure you want to delete this seller?"
        );

        if (!confirmed) return;

        setError("");
        setSuccess("");

        try {
            const response = await fetch(`${API_URL}/sellers/${id}`, {
                method: "DELETE"
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || "Failed to delete seller");
            }

            setSuccess("Seller deleted successfully.");
            await fetchSellers();
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Something went wrong"
            );
        }
    };

    return (
        <div className="orders-page">
            <div className="page-heading">
                <div>
                    <h1>Sellers</h1>
                    <p>Manage your registered sellers.</p>
                </div>

                <button className="submit-button" onClick={openAddForm}>
                    + Add Seller
                </button>
            </div>

            {success && <p className="success-message">{success}</p>}
            {error && <p className="error-message">{error}</p>}

            {showForm && (
                <div className="form-card seller-form-card">
                    <h2>{editingId ? "Edit Seller" : "Add New Seller"}</h2>
                    <p className="form-description">
                        Enter the seller information below.
                    </p>

                    <form onSubmit={handleSubmit}>
                        <div className="seller-form-grid">
                            <div className="form-group">
                                <label>Seller Code</label>
                                <input
                                    required
                                    minLength={2}
                                    value={form.seller_code}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            seller_code: e.target.value
                                        })
                                    }
                                    placeholder="Enter seller code"
                                />
                            </div>

                            <div className="form-group">
                                <label>Seller Name</label>
                                <input
                                    required
                                    minLength={2}
                                    value={form.name}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            name: e.target.value
                                        })
                                    }
                                    placeholder="Enter seller name"
                                />
                            </div>

                            <div className="form-group">
                                <label>Contact Email</label>
                                <input
                                    type="email"
                                    required
                                    value={form.contact_email}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            contact_email: e.target.value
                                        })
                                    }
                                    placeholder="Enter email"
                                />
                            </div>

                            <div className="form-group">
                                <label>City</label>
                                <input
                                    value={form.city}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            city: e.target.value
                                        })
                                    }
                                    placeholder="Enter city"
                                />
                            </div>

                            <div className="form-group">
                                <label>Pickup Pincode</label>
                                <input
                                    value={form.pickup_pincode}
                                    maxLength={6}
                                    pattern="[0-9]{6}"
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            pickup_pincode: e.target.value
                                        })
                                    }
                                    placeholder="Six-digit pincode"
                                />
                            </div>

                            <div className="form-group">
                                <label>Status</label>
                                <select
                                    value={String(form.is_active)}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            is_active: e.target.value === "true"
                                        })
                                    }
                                >
                                    <option value="true">Active</option>
                                    <option value="false">Inactive</option>
                                </select>
                            </div>
                        </div>

                        <div className="form-actions">
                            <button
                                type="button"
                                className="cancel-button"
                                onClick={() => setShowForm(false)}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="submit-button"
                                disabled={saving}
                            >
                                {saving
                                    ? "Saving..."
                                    : editingId
                                      ? "Update Seller"
                                      : "Create Seller"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="stats-card">
                <div>
                    <p>Total Sellers</p>
                    <h2>{sellers.length}</h2>
                </div>
                <div className="stats-icon">♙</div>
            </div>

            <div className="orders-card">
                <div className="orders-toolbar">
                    <h2>All Sellers</h2>
                </div>

                {loading ? (
                    <p className="message">Loading sellers...</p>
                ) : sellers.length === 0 ? (
                    <p className="message">No sellers found.</p>
                ) : (
                    <div className="table-container">
                        <table className="orders-table">
                            <thead>
                                <tr>
                                    <th>ID</th>
                                    <th>SELLER CODE</th>
                                    <th>NAME</th>
                                    <th>EMAIL</th>
                                    <th>CITY</th>
                                    <th>PINCODE</th>
                                    <th>STATUS</th>
                                    <th>ACTIONS</th>
                                </tr>
                            </thead>

                            <tbody>
                                {sellers.map((seller) => (
                                    <tr key={seller.id}>
                                        <td>{seller.id}</td>
                                        <td>{seller.seller_code}</td>
                                        <td>{seller.name}</td>
                                        <td>{seller.contact_email}</td>
                                        <td>{seller.city}</td>
                                        <td>{seller.pickup_pincode}</td>
                                        <td>
                                            <span
                                                className={`status-badge ${
                                                    seller.is_active
                                                        ? "delivered"
                                                        : "cancelled"
                                                }`}
                                            >
                                                {seller.is_active
                                                    ? "Active"
                                                    : "Inactive"}
                                            </span>
                                        </td>
                                        <td>
                                            <div className="action-buttons">
                                                <button
                                                    className="edit-button"
                                                    onClick={() =>
                                                        openEditForm(seller)
                                                    }
                                                >
                                                    Edit
                                                </button>

                                                <button
                                                    className="delete-button"
                                                    onClick={() =>
                                                        handleDelete(seller.id)
                                                    }
                                                >
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}

export default Sellers;