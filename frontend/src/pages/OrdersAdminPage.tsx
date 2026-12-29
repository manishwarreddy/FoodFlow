import { ChevronLeft, ChevronRight, Package } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, ErrorPanel, LoadingBlock, PageTitle, SelectField } from "../components/ui";
import { fetchOrders, updateOrderStatus } from "../lib/api";
import { formatAmount, formatDateTime, orderStatusClass } from "../lib/format";
import { useToast } from "../lib/useToast";
import type { Order, OrderStatus, Pagination } from "../types";

const ALL_STATUSES: OrderStatus[] = [
  "Pending",
  "Confirmed",
  "Preparing",
  "Out for delivery",
  "Delivered",
  "Cancelled",
];

const NEXT_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  Pending: ["Confirmed", "Cancelled"],
  Confirmed: ["Preparing", "Cancelled"],
  Preparing: ["Out for delivery", "Cancelled"],
  "Out for delivery": ["Delivered", "Cancelled"],
  Delivered: [],
  Cancelled: [],
};

export function OrdersManagementPage({
  scopeLabel = "ORDERS",
  title = "Incoming orders.",
  description = "Review customer orders and advance them through each fulfillment stage.",
}: {
  scopeLabel?: string;
  title?: string;
  description?: string;
}) {
  const { notify } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "">("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await fetchOrders({ page, limit: 15, status: statusFilter });
      setOrders(result.orders);
      setPagination(result.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load orders.");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const changeStatus = async (orderId: string, nextStatus: OrderStatus) => {
    setBusyId(orderId);
    try {
      const result = await updateOrderStatus(orderId, nextStatus);
      setOrders((current) => current.map((o) => (o.id === orderId ? result.order : o)));
      notify(`Order updated to ${nextStatus}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not update order status.", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="dashboard-page">
      <PageTitle eyebrow={scopeLabel} title={title} description={description} />
      <div className="management-toolbar">
        <SelectField
          id="order-status-filter"
          label="Status"
          value={statusFilter}
          onChange={(e) => {
            setLoading(true);
            setError("");
            setPage(1);
            setStatusFilter(e.target.value as OrderStatus | "");
          }}
        >
          <option value="">All statuses</option>
          {ALL_STATUSES.map((status) => (
            <option key={status} value={status}>{status}</option>
          ))}
        </SelectField>
        {pagination && (
          <span className="toolbar-count">
            {pagination.total} {pagination.total === 1 ? "order" : "orders"}
          </span>
        )}
      </div>

      {loading ? (
        <LoadingBlock label="Loading orders" />
      ) : error ? (
        <ErrorPanel message={error} onRetry={() => { setLoading(true); setError(""); void load(); }} />
      ) : orders.length ? (
        <section className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Restaurant</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Update</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const transitions = NEXT_TRANSITIONS[order.status];
                return (
                  <tr key={order.id}>
                    <td>
                      <strong>#{order.id.slice(-6).toUpperCase()}</strong>
                      <div className="table-subtext">{formatDateTime(order.createdAt)}</div>
                    </td>
                    <td>{order.restaurantName || "—"}</td>
                    <td>
                      {order.customerName || order.contact.name}
                      <div className="table-subtext">{order.contact.phone}</div>
                    </td>
                    <td className="table-items-cell">
                      {order.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}
                    </td>
                    <td>
                      <strong>{formatAmount(order.totalAmount)}</strong>
                      <div className="table-subtext">{order.paymentMethod} · {order.paymentStatus}</div>
                    </td>
                    <td>
                      <span className={`status-pill ${orderStatusClass(order.status)}`}>
                        <span /> {order.status}
                      </span>
                    </td>
                    <td>
                      {transitions.length > 0 ? (
                        <select
                          aria-label={`Update status for order ${order.id.slice(-6)}`}
                          className="inline-status-select"
                          value=""
                          disabled={busyId === order.id}
                          onChange={(e) => {
                            if (e.target.value) void changeStatus(order.id, e.target.value as OrderStatus);
                          }}
                        >
                          <option value="">Advance…</option>
                          {transitions.map((next) => (
                            <option key={next} value={next}>{next}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="muted-copy">Final</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
        </section>
      ) : (
        <EmptyState
          title="No orders match this view."
          body="Orders placed by customers will appear here automatically."
          icon={<Package size={22} />}
        />
      )}
    </div>
  );
}
