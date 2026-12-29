
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

function Login() {
    const navigate = useNavigate();
    const { login } = useAuth();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            await login(email.trim(), password);

            // Redirect based on the authenticated account.
            // Read sessionStorage because React state updates are asynchronous.
            const adminSession = sessionStorage.getItem("shiphub_admin");
            const sellerSession = sessionStorage.getItem("shiphub_seller");
            if (adminSession) {
                navigate("/admin/overview", { replace: true });
            } else if (sellerSession) {
                navigate("/overview", { replace: true });
            }
            else {
                throw new Error("Unable to identify the logged-in account.");
            }
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to log in"
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-page">
            <aside className="auth-intro" aria-label="ShipHub shipping workflow">
                <div className="auth-intro-brand">
                    <div className="brand-icon">S</div>
                    <span>ShipHub</span>
                </div>
                <div className="auth-intro-copy">
                    <p className="auth-kicker">SHIPPING, IN ONE WORKSPACE</p>
                    <h2>From the first order to the final delivery.</h2>
                    <p>Create shipment orders, compare available carrier services, generate labels, and follow tracking updates in one place.</p>
                </div>
                <div className="auth-flow" aria-label="Shipping steps">
                    <div><span>01</span><strong>Order</strong></div><i />
                    <div><span>02</span><strong>Label</strong></div><i />
                    <div><span>03</span><strong>Track</strong></div>
                </div>
                <div className="auth-intro-note"><span>✳</span> Seller and administrator access</div>
            </aside>
            <div className="auth-card">
                <p className="auth-kicker">WELCOME BACK</p>
                <h1>Sign in to ShipHub</h1>
                <p className="auth-subtitle">Use your account credentials to open your workspace.</p>

                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="email">Email</label>
                        <input
                            id="email"
                            type="email"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            autoComplete="username"
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="password">Password</label>
                        <input
                            id="password"
                            type="password"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            autoComplete="current-password"
                            required
                        />
                    </div>

                    {error && <p className="error-message auth-error" role="alert">{error}</p>}

                    <button
                        type="submit"
                        className="submit-button auth-submit"
                        disabled={loading}
                    >
                        {loading ? "Signing in..." : "Login"}
                    </button>
                </form>

                <p className="auth-register">
                    Seller account needed? Contact your ShipHub administrator for access.
                </p>
            </div>
        </div>
    );
}

export default Login;
