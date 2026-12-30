
import { useEffect, useState } from "react";
import { graphqlRequest } from "../lib/api";
import { useAuth } from "../auth/AuthContext";

interface AdminOrder {
    id: string;
    customer: string;
    product: string;
    status: string;
    sellerId: string | null;
    createdAt: string | null;
}

interface Pagination {
    currentPage: number;
    pageSize: number;
    totalRecords: number;
    totalPages: number;
}

function AdminOrders() {
    const { adminToken } = useAuth();

    const [orders, setOrders] = useState<AdminOrder[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(10);
    const [status, setStatus] = useState("");
    const [searchText, setSearchText] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const [pagination, setPagination] = useState<Pagination>({
        currentPage: 1,
        pageSize: 10,
        totalRecords: 0,
        totalPages: 0
    });

    useEffect(() => {
        const timeoutId = window.setTimeout(() => {
            setSearchQuery(searchText.trim());
            setPage(1);
        }, 300);

        return () => window.clearTimeout(timeoutId);
    }, [searchText]);

    useEffect(() => {
        let cancelled = false;

        const fetchOrders = async () => {
            setLoading(true);
            setError("");

            try {
                if (searchQuery) {
                    const result = await graphqlRequest<{
                        searchOrders: AdminOrder[];
                    }>(
                        `query SearchOrders($q: String!, $status: OrderStatus) { searchOrders(q: $q, status: $status) { id customer product status sellerId createdAt } }`,
                        { q: searchQuery, status: status || null },
                        adminToken ?? ""
                    );
                    const matchingOrders = result.searchOrders;

                    if (!cancelled) {
                        setOrders(matchingOrders);
                        setPagination({
                            currentPage: 1,
                            pageSize: matchingOrders.length,
                            totalRecords: matchingOrders.length,
                            totalPages: matchingOrders.length ? 1 : 0
                        });
                    }
                    return;
                }

                const data = await graphqlRequest<{
                    orders: {
                        data: AdminOrder[];
                        currentPage: number;
                        pageSize: number;
                        totalRecords: number;
                        totalPages: number;
                    };
                }>(
                    `
                    query GetAllOrders(
                        $status: OrderStatus,
                        $page: Int,
                        $limit: Int
                    ) {
                        orders(status: $status, page: $page, limit: $limit) {
                            data {
                                id
                                customer
                                product
                                status
                                sellerId
                                createdAt
                            }
                            currentPage
                            pageSize
                            totalRecords
                            totalPages
                        }
                    }
                    `,
                    {
                        status: status || null,
                        page,
                        limit
                    },
                    adminToken ?? ""
                );

                if (!cancelled) {
                    setOrders(data.orders.data);
                    setPagination({
                        currentPage: data.orders.currentPage,
                        pageSize: data.orders.pageSize,
                        totalRecords: data.orders.totalRecords,
                        totalPages: data.orders.totalPages
                    });
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load orders"
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        void fetchOrders();

        return () => {
            cancelled = true;
        };
    }, [adminToken, page, limit, searchQuery, status]);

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
                    <p>View orders across all registered sellers.</p>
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
                        <h2>All Seller Orders</h2>
                        <p>Orders from every seller account</p>
                    </div>

                    <div className="filters">
                        <label className="order-search">
                            <span className="sr-only">Search all orders by customer or product</span>
                            <input
                                type="search"
                                value={searchText}
                                onChange={(e) => setSearchText(e.target.value)}
                                placeholder="Search customer or product"
                            />
                        </label>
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

                        {!searchQuery && <select
                            value={limit}
                            onChange={(e) =>
                                handleLimitChange(Number(e.target.value))
                            }
                        >
                            <option value={5}>5 per page</option>
                            <option value={10}>10 per page</option>
                            <option value={20}>20 per page</option>
                            <option value={50}>50 per page</option>
                        </select>}
                    </div>
                </div>

                {loading ? (
                    <p className="message">Loading orders...</p>
                ) : error ? (
                    <p className="error-message">{error}</p>
                ) : orders.length === 0 ? (
                    <p className="message">
                        {searchQuery
                            ? `No indexed orders found for “${searchQuery}”.`
                            : "No orders found."}
                    </p>
                ) : (
                    <div className="table-wrapper">
                        <table className="orders-table">
                            <thead>
                                <tr>
                                    <th>ORDER ID</th>
                                    <th>CUSTOMER</th>
                                    <th>PRODUCT</th>
                                    <th>SELLER ID</th>
                                    <th>STATUS</th>
                                    <th>CREATED</th>
                                </tr>
                            </thead>

                            <tbody>
                                {orders.map((order) => (
                                    <tr key={order.id}>
                                        <td className="order-id">{order.id}</td>
                                        <td>{order.customer}</td>
                                        <td>{order.product}</td>
                                        <td>{order.sellerId ?? "—"}</td>
                                        <td>
                                            <span
                                                className={`status-badge ${String(order.status).toLowerCase()}`}
                                            >
                                                {order.status}
                                            </span>
                                        </td>
                                        <td>
                                            {order.createdAt
                                                ? new Date(order.createdAt).toLocaleDateString()
                                                : "—"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {!searchQuery && <div className="pagination">
                    <p>
                        Showing{" "}
                        {pagination.totalRecords === 0
                            ? 0
                            : (page - 1) * limit + 1}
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
                </div>}
            </div>
        </div>
    );
}

export default AdminOrders;
