import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import type { Order } from "../types/order";
function OrderDetails() {
    const { id } = useParams();
    const [order, setOrder] = useState<Order | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    useEffect(() => {
        fetch(`${import.meta.env.VITE_API_URL}/orders/${id}`)
            .then((response) => {
                if (!response.ok) {
                    throw new Error("Order not found");
                }
                return response.json();
            })
            .then((result) => {
                setOrder(result.data);
                setLoading(false);
            })
            .catch((error) => {
                setError(error.message);
                setLoading(false);
            });
    }, [id]);
    if (loading) {
        return <p>Loading order details...</p>;
    }
    if (error) {
        return (
            <div>
                <p>Error: {error}</p>
                <Link to="/orders">Back to Orders</Link>
            </div>
        );
    }
    if (!order) {
        return <p>Order not found.</p>;
    }
    return (
        <div>
            <h1>Order Details</h1>
            <h3>Order ID: {order.id}</h3>
            <p>Customer: {order.customer}</p>
            <p>Product: {order.product}</p>
            <p>Status: {order.status}</p>

            <Link to="/orders">Back to Orders</Link>
        </div>
    );
}
export default OrderDetails;