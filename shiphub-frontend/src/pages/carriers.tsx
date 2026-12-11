import { useCallback, useEffect, useState} from "react";
import { graphqlRequest } from "../lib/api";
import { useAuth } from "../auth/AuthContext";
import type { FormEvent } from "react";
interface Carrier {
    id: string;
    carrierCode: string;
    name: string;
    trackingUrlTemplate: string;
    isActive: boolean;
}

interface CarriersResponse {
    carriers: Carrier[];
}

interface CarrierForm {
    carrierCode: string;
    name: string;
    trackingUrlTemplate: string;
    isActive: boolean;
}

const emptyForm: CarrierForm = {
    carrierCode: "",
    name: "",
    trackingUrlTemplate: "",
    isActive: true
};

function Carriers() {
    const { adminToken } = useAuth();

    const [carriers, setCarriers] = useState<Carrier[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const [editingId, setEditingId] = useState<string | null>(null);
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [form, setForm] = useState<CarrierForm>(emptyForm);

    const fetchCarriers = useCallback(async () => {
        return await graphqlRequest<CarriersResponse>(`
            query GetCarriers {
                carriers {
                    id
                    carrierCode
                    name
                    trackingUrlTemplate
                    isActive
                }
            }
        `, {}, adminToken ?? "");
    }, [adminToken]);

    const loadCarriers = async () => {
        setLoading(true);
        setError("");

        try {
            const data = await fetchCarriers();
            setCarriers(data.carriers);
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to load carriers"
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        let isMounted = true;

        const loadInitialCarriers = async () => {
            try {
                const data = await fetchCarriers();

                if (isMounted) {
                    setCarriers(data.carriers);
                    setError("");
                }
            } catch (err) {
                if (isMounted) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load carriers"
                    );
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        void loadInitialCarriers();

        return () => {
            isMounted = false;
        };
    }, [fetchCarriers]);

    const openCreateForm = () => {
        setEditingId(null);
        setForm(emptyForm);
        setShowCreateForm(true);
        setError("");
        setMessage("");
    };

    const cancelCreate = () => {
        setShowCreateForm(false);
        setForm(emptyForm);
        setError("");
    };

    const handleCreate = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();

        if (
            !form.carrierCode.trim() ||
            !form.name.trim() ||
            !form.trackingUrlTemplate.trim()
        ) {
            setError("Please fill in all carrier fields.");
            return;
        }

        setSaving(true);
        setError("");
        setMessage("");

        try {
            const data = await graphqlRequest<{
                createCarrier: Carrier;
            }>(
                `
                mutation CreateCarrier($input: CreateCarrierInput!) {
                    createCarrier(input: $input) {
                        id
                        carrierCode
                        name
                        trackingUrlTemplate
                        isActive
                    }
                }
                `,
                {
                    input: {
                        carrierCode: form.carrierCode.trim(),
                        name: form.name.trim(),
                        trackingUrlTemplate: form.trackingUrlTemplate.trim(),
                        isActive: form.isActive
                    }
                },
                adminToken ?? ""
            );

            setCarriers((previous) => [
                ...previous,
                data.createCarrier
            ]);

            setShowCreateForm(false);
            setForm(emptyForm);
            setMessage("Carrier created successfully.");
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to create carrier"
            );
        } finally {
            setSaving(false);
        }
    };

    const startEditing = (carrier: Carrier) => {
        setShowCreateForm(false);
        setEditingId(carrier.id);

        setForm({
            carrierCode: carrier.carrierCode,
            name: carrier.name,
            trackingUrlTemplate: carrier.trackingUrlTemplate,
            isActive: carrier.isActive
        });

        setError("");
        setMessage("");
    };

    const cancelEditing = () => {
        setEditingId(null);
        setForm(emptyForm);
        setError("");
    };

    const handleSave = async (id: string) => {
        if (
            !form.carrierCode.trim() ||
            !form.name.trim() ||
            !form.trackingUrlTemplate.trim()
        ) {
            setError("Please fill in all carrier fields.");
            return;
        }

        setSaving(true);
        setError("");
        setMessage("");

        try {
            const data = await graphqlRequest<{
                updateCarrier: Carrier;
            }>(
                `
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
                `,
                {
                    id,
                    input: {
                        carrierCode: form.carrierCode.trim(),
                        name: form.name.trim(),
                        trackingUrlTemplate: form.trackingUrlTemplate.trim(),
                        isActive: form.isActive
                    }
                },
                adminToken ?? ""
            );

            setCarriers((previous) =>
                previous.map((carrier) =>
                    carrier.id === id ? data.updateCarrier : carrier
                )
            );

            setEditingId(null);
            setForm(emptyForm);
            setMessage("Carrier updated successfully.");
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to update carrier"
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="orders-page">
            <div className="page-heading">
                <div>
                    <h1>Carriers</h1>
                    <p>View and manage shipping carrier information.</p>
                </div>

                <button
                    type="button"
                    onClick={openCreateForm}
                    disabled={saving}
                >
                    + Create Carrier
                </button>
            </div>

            {error && <p className="error-message">{error}</p>}
            {message && <p className="success-message">{message}</p>}

            {showCreateForm && (
                <div className="orders-card">
                    <div className="orders-toolbar">
                        <h2>Create New Carrier</h2>
                    </div>

                    <form onSubmit={(e) => void handleCreate(e)}>
                        <div>
                            <label>Carrier Code</label>
                            <input
                                type="text"
                                value={form.carrierCode}
                                placeholder="Example: DHL"
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        carrierCode: e.target.value
                                    })
                                }
                                required
                            />
                        </div>

                        <div>
                            <label>Carrier Name</label>
                            <input
                                type="text"
                                value={form.name}
                                placeholder="Example: DHL Express"
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        name: e.target.value
                                    })
                                }
                                required
                            />
                        </div>

                        <div>
                            <label>Tracking URL Template</label>
                            <input
                                type="text"
                                value={form.trackingUrlTemplate}
                                placeholder="Enter the carrier tracking URL template"
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        trackingUrlTemplate: e.target.value
                                    })
                                }
                                required
                            />
                        </div>

                        <div>
                            <label>Status</label>
                            <select
                                value={form.isActive ? "true" : "false"}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        isActive: e.target.value === "true"
                                    })
                                }
                            >
                                <option value="true">Active</option>
                                <option value="false">Inactive</option>
                            </select>
                        </div>

                        <button type="submit" disabled={saving}>
                            {saving ? "Creating..." : "Create Carrier"}
                        </button>

                        <button
                            type="button"
                            disabled={saving}
                            onClick={cancelCreate}
                        >
                            Cancel
                        </button>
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
                    <h2>Available Carriers</h2>
                    <button
                        type="button"
                        onClick={() => void loadCarriers()}
                    >
                        Refresh
                    </button>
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
                                    <th>TRACKING URL</th>
                                    <th>STATUS</th>
                                    <th>ACTION</th>
                                </tr>
                            </thead>

                            <tbody>
                                {carriers.map((carrier) => (
                                    <tr key={carrier.id}>
                                        <td>{carrier.id}</td>

                                        <td>
                                            {editingId === carrier.id ? (
                                                <input
                                                    value={form.carrierCode}
                                                    onChange={(e) =>
                                                        setForm({
                                                            ...form,
                                                            carrierCode: e.target.value
                                                        })
                                                    }
                                                />
                                            ) : carrier.carrierCode}
                                        </td>

                                        <td>
                                            {editingId === carrier.id ? (
                                                <input
                                                    value={form.name}
                                                    onChange={(e) =>
                                                        setForm({
                                                            ...form,
                                                            name: e.target.value
                                                        })
                                                    }
                                                />
                                            ) : carrier.name}
                                        </td>

                                        <td>
                                            {editingId === carrier.id ? (
                                                <input
                                                    value={form.trackingUrlTemplate}
                                                    onChange={(e) =>
                                                        setForm({
                                                            ...form,
                                                            trackingUrlTemplate: e.target.value
                                                        })
                                                    }
                                                />
                                            ) : (
                                                <span title={carrier.trackingUrlTemplate}>
                                                    {carrier.trackingUrlTemplate}
                                                </span>
                                            )}
                                        </td>

                                        <td>
                                            {editingId === carrier.id ? (
                                                <select
                                                    value={form.isActive ? "true" : "false"}
                                                    onChange={(e) =>
                                                        setForm({
                                                            ...form,
                                                            isActive: e.target.value === "true"
                                                        })
                                                    }
                                                >
                                                    <option value="true">Active</option>
                                                    <option value="false">Inactive</option>
                                                </select>
                                            ) : (
                                                <span
                                                    className={`status-badge ${
                                                        carrier.isActive
                                                            ? "delivered"
                                                            : "cancelled"
                                                    }`}
                                                >
                                                    {carrier.isActive
                                                        ? "Active"
                                                        : "Inactive"}
                                                </span>
                                            )}
                                        </td>

                                        <td>
                                            {editingId === carrier.id ? (
                                                <>
                                                    <button
                                                        type="button"
                                                        disabled={saving}
                                                        onClick={() =>
                                                            void handleSave(carrier.id)
                                                        }
                                                    >
                                                        {saving ? "Saving..." : "Save"}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={saving}
                                                        onClick={cancelEditing}
                                                    >
                                                        Cancel
                                                    </button>
                                                </>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => startEditing(carrier)}
                                                >
                                                    Edit
                                                </button>
                                            )}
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