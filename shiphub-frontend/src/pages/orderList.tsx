import { useEffect, useState } from "react";
import type { Order } from "../types/order";
import { Link } from "react-router-dom";
function OrderList() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    useEffect(() => {
        fetch(`${import.meta.env.VITE_API_URL}/orders`)
            .then((response) => {
                if (!response.ok) {
                    throw new Error("Failed to fetch orders");
                }
                return response.json();
            })
            .then((result) => {
                setOrders(result.data);
                setLoading(false);
            })
            .catch((error) => {
                setError(error.message);
                setLoading(false);
            });
    }, []);
    if (loading) {
        return <p>Loading orders...</p>;
    }
    if (error) {
        return <p>Error: {error}</p>;
    }
    return (
        <div>
            <h1>ShipHub - Order List</h1>

            {orders.length === 0 ? (
                <p>No orders available.</p>
            ) : (
                orders.map((order) => (
                    <div key={order.id}>
                        <h3>
                            <Link to={`/orders/${order.id}`}>
                                {order.id}
                            </Link>
                        </h3>
                        <p>Customer: {order.customer}</p>
                        <p>Product: {order.product}</p>
                        <p>Status: {order.status}</p>
                        <hr />
                    </div>
                ))
            )}
        </div>
    );
}
export default OrderList;