import { BrowserRouter, Routes, Route, Navigate, NavLink } from "react-router-dom";
import OrderList from "./pages/orderList";
import OrderDetails from "./pages/orderDetails";
import CreateOrder from "./pages/createOrder";
import Sellers from "./pages/sellers";
import Carriers from "./pages/carriers";
import "./App.css";

function App() {
    return (
        <BrowserRouter>
            <div className="app-layout">
                <aside className="sidebar">
                    <div className="brand">
                        <div className="brand-icon">S</div>
                        <h2>ShipHub</h2>
                    </div>

                    <div className="sidebar-section">
                        <p className="sidebar-heading">WORKSPACE</p>

                        <NavLink
                            to="/orders"
                            end
                            className={({ isActive }) =>
                                isActive ? "nav-link active" : "nav-link"
                            }
                        >
                            <span className="nav-icon">▤</span>
                            Orders
                        </NavLink>

                        <NavLink
                            to="/orders/new"
                            className={({ isActive }) =>
                                isActive ? "nav-link active" : "nav-link"
                            }
                        >
                            <span className="nav-icon">＋</span>
                            Create Order
                        </NavLink>
                        <NavLink
                            to="/sellers"
                            className={({ isActive }) =>
                                isActive ? "nav-link active" : "nav-link"
                            }
                        >
                            <span className="nav-icon">♙</span>
                            Sellers
                        </NavLink>
                        <NavLink
                            to="/carriers"
                            className={({ isActive }) =>
                                isActive ? "nav-link active" : "nav-link"
                            }
                        >
                            <span className="nav-icon">▣</span>
                            Carriers
                        </NavLink>
                    </div>

                    <div className="sidebar-footer">
                        <div className="user-avatar">BH</div>
                        <div>
                            <p className="user-name">ShipHub Admin</p>
                            <p className="user-role">Administrator</p>
                        </div>
                    </div>
                </aside>

                <main className="main-content">
                    <header className="topbar">
                        <div>
                            <p className="topbar-label">SHIPPING MANAGEMENT</p>
                            <h3>Dashboard</h3>
                        </div>

                        <div className="admin-info">
                            <span className="online-dot"></span>
                            <span>Admin</span>
                        </div>
                    </header>

                    <section className="page-content">
                        <Routes>
                            <Route path="/" element={<Navigate to="/orders" replace />} />
                            <Route path="/orders" element={<OrderList />} />
                            <Route path="/orders/new" element={<CreateOrder />} />
                            <Route path="/orders/:id" element={<OrderDetails />} />
                            <Route path="/sellers" element={<Sellers />} />
                            <Route path="/carriers" element={<Carriers />} />
                        </Routes>
                    </section>
                </main>
            </div>
        </BrowserRouter>
    );
}

export default App;