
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
                navigate("/admin/sellers", { replace: true });
            } else if (sellerSession) {
                navigate("/orders", { replace: true });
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
            <div className="auth-card">
                <div className="brand">
                    <div className="brand-icon">S</div>
                    <h2>ShipHub</h2>
                </div>

                <h1>ShipHub Login</h1>
                <p>Sign in to access your ShipHub account.</p>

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

                    {error && <p className="error-message">{error}</p>}

                    <button
                        type="submit"
                        className="submit-button"
                        disabled={loading}
                    >
                        {loading ? "Signing in..." : "Login"}
                    </button>
                </form>

                <p className="auth-register">
                    Need an account? Ask your administrator to register your seller account.
                </p>
            </div>
        </div>
    );
}

export default Login;
