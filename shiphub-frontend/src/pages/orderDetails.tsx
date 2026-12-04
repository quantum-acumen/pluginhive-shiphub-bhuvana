import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import type { Order } from "../types/order";

function OrderDetails() {
    const { id } = useParams();

    const [order, setOrder] = useState<Order | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const fetchOrder = async () => {
            setLoading(true);
            setError("");

            try {
                const response = await fetch(
                    `${import.meta.env.VITE_API_URL}/orders/${id}`
                );

                const result = await response.json();

                if (!response.ok) {
                    throw new Error(result.message || "Order not found");
                }

                setOrder(result.data);
            } catch (err) {
                setError(
                    err instanceof Error ? err.message : "Something went wrong"
                );
            } finally {
                setLoading(false);
            }
        };

        fetchOrder();
    }, [id]);

    if (loading) {
        return <p className="message">Loading order details...</p>;
    }

    if (error) {
        return (
            <div className="details-card">
                <p className="error-message">{error}</p>
                <Link to="/orders" className="back-button">
                    Back to Orders
                </Link>
            </div>
        );
    }

    if (!order) {
        return <p className="message">Order not found.</p>;
    }

    return (
        <div className="order-details-page">

            <div className="page-heading">
                <div>
                    <h1>Order Details</h1>
                    <p>View information about this shipping order.</p>
                </div>

                <Link to="/orders" className="back-button">
                    ← Back to Orders
                </Link>
            </div>

            <div className="details-card">

                <div className="details-header">
                    <div>
                        <p className="details-label">ORDER ID</p>
                        <h2>{order.id}</h2>
                    </div>

                    <span
                        className={`status-badge ${order.status.toLowerCase()}`}
                    >
                        {order.status}
                    </span>
                </div>

                <div className="details-divider"></div>

                <div className="details-grid">
                    <div className="detail-item">
                        <p>Customer Name</p>
                        <h3>{order.customer}</h3>
                    </div>

                    <div className="detail-item">
                        <p>Product Name</p>
                        <h3>{order.product}</h3>
                    </div>

                    <div className="detail-item">
                        <p>Order Status</p>
                        <h3>{order.status}</h3>
                    </div>
                </div>

            </div>
        </div>
    );
}

export default OrderDetails;