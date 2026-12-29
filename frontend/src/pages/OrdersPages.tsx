import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Package, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Button, EmptyState, ErrorPanel, LoadingBlock, PageTitle } from "../components/ui";
import { cancelOrder, fetchMyOrders, fetchOrderById } from "../lib/api";
import { formatAmount, formatDateTime, orderStatusClass } from "../lib/format";
import { useToast } from "../lib/useToast";
import type { Order, Pagination } from "../types";

export function MyOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await fetchMyOrders(page, 10);
      setOrders(result.orders);
      setPagination(result.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your orders.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  return (
    <main className="section-wrap profile-page">
      <Link className="back-link" to="/"><ArrowLeft size={16} /> Back to discovery</Link>
      <PageTitle
        eyebrow="ORDER HISTORY"
        title="Your orders."
        description="Track active orders and revisit past meals."
      />
      {loading ? (
        <LoadingBlock label="Loading orders" />
      ) : error ? (
        <ErrorPanel message={error} onRetry={() => { setLoading(true); setError(""); void load(); }} />
      ) : orders.length ? (
        <div className="management-list">
          {orders.map((order) => (
            <Link to={`/orders/${order.id}`} className="order-history-card" key={order.id}>
              <div>
                <div className="management-title-line">
                  <h3>{order.restaurantName || "FoodFlow Kitchen"}</h3>
                  <span className={`status-pill ${orderStatusClass(order.status)}`}>
                    <span /> {order.status}
                  </span>
                </div>
                <p>
                  {order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}
                </p>
                <small>{formatDateTime(order.createdAt)} · {order.paymentMethod}</small>
              </div>
              <div className="order-history-total">
                <strong>{formatAmount(order.totalAmount)}</strong>
                <span className="text-action">View details</span>
              </div>
            </Link>
          ))}
          {pagination && pagination.totalPages > 1 && (
            <div className="pagination-row">
              <span>Page {pagination.page} of {pagination.totalPages} · {pagination.total} orders</span>
              <div>
                <button type="button" disabled={page <= 1} aria-label="Previous page" onClick={() => { setLoading(true); setPage((v) => v - 1); }}>
                  <ChevronLeft size={18} />
                </button>
                <button type="button" disabled={page >= pagination.totalPages} aria-label="Next page" onClick={() => { setLoading(true); setPage((v) => v + 1); }}>
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          title="No orders yet."
          body="When you place an order from a neighborhood kitchen, it will appear here."
          icon={<Package size={24} />}
          action={<Link className="button button-primary" to="/">Explore kitchens</Link>}
        />
      )}
    </main>
  );
}

export function OrderDetailPage() {
  const { id = "" } = useParams();
  const [searchParams] = useSearchParams();
  const justPlaced = searchParams.get("placed") === "1";
  const { notify } = useToast();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setOrder(await fetchOrderById(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this order.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const handleCancel = async () => {
    if (!order) return;
    if (!window.confirm("Cancel this order? This action cannot be undone.")) return;
    setBusy(true);
    try {
      const result = await cancelOrder(order.id, "Cancelled by customer");
      setOrder(result.order);
      notify("Order cancelled.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not cancel order.", "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <main className="section-wrap detail-loading"><LoadingBlock label="Loading order" /></main>;
  }
  if (error || !order) {
    return (
      <main className="section-wrap detail-error">
        <Link className="back-link" to="/orders"><ArrowLeft size={16} /> Back to orders</Link>
        <ErrorPanel message={error || "Order not found."} />
      </main>
    );
  }

  const canCustomerCancel = order.status === "Pending" || order.status === "Confirmed";

  return (
    <main className="section-wrap profile-page">
      <Link className="back-link" to="/orders"><ArrowLeft size={16} /> Back to orders</Link>
      {justPlaced && (
        <div className="form-success order-placed-banner" role="status">
          <CheckCircle2 size={18} />
          <span>Your order has been placed! The kitchen will confirm it shortly.</span>
        </div>
      )}
      <PageTitle
        eyebrow={`ORDER #${order.id.slice(-8).toUpperCase()}`}
        title={order.restaurantName || "FoodFlow Order"}
        description={`Placed on ${formatDateTime(order.createdAt)}`}
        action={
          <span className={`status-pill ${orderStatusClass(order.status)}`}>
            <span /> {order.status}
          </span>
        }
      />
      <div className="cart-layout">
        <div className="checkout-form-stack">
          <section className="profile-form-card">
            <div className="form-card-heading">
              <span className="eyebrow">ITEMS</span>
              <h2>Order summary</h2>
            </div>
            <div className="order-items-table">
              {order.items.map((item) => (
                <div className="summary-line" key={item.menuItemId}>
                  <span>{item.quantity} × {item.name} <small>({formatAmount(item.unitPrice)} each)</small></span>
                  <strong>{formatAmount(item.subtotal)}</strong>
                </div>
              ))}
            </div>
            <div className="summary-line"><span>Subtotal</span><strong>{formatAmount(order.subtotalAmount)}</strong></div>
            {order.discountAmount > 0 && (
              <div className="summary-line promo-discount-line">
                <span>Discount{order.promotion?.code ? ` (${order.promotion.code})` : ""}</span>
                <strong>-{formatAmount(order.discountAmount)}</strong>
              </div>
            )}
            <div className="summary-total"><span>Total ({order.currency})</span><strong>{formatAmount(order.totalAmount)}</strong></div>
          </section>

          <section className="profile-form-card">
            <div className="form-card-heading">
              <span className="eyebrow">DELIVERY & CONTACT</span>
              <h2>{order.contact.name}</h2>
            </div>
            <div className="editor-form">
              <p className="muted-copy">
                {order.deliveryAddress.street}, {order.deliveryAddress.city}
                {order.deliveryAddress.state ? `, ${order.deliveryAddress.state}` : ""} — {order.deliveryAddress.postalCode}
              </p>
              {order.deliveryAddress.instructions && (
                <p className="muted-copy"><strong>Instructions:</strong> {order.deliveryAddress.instructions}</p>
              )}
              <p className="muted-copy"><strong>Phone:</strong> {order.contact.phone}</p>
              {order.contact.email && <p className="muted-copy"><strong>Email:</strong> {order.contact.email}</p>}
            </div>
          </section>
        </div>

        <aside className="cart-summary">
          <p className="eyebrow">PAYMENT & STATUS</p>
          <div className="summary-line"><span>Order status</span><strong>{order.status}</strong></div>
          <div className="summary-line"><span>Payment method</span><strong>{order.paymentMethod}</strong></div>
          <div className="summary-line"><span>Payment status</span><strong>{order.paymentStatus}</strong></div>
          {order.cancellationReason && (
            <p className="checkout-note"><strong>Cancellation reason:</strong> {order.cancellationReason}</p>
          )}
          {canCustomerCancel && (
            <Button type="button" variant="danger" className="checkout-button" disabled={busy} onClick={handleCancel}>
              <XCircle size={15} /> {busy ? "Cancelling…" : "Cancel order"}
            </Button>
          )}
        </aside>
      </div>
    </main>
  );
}
