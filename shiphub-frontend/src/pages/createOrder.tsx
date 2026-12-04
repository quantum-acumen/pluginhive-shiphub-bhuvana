import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

function CreateOrder() {
    const navigate = useNavigate();

    const [customer, setCustomer] = useState("");
    const [product, setProduct] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [idempotencyKey, setIdempotencyKey] = useState(
        () => crypto.randomUUID()
    );
    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();

        setError("");
        setSuccess("");
        setLoading(true);

        try {
            const response = await fetch(
                `${import.meta.env.VITE_API_URL}/orders`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Idempotency-Key": idempotencyKey
                    },
                    body: JSON.stringify({
                        customer: customer.trim(),
                        product: product.trim()
                    })
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || "Failed to create order");
            }

            setSuccess("Order created successfully!");

            setCustomer("");
            setProduct("");

            setTimeout(() => {
                navigate("/orders");
            }, 1000);

        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Something went wrong"
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="create-order-page">
            <div className="page-heading">
                <div>
                    <h1>Create Order</h1>
                    <p>Add a new shipping order to ShipHub.</p>
                </div>
            </div>

            <div className="form-card">
                <h2>Order Information</h2>

                <p className="form-description">
                    Enter the customer and product details below.
                </p>

                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="customer">Customer Name</label>

                        <input
                            id="customer"
                            type="text"
                            placeholder="Enter customer name"
                            value={customer}
                            onChange={(e) => setCustomer(e.target.value)}
                            minLength={1}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="product">Product Name</label>

                        <input
                            id="product"
                            type="text"
                            placeholder="Enter product name"
                            value={product}
                            onChange={(e) => setProduct(e.target.value)}
                            minLength={1}
                            required
                        />
                    </div>

                    {error && (
                        <p className="error-message">{error}</p>
                    )}

                    {success && (
                        <p className="success-message">{success}</p>
                    )}

                    <div className="form-actions">
                        <Link to="/orders" className="cancel-button">
                            Cancel
                        </Link>

                        <button
                            type="submit"
                            className="submit-button"
                            disabled={loading}
                        >
                            {loading ? "Creating..." : "Create Order"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default CreateOrder;