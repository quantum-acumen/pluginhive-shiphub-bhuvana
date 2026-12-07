
import { useEffect, useState } from "react";
import { graphqlRequest } from "../lib/api";

interface Carrier {
    id: number;
    carrierCode: string;
    name: string;
    trackingUrlTemplate: string;
    isActive: boolean;
}

interface CarriersResponse {
    carriers: Carrier[];
}

function Carriers() {
    const [carriers, setCarriers] = useState<Carrier[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;

        const fetchCarriers = async () => {
            try {
                const data = await graphqlRequest<CarriersResponse>(`
                    query GetCarriers {
                        carriers {
                            id
                            carrierCode
                            name
                            trackingUrlTemplate
                            isActive
                        }
                    }
                `);

                if (!cancelled) {
                    setCarriers(data.carriers);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load carriers"
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        fetchCarriers();

        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <div className="orders-page">
            <div className="page-heading">
                <div>
                    <h1>Carriers</h1>
                    <p>View available shipping carrier information.</p>
                </div>
            </div>

            {error && <p className="error-message">{error}</p>}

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
                                </tr>
                            </thead>

                            <tbody>
                                {carriers.map((carrier) => (
                                    <tr key={carrier.id}>
                                        <td>{carrier.id}</td>
                                        <td>{carrier.carrierCode}</td>
                                        <td>{carrier.name}</td>
                                        <td>
                                            <span title={carrier.trackingUrlTemplate}>
                                                {carrier.trackingUrlTemplate}
                                            </span>
                                        </td>
                                        <td>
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
