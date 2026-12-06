
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Seller } from "../types/order";

const API_URL = import.meta.env.VITE_API_URL;

function CreateOrder() {
    const navigate = useNavigate();

    const [sellers, setSellers] = useState<Seller[]>([]);
    const [sellerId, setSellerId] = useState("");

    const [customer, setCustomer] = useState("");
    const [product, setProduct] = useState("");

    const [street, setStreet] = useState("");
    const [city, setCity] = useState("");
    const [state, setState] = useState("");
    const [postalCode, setPostalCode] = useState("");
    const [country, setCountry] = useState("India");

    const [weightKg, setWeightKg] = useState("1");
    const [lengthCm, setLengthCm] = useState("10");
    const [widthCm, setWidthCm] = useState("10");
    const [heightCm, setHeightCm] = useState("10");

    const [loadingSellers, setLoadingSellers] = useState(true);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const fetchSellers = async () => {
            try {
                const response = await fetch(`${API_URL}/graphql`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        query: `
                            query {
                                sellers {
                                    id
                                    name
                                    city
                                    pickupPincode
                                    isActive
                                }
                            }
                        `
                    })
                });

                const result = await response.json();

                if (result.errors) {
                    throw new Error(result.errors[0].message);
                }

                const activeSellers = result.data.sellers.filter(
                    (seller: Seller) => seller.isActive
                );

                setSellers(activeSellers);

                if (activeSellers.length > 0) {
                    setSellerId(activeSellers[0].id);
                }
            } catch (err) {
                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to load sellers"
                );
            } finally {
                setLoadingSellers(false);
            }
        };

        fetchSellers();
    }, []);

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            if (!sellerId) {
                throw new Error("Please select a seller");
            }

            const mutation = `
                mutation CreateOrder(
                    $customer: String!
                    $product: String!
                    $sellerId: ID!
                    $idempotencyKey: String!
                    $shippingAddress: ShippingAddressInput!
                    $packageDetails: PackageDetailsInput!
                ) {
                    createOrder(
                        customer: $customer
                        product: $product
                        sellerId: $sellerId
                        idempotencyKey: $idempotencyKey
                        shippingAddress: $shippingAddress
                        packageDetails: $packageDetails
                    ) {
                        id
                        customer
                        product
                        status
                    }
                }
            `;

            const response = await fetch(`${API_URL}/graphql`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    query: mutation,
                    variables: {
                        customer: customer.trim(),
                        product: product.trim(),
                        sellerId,
                        idempotencyKey: crypto.randomUUID(),
                        shippingAddress: {
                            street: street.trim(),
                            city: city.trim(),
                            state: state.trim(),
                            postalCode: postalCode.trim(),
                            country: country.trim()
                        },
                        packageDetails: {
                            weightKg: Number(weightKg),
                            lengthCm: Number(lengthCm),
                            widthCm: Number(widthCm),
                            heightCm: Number(heightCm)
                        }
                    }
                })
            });

            const result = await response.json();

            if (result.errors) {
                throw new Error(result.errors[0].message);
            }

            if (!response.ok || !result.data?.createOrder) {
                throw new Error("Failed to create order");
            }

            navigate(`/orders/${result.data.createOrder.id}`);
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
                    <h1>Create Shipment Order</h1>
                    <p>Enter order, delivery and package information.</p>
                </div>
            </div>

            <div className="form-card">
                <form onSubmit={handleSubmit}>
                    <h2>Order Information</h2>

                    <div className="form-group">
                        <label htmlFor="customer">Customer Name</label>
                        <input
                            id="customer"
                            value={customer}
                            onChange={(e) => setCustomer(e.target.value)}
                            minLength={2}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="product">Product Name</label>
                        <input
                            id="product"
                            value={product}
                            onChange={(e) => setProduct(e.target.value)}
                            minLength={2}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="seller">Seller</label>
                        <select
                            id="seller"
                            value={sellerId}
                            onChange={(e) => setSellerId(e.target.value)}
                            required
                            disabled={loadingSellers || sellers.length === 0}
                        >
                            {sellers.map((seller) => (
                                <option key={seller.id} value={seller.id}>
                                    {seller.name} — {seller.city}
                                </option>
                            ))}
                        </select>
                        {loadingSellers && <p>Loading sellers...</p>}
                        {!loadingSellers && sellers.length === 0 && (
                            <p className="error-message">
                                No active sellers found. Create a seller first.
                            </p>
                        )}
                    </div>

                    <div className="details-divider"></div>

                    <h2>Delivery Address</h2>

                    <div className="form-group">
                        <label htmlFor="street">Street Address</label>
                        <input
                            id="street"
                            value={street}
                            onChange={(e) => setStreet(e.target.value)}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="city">City</label>
                        <input
                            id="city"
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="state">State</label>
                        <input
                            id="state"
                            value={state}
                            onChange={(e) => setState(e.target.value)}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="postalCode">6-digit Pincode</label>
                        <input
                            id="postalCode"
                            value={postalCode}
                            onChange={(e) => setPostalCode(e.target.value)}
                            pattern="[0-9]{6}"
                            maxLength={6}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="country">Country</label>
                        <input
                            id="country"
                            value={country}
                            onChange={(e) => setCountry(e.target.value)}
                            required
                        />
                    </div>

                    <div className="details-divider"></div>

                    <h2>Package Details</h2>

                    <div className="form-group">
                        <label htmlFor="weight">Weight (kg)</label>
                        <input
                            id="weight"
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={weightKg}
                            onChange={(e) => setWeightKg(e.target.value)}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="length">Length (cm)</label>
                        <input
                            id="length"
                            type="number"
                            min="0.1"
                            step="0.1"
                            value={lengthCm}
                            onChange={(e) => setLengthCm(e.target.value)}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="width">Width (cm)</label>
                        <input
                            id="width"
                            type="number"
                            min="0.1"
                            step="0.1"
                            value={widthCm}
                            onChange={(e) => setWidthCm(e.target.value)}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="height">Height (cm)</label>
                        <input
                            id="height"
                            type="number"
                            min="0.1"
                            step="0.1"
                            value={heightCm}
                            onChange={(e) => setHeightCm(e.target.value)}
                            required
                        />
                    </div>

                    {error && <p className="error-message">{error}</p>}

                    <div className="form-actions">
                        <Link to="/orders" className="cancel-button">
                            Cancel
                        </Link>

                        <button
                            type="submit"
                            className="submit-button"
                            disabled={loading || loadingSellers || sellers.length === 0}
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
