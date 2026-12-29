
import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
    NavLink
} from "react-router-dom";

import { AuthProvider, useAuth } from "./auth/AuthContext";

import Login from "./pages/login";
import OrderList from "./pages/orderList";
import OrderDetails from "./pages/orderDetails";
import CreateOrder from "./pages/createOrder";
import Sellers from "./pages/sellers";
import Carriers from "./pages/carriers";
import AdminOrders from "./pages/adminOrders";
import Overview from "./pages/overview";
import "./App.css";

function ProtectedLayout() {
    const { token, seller, logout } = useAuth();

    if (!token || !seller) {
        return <Navigate to="/login" replace />;
    }

    return (
        <div className="app-layout">
            <aside className="sidebar">
                <div className="brand">
                    <div className="brand-icon">S</div>
                    <h2>ShipHub</h2>
                </div>

                <div className="sidebar-section">
                    <p className="sidebar-heading">WORKSPACE</p>

                    <NavLink
                        to="/overview"
                        end
                        className={({ isActive }) =>
                            isActive ? "nav-link active" : "nav-link"
                        }
                    >
                        <span className="nav-icon">▤</span>
                        Overview
                    </NavLink>

                    <NavLink
                        to="/orders"
                        end
                        className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}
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
                </div>

                <div className="sidebar-footer">
                    <div className="user-avatar">
                        {seller.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                        <p className="user-name">{seller.name}</p>
                        <p className="user-role">Seller</p>
                    </div>
                </div>
            </aside>

            <main className="main-content">
                <header className="topbar">
                    <div>
                        <p className="topbar-label">SHIPPING MANAGEMENT</p>
                        <h3>Seller Workspace</h3>
                    </div>

                    <div className="admin-info">
                        <span>{seller.contact_email}</span>
                        <button type="button" onClick={logout}>
                            Logout
                        </button>
                    </div>
                </header>

                <section className="page-content">
                    <Routes>
                        <Route
                            path="/"
                            element={<Navigate to="/overview" replace />}
                        />
                        <Route path="/overview" element={<Overview />} />
                        <Route path="/orders" element={<OrderList />} />
                        <Route path="/orders/new" element={<CreateOrder />} />
                        <Route path="/orders/:id" element={<OrderDetails />} />
                        <Route
                            path="*"
                            element={<Navigate to="/overview" replace />}
                        />
                    </Routes>
                </section>
            </main>
        </div>
    );
}

function AdminProtectedLayout() {
    const { adminToken, admin, adminLogout } = useAuth();

    if (!adminToken || !admin) {
        return <Navigate to="/login" replace />;
    }

    return (
        <div className="app-layout">
            <aside className="sidebar">
                <div className="brand">
                    <div className="brand-icon">S</div>
                    <h2>ShipHub</h2>
                </div>

                <div className="sidebar-section">
                    <p className="sidebar-heading">ADMIN WORKSPACE</p>

                    <NavLink
                        to="/admin/overview"
                        className={({ isActive }) =>
                            isActive ? "nav-link active" : "nav-link"
                        }
                    >
                        <span className="nav-icon">⌂</span>
                        Overview
                    </NavLink>
                    <NavLink
                        to="/admin/orders"
                        className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}
                    >
                        <span className="nav-icon">▤</span>
                        Orders
                    </NavLink>
                    <NavLink
                        to="/admin/sellers"
                        className={({ isActive }) =>
                            isActive ? "nav-link active" : "nav-link"
                        }
                    >
                        <span className="nav-icon">♙</span>
                        Sellers
                    </NavLink>

                    <NavLink
                        to="/admin/carriers"
                        className={({ isActive }) =>
                            isActive ? "nav-link active" : "nav-link"
                        }
                    >
                        <span className="nav-icon">▣</span>
                        Carriers
                    </NavLink>
                </div>

                <div className="sidebar-footer">
                    <div className="user-avatar">AD</div>
                    <div>
                        <p className="user-name">Administrator</p>
                        <p className="user-role">Admin</p>
                    </div>
                </div>
            </aside>

            <main className="main-content">
                <header className="topbar">
                    <div>
                        <p className="topbar-label">SHIPPING MANAGEMENT</p>
                        <h3>Admin Workspace</h3>
                    </div>

                    <div className="admin-info">
                        <span>{admin.email}</span>
                        <button type="button" onClick={adminLogout}>
                            Logout
                        </button>
                    </div>
                </header>

                <section className="page-content">
                    <Routes>
                        <Route
                            path="/"
                            element={<Navigate to="/admin/overview" replace />}
                        />
                        <Route path="/overview" element={<Overview adminMode />} />
                        <Route
                            path="/orders"
                            element={<AdminOrders />}
                        />
                        <Route
                            path="/sellers"
                            element={<Sellers />}
                        />
                        <Route
                            path="/carriers"
                            element={<Carriers />}
                        />
                        <Route
                            path="*"
                            element={<Navigate to="/admin/overview" replace />}
                        />
                    </Routes>
                </section>
            </main>
        </div>
    );
}

function AppRoutes() {
    const { token, seller, adminToken, admin } = useAuth();

    return (
        <Routes>
            <Route
                path="/login"
                element={
                    adminToken && admin
                        ? <Navigate to="/admin/overview" replace />
                        : token && seller
                            ? <Navigate to="/overview" replace />
                            : <Login />
                }
            />

            <Route
                path="/admin/*"
                element={<AdminProtectedLayout />}
            />

            <Route
                path="/*"
                element={<ProtectedLayout />}
            />
        </Routes>
    );
}

function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <AppRoutes />
            </AuthProvider>
        </BrowserRouter>
    );
}

export default App;
