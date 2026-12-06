import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import type { Order } from "../types/order";

function OrderDetails() {
    const { id } = useParams();

    const [order, setOrder] = useState<Order | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [isEditing, setIsEditing] = useState(false);
    const [customer, setCustomer] = useState("");
    const [product, setProduct] = useState("");
    const [status, setStatus] = useState("");
    const [saving, setSaving] = useState(false);
    const saveOrder = async () => {
        setSaving(true);
        try {
            const mutation = `
                mutation UpdateOrder($id: ID!, $input: UpdateOrderInput!) {
                    updateOrder(id: $id, input: $input) {
                        id
                        customer
                        product
                        status
                        trackingNumber
                        carrier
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
                        variables: {
                            id,
                            input: {
                                customer,
                                product,
                                status
                            }
                        }
                    })
                }
            );

            const result = await response.json();

            if (result.errors) {
                throw new Error(result.errors[0].message);
            }

            if (!response.ok) {
                throw new Error("Failed to update order");
            }

            setOrder(result.data.updateOrder);
            setCustomer(result.data.updateOrder.customer);
            setProduct(result.data.updateOrder.product);
            setStatus(result.data.updateOrder.status);
            setIsEditing(false);

        } catch (err) {
            console.error("Error updating order:", err);
        } finally {
            setSaving(false);
        }
    };
        useEffect(() => {
            const fetchOrder = async () => {
                setLoading(true);
                setError("");

                try {
                    const query = `
                        query GetOrder($id: ID!) {
                            order(id: $id) {
                                id
                                customer
                                product
                                status
                                trackingNumber
                                carrier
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
                                query,
                                variables: { id }
                            })
                        }
                    );

                    const result = await response.json();

                    if (result.errors) {
                        throw new Error(result.errors[0].message);
                    }

                    if (!response.ok) {
                        throw new Error("Failed to fetch order");
                    }

                    if (!result.data.order) {
                        throw new Error("Order not found");
                    }

                    setOrder(result.data.order);
                    setCustomer(result.data.order.customer);
                    setProduct(result.data.order.product);
                    setStatus(result.data.order.status);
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

                    {!isEditing && (
                        <>
                            <span
                                className={`status-badge ${order.status.toLowerCase()}`}
                            >
                                {order.status}
                            </span>

                            <button
                                type="button"
                                onClick={() => setIsEditing(true)}
                            >
                                Edit Order
                            </button>
                        </>
                    )}
                </div>

                <div className="details-divider"></div>

                {isEditing ? (
                    <div className="details-grid">
                        <div className="detail-item">
                            <p>Customer Name</p>
                            <input
                                value={customer}
                                onChange={(e) => setCustomer(e.target.value)}
                            />
                        </div>

                        <div className="detail-item">
                            <p>Product Name</p>
                            <input
                                value={product}
                                onChange={(e) => setProduct(e.target.value)}
                            />
                        </div>

                        <div className="detail-item">
                            <p>Order Status</p>
                            <select
                                value={status}
                                onChange={(e) => setStatus(e.target.value)}
                            >
                                <option value="PENDING">PENDING</option>
                                <option value="PROCESSING">PROCESSING</option>
                                <option value="SHIPPED">SHIPPED</option>
                                <option value="DELIVERED">DELIVERED</option>
                                <option value="CANCELLED">CANCELLED</option>
                            </select>
                        </div>

                        <button
                            type="button"
                            onClick={saveOrder}
                            disabled={saving}
                        >
                            {saving ? "Saving..." : "Save Changes"}
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setCustomer(order.customer);
                                setProduct(order.product);
                                setStatus(order.status);
                                setIsEditing(false);
                            }}
                        >
                            Cancel
                        </button>
                    </div>
                ) : (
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
                )}

            </div>
        </div>
    );
}

export default OrderDetails;