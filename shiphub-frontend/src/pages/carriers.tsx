import { useCallback, useEffect, useState} from "react";
import { graphqlRequest } from "../lib/api";
import { useAuth } from "../auth/AuthContext";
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

const RATE_SUPPORTED_CARRIERS = new Set(["MOCK_EXPRESS", "SWIFT_POST"]);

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
    const [deletingId, setDeletingId] = useState<string | null>(null);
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

    const startEditing = (carrier: Carrier) => {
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

    const handleDelete = async (carrier: Carrier) => {
        if (RATE_SUPPORTED_CARRIERS.has(carrier.carrierCode)) return;
        if (!window.confirm(`Delete catalog-only carrier ${carrier.name}?`)) return;

        setDeletingId(carrier.id);
        setError("");
        setMessage("");

        try {
            await graphqlRequest<{ deleteCarrier: Carrier }>(
                `
                mutation DeleteCarrier($id: ID!) {
                    deleteCarrier(id: $id) {
                        id
                        carrierCode
                        name
                        trackingUrlTemplate
                        isActive
                    }
                }
                `,
                { id: carrier.id },
                adminToken ?? ""
            );

            setCarriers(previous => previous.filter(item => item.id !== carrier.id));
            setMessage(`${carrier.name} was deleted.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to delete carrier");
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="orders-page">
            <div className="page-heading">
                <div>
                    <h1>Carriers</h1>
                    <p>Manage carrier details and availability for order shipping.</p>
                </div>
            </div>

            <p className="message">
                Rate quotes are connected for Mock Express and Swift Post. A new carrier needs a carrier-service integration before it can appear in order quotes.
            </p>

            {error && <p className="error-message">{error}</p>}
            {message && <p className="success-message">{message}</p>}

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
                                    <th>RATE SUPPORT</th>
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
                                                    readOnly
                                                />
                                            ) : carrier.carrierCode}
                                        </td>

                                        <td>
                                            {RATE_SUPPORTED_CARRIERS.has(carrier.carrierCode) ?
                                                "Connected" : "Catalog only"}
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
                                                <>
                                                    <button
                                                        type="button"
                                                        disabled={deletingId !== null}
                                                        onClick={() => startEditing(carrier)}
                                                    >
                                                        Edit
                                                    </button>
                                                    {!RATE_SUPPORTED_CARRIERS.has(carrier.carrierCode) && (
                                                        <button
                                                            type="button"
                                                            disabled={deletingId !== null}
                                                            onClick={() => void handleDelete(carrier)}
                                                        >
                                                            {deletingId === carrier.id ? "Deleting..." : "Delete"}
                                                        </button>
                                                    )}
                                                </>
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
