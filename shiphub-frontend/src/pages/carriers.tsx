import { useEffect, useState } from "react";
interface Carrier {
    id: number;
    carrier_code: string;
    name: string;
    tracking_url_template: string;
    is_active: boolean;
}

interface CarrierForm {
    carrier_code: string;
    name: string;
    tracking_url_template: string;
    is_active: boolean;
}

const emptyForm: CarrierForm = {
    carrier_code: "",
    name: "",
    tracking_url_template: "",
    is_active: true,
};

function Carriers() {
    const [carriers, setCarriers] = useState<Carrier[]>([]);
    const [form, setForm] = useState<CarrierForm>(emptyForm);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const getCarriers = async (): Promise<Carrier[]> => {
        const query = `
            query GetCarriers {
                carriers {
                    id
                    carrierCode
                    name
                    trackingUrlTemplate
                    isActive
                }
            }
        `;

        const response = await fetch(
            `${import.meta.env.VITE_API_URL}/graphql`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ query })
            }
        );

        const result = await response.json();

        if (result.errors) {
            throw new Error(result.errors[0].message);
        }

        if (!response.ok) {
            throw new Error("Failed to fetch carriers");
        }

        return result.data.carriers.map((carrier: any) => ({
            id: Number(carrier.id),
            carrier_code: carrier.carrierCode,
            name: carrier.name,
            tracking_url_template: carrier.trackingUrlTemplate,
            is_active: carrier.isActive
        }));
    };
    const fetchCarriers = async () => {
        try {
            setLoading(true);
            setError("");

            const data = await getCarriers();
            setCarriers(data);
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

        getCarriers()
            .then((data) => {
                if (!cancelled) {
                    setCarriers(data);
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

    const handleChange = (
        event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
    ) => {
        const { name, value } = event.target;

        setForm((previous) => ({
            ...previous,
            [name]: name === "is_active" ? value === "true" : value,
        }));
    };

    const resetForm = () => {
        setForm(emptyForm);
        setEditingId(null);
        setShowForm(false);
    };

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        try {
            setSaving(true);
            setError("");
            setSuccess("");

            const isEditing = editingId !== null;

            const mutation = isEditing
                ? `
                    mutation UpdateCarrier(
                        $id: ID!,
                        $input: UpdateCarrierInput!
                    ) {
                        updateCarrier(id: $id, input: $input) {
                            id
                            carrierCode
                            name
                            trackingUrlTemplate
                            isActive
                        }
                    }
                `
                : `
                    mutation CreateCarrier($input: CreateCarrierInput!) {
                        createCarrier(input: $input) {
                            id
                            carrierCode
                            name
                            trackingUrlTemplate
                            isActive
                        }
                    }
                `;

            const variables = {
                ...(isEditing ? { id: String(editingId) } : {}),
                input: {
                    carrierCode: form.carrier_code,
                    name: form.name,
                    trackingUrlTemplate: form.tracking_url_template,
                    isActive: form.is_active
                }
            };

            const response = await fetch(
                `${import.meta.env.VITE_API_URL}/graphql`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ query: mutation, variables })
                }
            );

            const result = await response.json();

            if (result.errors) {
                throw new Error(result.errors[0].message);
            }

            if (!response.ok) {
                throw new Error("Failed to save carrier");
            }

            setSuccess(
                isEditing
                    ? "Carrier updated successfully."
                    : "Carrier created successfully."
            );

            resetForm();
            await fetchCarriers();
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Something went wrong"
            );
        } finally {
            setSaving(false);
        }
    };
    const handleDelete = async (id: number) => {
        if (!window.confirm("Are you sure you want to delete this carrier?")) {
            return;
        }

        try {
            setError("");
            setSuccess("");

            const mutation = `
                mutation DeleteCarrier($id: ID!) {
                    deleteCarrier(id: $id) {
                        id
                        carrierCode
                        name
                    }
                }
            `;

            const response = await fetch(
                `${import.meta.env.VITE_API_URL}/graphql`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        query: mutation,
                        variables: { id: String(id) }
                    })
                }
            );

            const result = await response.json();

            if (result.errors) {
                throw new Error(result.errors[0].message);
            }

            if (!response.ok) {
                throw new Error("Failed to delete carrier");
            }

            setSuccess("Carrier deleted successfully.");
            await fetchCarriers();
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Something went wrong"
            );
        }
    };
    const handleEdit = (carrier: Carrier) => {
        setForm({
            carrier_code: carrier.carrier_code,
            name: carrier.name,
            tracking_url_template: carrier.tracking_url_template,
            is_active: carrier.is_active,
        });

        setEditingId(carrier.id);
        setShowForm(true);
        setError("");
        setSuccess("");
    };

    return (
        <div className="orders-page">
            <div className="page-heading">
                <div>
                    <h1>Carriers</h1>
                    <p>Manage your shipping carrier information.</p>
                </div>

                <button
                    className="primary-button"
                    onClick={() => {
                        resetForm();
                        setShowForm(!showForm);
                        setError("");
                        setSuccess("");
                    }}
                >
                    {showForm ? "Close Form" : "+ Add Carrier"}
                </button>
            </div>

            {success && <p className="success-message">{success}</p>}
            {error && <p className="error-message">{error}</p>}

            {showForm && (
                <div className="orders-card seller-form-card">
                    <h2>{editingId ? "Edit Carrier" : "Add New Carrier"}</h2>

                    <form onSubmit={handleSubmit}>
                        <div className="seller-form-grid">
                            <div className="form-group">
                                <label>Carrier Code</label>
                                <input
                                    name="carrier_code"
                                    value={form.carrier_code}
                                    onChange={handleChange}
                                    placeholder="Example: DHL"
                                    minLength={2}
                                    required
                                />
                            </div>

                            <div className="form-group">
                                <label>Carrier Name</label>
                                <input
                                    name="name"
                                    value={form.name}
                                    onChange={handleChange}
                                    placeholder="Example: DHL Express"
                                    minLength={2}
                                    required
                                />
                            </div>

                            <div className="form-group">
                                <label>Tracking URL Template</label>
                                <input
                                    type="url"
                                    name="tracking_url_template"
                                    value={form.tracking_url_template}
                                    onChange={handleChange}
                                    placeholder="https://example.com/track/{trackingNumber}"
                                    required
                                />
                            </div>

                            <div className="form-group">
                                <label>Status</label>
                                <select
                                    name="is_active"
                                    value={String(form.is_active)}
                                    onChange={handleChange}
                                >
                                    <option value="true">Active</option>
                                    <option value="false">Inactive</option>
                                </select>
                            </div>
                        </div>

                        <div className="form-actions">
                            <button
                                type="submit"
                                className="primary-button"
                                disabled={saving}
                            >
                                {saving
                                    ? "Saving..."
                                    : editingId
                                      ? "Update Carrier"
                                      : "Create Carrier"}
                            </button>

                            <button
                                type="button"
                                className="secondary-button"
                                onClick={resetForm}
                            >
                                Cancel
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="stats-card">
                <div>
                    <p>Total Carriers</p>
                    <h2>{carriers.length}</h2>
                </div>
                <div className="stats-icon">▣</div>
            </div>

            <div className="orders-card">
                <div className="orders-toolbar">
                    <h2>All Carriers</h2>
                </div>

                {loading ? (
                    <p className="message">Loading carriers...</p>
                ) : carriers.length === 0 ? (
                    <p className="message">No carriers found.</p>
                ) : (
                    <div className="table-container">
                        <table className="orders-table">
                            <thead>
                                <tr>
                                    <th>ID</th>
                                    <th>CARRIER CODE</th>
                                    <th>NAME</th>
                                    <th>TRACKING URL TEMPLATE</th>
                                    <th>STATUS</th>
                                    <th>ACTIONS</th>
                                </tr>
                            </thead>

                            <tbody>
                                {carriers.map((carrier) => (
                                    <tr key={carrier.id}>
                                        <td>{carrier.id}</td>
                                        <td>{carrier.carrier_code}</td>
                                        <td>{carrier.name}</td>
                                        <td>
                                            <span title={carrier.tracking_url_template}>
                                                {carrier.tracking_url_template}
                                            </span>
                                        </td>
                                        <td>
                                            <span
                                                className={`status-badge ${
                                                    carrier.is_active
                                                        ? "delivered"
                                                        : "cancelled"
                                                }`}
                                            >
                                                {carrier.is_active
                                                    ? "Active"
                                                    : "Inactive"}
                                            </span>
                                        </td>
                                        <td>
                                            <div className="action-buttons">
                                                <button
                                                    className="edit-button"
                                                    onClick={() =>
                                                        handleEdit(carrier)
                                                    }
                                                >
                                                    Edit
                                                </button>

                                                <button
                                                    className="delete-button"
                                                    onClick={() =>
                                                        handleDelete(carrier.id)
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

export default Carriers;