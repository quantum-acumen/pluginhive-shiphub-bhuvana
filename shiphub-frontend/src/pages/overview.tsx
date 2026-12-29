import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { graphqlRequest } from "../lib/api";

type OrderRow = {
    id: string;
    customer: string;
    product: string;
    status: string;
    carrier?: string | null;
    trackingNumber?: string | null;
    shipment?: { status: string; trackingNumber?: string | null; carrierName?: string | null } | null;
};

type OrderPage = { data: OrderRow[]; totalRecords: number };
type OrderStatusProjection = {
    orderId: string;
    orderStatus: string;
    shipmentStatus: string;
    carrier?: string | null;
    trackingNumber?: string | null;
    lastEventAt?: string | null;
    projectedAt?: string | null;
    updatedAt?: string | null;
};
type OverviewData = {
    recent: OrderPage;
    all: OrderPage;
    pending: OrderPage;
    processing: OrderPage;
    shipped: OrderPage;
    delivered: OrderPage;
    orderStatusViews: OrderStatusProjection[];
    sellers?: { id: string; name: string; isActive: boolean | null }[];
    carriers?: { id: string; isActive: boolean }[];
};

const steps = [
    { icon: "01", title: "Create an order", body: "Add the customer, delivery address, and parcel dimensions. Those details are used to request carrier rates.", link: "/orders/new", action: "Create order" },
    { icon: "02", title: "Compare services", body: "Open the order, request available carrier rates, and choose the service that fits the shipment.", link: "/orders", action: "View orders" },
    { icon: "03", title: "Create the label", body: "Generate a carrier label for the selected service, then download it from the shipment details.", link: "/orders", action: "Open shipments" },
    { icon: "04", title: "Track and manifest", body: "Follow shipment updates and group eligible labels into a carrier manifest for handoff.", link: "/orders", action: "Track shipments" }
];
const adminSteps = [
    { icon: "01", title: "Review order flow", body: "Review the latest orders across seller accounts and filter the list by fulfillment status.", link: "/admin/orders", action: "Review orders" },
    { icon: "02", title: "Check seller readiness", body: "Confirm seller records are active and their pickup city and pincode are complete.", link: "/admin/sellers", action: "Open sellers" },
    { icon: "03", title: "Maintain carriers", body: "Review carrier entries, tracking URL templates, and which integrations are active.", link: "/admin/carriers", action: "Open carriers" },
    { icon: "04", title: "Follow progress", body: "Use order status and seller reports to spot work that needs attention.", link: "/admin/orders", action: "View progress" }
];

const formatProjectionTime = (...timestamps: (string | null | undefined)[]) => {
    for (const timestamp of timestamps) {
        if (!timestamp) continue;

        const date = new Date(timestamp);
        if (!Number.isNaN(date.getTime())) {
            return `Updated ${date.toLocaleString()}`;
        }
    }

    return null;
};

function Overview({ adminMode = false }: { adminMode?: boolean }) {
    const { seller, adminToken } = useAuth();
    const [data, setData] = useState<OverviewData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [activeStep, setActiveStep] = useState(0);
    const token = adminMode ? adminToken ?? "" : undefined;

    useEffect(() => {
        let mounted = true;
        const load = async () => {
            setLoading(true);
            setError("");
            try {
                const query = `
                    query WorkspaceOverview {
                        recent: orders(page: 1, limit: 6) {
                            data { id customer product status carrier trackingNumber ${adminMode ? "" : "shipment { status trackingNumber carrierName }"} }
                            totalRecords
                        }
                        all: orders(page: 1, limit: 1) { totalRecords data { id } }
                        pending: orders(status: PENDING, page: 1, limit: 1) { totalRecords data { id } }
                        processing: orders(status: PROCESSING, page: 1, limit: 1) { totalRecords data { id } }
                        shipped: orders(status: SHIPPED, page: 1, limit: 1) { totalRecords data { id } }
                        delivered: orders(status: DELIVERED, page: 1, limit: 1) { totalRecords data { id } }
                        orderStatusViews(limit: 6) {
                            orderId orderStatus shipmentStatus carrier trackingNumber lastEventAt projectedAt updatedAt
                        }
                        ${adminMode ? "sellers { id name isActive } carriers { id isActive }" : ""}
                    }
                `;
                const result = await graphqlRequest<OverviewData>(query, {}, token);
                if (mounted) setData(result);
            } catch (err) {
                if (mounted) setError(err instanceof Error ? err.message : "Could not load workspace overview.");
            } finally {
                if (mounted) setLoading(false);
            }
        };
        void load();
        return () => { mounted = false; };
    }, [adminMode, token]);

    const counts = data ? [
        { label: "All orders", value: data.all.totalRecords, icon: "▤", tone: "blue" },
        { label: "Needs attention", value: data.pending.totalRecords + data.processing.totalRecords, icon: "◷", tone: "amber" },
        { label: "On the way", value: data.shipped.totalRecords, icon: "➜", tone: "violet" },
        { label: adminMode ? "Active sellers" : "Delivered", value: adminMode ? (data.sellers ?? []).filter(item => item.isActive).length : data.delivered.totalRecords, icon: adminMode ? "♙" : "✓", tone: "green" }
    ] : [];

    return (
        <div className="overview-page">
            <section className="overview-hero">
                <div className="overview-hero-copy">
                    <p className="eyebrow">{adminMode ? "SHIPHUB CONTROL ROOM" : "YOUR SHIPPING WORKSPACE"}</p>
                    <h1>{adminMode ? "A clear view of every shipment." : `Good to see you${seller?.name ? `, ${seller.name.split(" ")[0]}` : ""}.`}</h1>
                    <p>{adminMode ? "Keep seller accounts, carrier connections, and order progress in one place." : "Create an order, choose a carrier service, print the label, and follow the delivery from here."}</p>
                    <div className="overview-hero-actions">
                        {adminMode ? <Link className="primary-action" to="/admin/orders">Review all orders <span>→</span></Link> : <Link className="primary-action" to="/orders/new">Create a shipment <span>→</span></Link>}
                        <Link className="secondary-action" to={adminMode ? "/admin/sellers" : "/orders"}>{adminMode ? "Manage sellers" : "Browse orders"}</Link>
                    </div>
                </div>
                <div className="hero-illustration" aria-hidden="true">
                    <div className="route-line"><i /><i /><i /></div>
                    <div className="parcel-card"><span className="parcel-mark">S</span><strong>Shipment</strong><small>Order to doorstep</small><b>✓</b></div>
                    <div className="hero-tag">TRACKED <span>●</span></div>
                </div>
            </section>

            {error && <div className="overview-alert" role="alert">{error}</div>}
            <section className="overview-stats" aria-label="Workspace summary">
                {counts.map(item => <article className="overview-stat" key={item.label}>
                    <span className={`stat-symbol ${item.tone}`}>{item.icon}</span>
                    <div><p>{item.label}</p><strong>{loading ? "—" : item.value}</strong></div>
                    <span className="stat-caption">{loading ? "Loading" : "Current"}</span>
                </article>)}
            </section>

            <section className="workflow-section">
                <div className="section-heading">
                    <div><p className="eyebrow">HOW SHIPHUB WORKS</p><h2>From order to delivery</h2><p>Choose a step to see what happens next.</p></div>
                    <span className="workflow-caption">A simple shipping flow</span>
                </div>
                <div className="workflow-grid">
                    {(adminMode ? adminSteps : steps).map((step, index) => <article className={`workflow-step ${activeStep === index ? "selected" : ""}`} key={step.title}>
                        <button type="button" className="workflow-select" onClick={() => setActiveStep(index)} aria-pressed={activeStep === index}>
                            <span className="step-number">{step.icon}</span><span className="step-arrow">{index < 3 ? "→" : "✓"}</span><strong>{step.title}</strong><span>{activeStep === index ? step.body : "Select to learn more"}</span>
                        </button>
                        {activeStep === index && <Link to={step.link}>{step.action} <b>↗</b></Link>}
                    </article>)}
                </div>
            </section>

            <section className="projection-panel" aria-labelledby="projection-title">
                <div className="panel-heading">
                    <div>
                        <p className="eyebrow">TRACKING READ MODEL</p>
                        <h2 id="projection-title">Order status view</h2>
                    </div>
                    <span className="projection-scope">{adminMode ? "Across all sellers" : "Your orders"}</span>
                </div>
                <p className="projection-description">
                    {adminMode
                        ? "Latest order and shipment statuses projected from tracking events."
                        : "Latest order and shipment statuses updated from tracking events."}
                </p>
                {loading ? (
                    <p className="projection-empty">Loading status view…</p>
                ) : error ? (
                    <p className="projection-empty">Status view is unavailable until the API connection is restored.</p>
                ) : !data?.orderStatusViews?.length ? (
                    <p className="projection-empty">No order status projections are available yet.</p>
                ) : (
                    <div className="projection-list">
                        {data.orderStatusViews.map(view => (
                            <Link
                                className="projection-row"
                                to={adminMode ? "/admin/orders" : `/orders/${view.orderId}`}
                                key={view.orderId}
                            >
                                <span className="projection-order">
                                    <strong>{view.orderId}</strong>
                                    <small>{view.carrier || "Carrier not assigned"}{view.trackingNumber ? ` · ${view.trackingNumber}` : ""}</small>
                                </span>
                                <span className={`status-badge ${view.orderStatus.toLowerCase()}`}>{view.orderStatus.replaceAll("_", " ")}</span>
                                <span className={`status-badge ${view.shipmentStatus.toLowerCase()}`}>{view.shipmentStatus.replaceAll("_", " ")}</span>
                                {formatProjectionTime(view.projectedAt, view.lastEventAt, view.updatedAt) && (
                                    <span className="projection-time">
                                        {formatProjectionTime(view.projectedAt, view.lastEventAt, view.updatedAt)}
                                    </span>
                                )}
                                <span className="recent-chevron" aria-hidden="true">→</span>
                            </Link>
                        ))}
                    </div>
                )}
            </section>

            <section className="overview-lower">
                <article className="recent-panel">
                    <div className="panel-heading"><div><p className="eyebrow">LATEST ACTIVITY</p><h2>{adminMode ? "Recent orders" : "Recent shipments"}</h2></div><Link to={adminMode ? "/admin/orders" : "/orders"}>View all <span>→</span></Link></div>
                    {loading ? <p className="panel-empty">Loading recent activity…</p> : error ? <p className="panel-empty">Recent activity is unavailable until the API connection is restored.</p> : !data?.recent.data.length ? <div className="panel-empty"><span className="empty-icon">▤</span><strong>Your first shipment starts here</strong><p>Create an order to compare shipping services and generate a label.</p>{!adminMode && <Link to="/orders/new">Create your first order →</Link>}</div> : <div className="recent-list">
                        {data.recent.data.map(order => <Link className="recent-row" to={adminMode ? "/admin/orders" : `/orders/${order.id}`} key={order.id}>
                            <span className="recent-glyph">{order.shipment?.trackingNumber || order.trackingNumber ? "↗" : "▤"}</span><span className="recent-main"><strong>{order.customer}</strong><small>{order.id} · {order.product}</small></span><span className={`status-badge ${(order.shipment?.status ?? order.status).toLowerCase()}`}>{(order.shipment?.status ?? order.status).replaceAll("_", " ")}</span><span className="recent-carrier">{order.shipment?.carrierName ?? order.carrier ?? "Carrier not selected"}</span><span className="recent-chevron">→</span>
                        </Link>)}
                    </div>}
                </article>
                <aside className="workspace-tip">
                    <span className="tip-icon">✳</span><p className="eyebrow">QUICK GUIDE</p><h2>{adminMode ? "Seller accounts are managed by your team." : "A label is the start of the journey."}</h2><p>{adminMode ? "Create and provision seller credentials through your approved account setup process. Use this workspace to review seller status and orders." : "After a label is generated, use the shipment page to download it, review tracking events, and prepare a carrier manifest."}</p>
                    <Link to={adminMode ? "/admin/sellers" : "/orders"}>{adminMode ? "Open seller directory" : "Explore shipment tools"} <span>→</span></Link>
                    {adminMode && <div className="tip-mini-stats"><span><b>{loading ? "—" : data?.sellers?.length ?? 0}</b> registered sellers</span><span><b>{loading ? "—" : data?.carriers?.filter(carrier => carrier.isActive).length ?? 0}</b> active carriers</span></div>}
                </aside>
            </section>
        </div>
    );
}

export default Overview;
