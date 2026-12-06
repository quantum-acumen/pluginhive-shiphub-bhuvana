import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Order } from "../types/order";

interface Pagination {
    currentPage: number;
    pageSize: number;
    totalRecords: number;
    totalPages: number;
}

function OrderList() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(10);
    const [status, setStatus] = useState("");

    const [pagination, setPagination] = useState<Pagination>({
        currentPage: 1,
        pageSize: 10,
        totalRecords: 0,
        totalPages: 0
    });

    useEffect(() => {
        const fetchOrders = async () => {
            setLoading(true);
            setError("");

            try {
                const query = `
                    query GetOrders($status: OrderStatus, $page: Int, $limit: Int) {
                        orders(status: $status, page: $page, limit: $limit) {
                            data {
                                id
                                customer
                                product
                                status
                            }
                            currentPage
                            pageSize
                            totalRecords
                            totalPages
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
                            variables: {
                                status: status || null,
                                page,
                                limit
                            }
                        })
                    }
                );

                const result = await response.json();

                if (result.errors) {
                    throw new Error(result.errors[0].message);
                }

                if (!response.ok) {
                    throw new Error("Failed to fetch orders");
                }

                setOrders(result.data.orders.data);

                setPagination({
                    currentPage: result.data.orders.currentPage,
                    pageSize: result.data.orders.pageSize,
                    totalRecords: result.data.orders.totalRecords,
                    totalPages: result.data.orders.totalPages
                });

                } catch (err) {
                    setError(
                        err instanceof Error ? err.message : "Something went wrong"
                    );
                } finally {
                    setLoading(false);
                }
            };

        fetchOrders();
    }, [page, limit, status]);

    const handleStatusChange = (value: string) => {
        setStatus(value);
        setPage(1);
    };

    const handleLimitChange = (value: number) => {
        setLimit(value);
        setPage(1);
    };

    return (
        <div className="orders-page">

            <div className="page-heading">
                <div>
                    <h1>Orders</h1>
                    <p>Manage and track all your shipping orders.</p>
                </div>
            </div>

            <div className="stats-card">
                <div>
                    <p>Total Orders</p>
                    <h2>{pagination.totalRecords}</h2>
                </div>
                <div className="stats-icon">▤</div>
            </div>

            <div className="orders-card">

                <div className="orders-toolbar">
                    <div>
                        <h2>All Orders</h2>
                        <p>View and manage your orders</p>
                    </div>

                    <div className="filters">
                        <select
                            value={status}
                            onChange={(e) => handleStatusChange(e.target.value)}
                        >
                            <option value="">All Statuses</option>
                            <option value="PENDING">Pending</option>
                            <option value="PROCESSING">Processing</option>
                            <option value="SHIPPED">Shipped</option>
                            <option value="DELIVERED">Delivered</option>
                            <option value="CANCELLED">Cancelled</option>
                        </select>

                        <select
                            value={limit}
                            onChange={(e) =>
                                handleLimitChange(Number(e.target.value))
                            }
                        >
                            <option value={5}>5 per page</option>
                            <option value={10}>10 per page</option>
                            <option value={20}>20 per page</option>
                            <option value={50}>50 per page</option>
                        </select>
                    </div>
                </div>

                {loading ? (
                    <p className="message">Loading orders...</p>
                ) : error ? (
                    <p className="error-message">{error}</p>
                ) : orders.length === 0 ? (
                    <p className="message">No orders found.</p>
                ) : (
                    <div className="table-wrapper">
                        <table className="orders-table">
                            <thead>
                                <tr>
                                    <th>ORDER ID</th>
                                    <th>CUSTOMER</th>
                                    <th>PRODUCT</th>
                                    <th>STATUS</th>
                                    <th>ACTION</th>
                                </tr>
                            </thead>

                            <tbody>
                                {orders.map((order) => (
                                    <tr key={order.id}>
                                        <td className="order-id">{order.id}</td>
                                        <td>{order.customer}</td>
                                        <td>{order.product}</td>
                                        <td>
                                            <span
                                                className={`status-badge ${order.status.toLowerCase()}`}
                                            >
                                                {order.status}
                                            </span>
                                        </td>
                                        <td>
                                            <Link
                                                className="view-button"
                                                to={`/orders/${order.id}`}
                                            >
                                                View Details
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <div className="pagination">

                    <p>
                        Showing {pagination.totalRecords === 0 ? 0 : (page - 1) * limit + 1}
                        {" - "}
                        {Math.min(page * limit, pagination.totalRecords)}
                        {" of "}
                        {pagination.totalRecords} orders
                    </p>

                    <div className="pagination-buttons">
                        <button
                            disabled={page <= 1 || loading}
                            onClick={() => setPage(page - 1)}
                        >
                            Previous
                        </button>

                        <span>
                            Page {page} of {pagination.totalPages}
                        </span>

                        <button
                            disabled={page >= pagination.totalPages || loading}
                            onClick={() => setPage(page + 1)}
                        >
                            Next
                        </button>
                    </div>

                </div>

            </div>
        </div>
    );
}

export default OrderList;