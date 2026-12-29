import { CheckCircle2, Clock, IndianRupee, ShoppingBag, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyState, ErrorPanel, LoadingBlock, PageTitle } from "../components/ui";
import { fetchAdminAnalytics, fetchOwnerAnalytics } from "../lib/api";
import { formatAmount } from "../lib/format";
import type { AnalyticsData } from "../types";

function AnalyticsView({
  eyebrow,
  title,
  description,
  loader,
  showRestaurants = false,
  showMonthly = false,
}: {
  eyebrow: string;
  title: string;
  description: string;
  loader: () => Promise<AnalyticsData>;
  showRestaurants?: boolean;
  showMonthly?: boolean;
}) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await loader());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load analytics.");
    } finally {
      setLoading(false);
    }
  }, [loader]);

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="dashboard-page">
      <PageTitle eyebrow={eyebrow} title={title} description={description} />
      {loading ? (
        <div className="stats-grid"><LoadingBlock /><LoadingBlock /><LoadingBlock /></div>
      ) : error || !data ? (
        <ErrorPanel message={error || "Analytics unavailable."} onRetry={() => { setLoading(true); setError(""); void load(); }} />
      ) : (
        <>
          <div className="analytics-stats-grid">
            <div className="stat-card stat-card-warm">
              <div className="stat-card-top"><span>Delivered revenue</span><span className="stat-icon"><IndianRupee size={17} /></span></div>
              <strong>{formatAmount(data.summary.totalRevenue)}</strong>
              <small>Completed orders only (INR)</small>
            </div>
            <div className="stat-card">
              <div className="stat-card-top"><span>Total orders</span><span className="stat-icon"><ShoppingBag size={17} /></span></div>
              <strong>{data.summary.totalOrders}</strong>
              <small>All statuses recorded</small>
            </div>
            <div className="stat-card">
              <div className="stat-card-top"><span>Pending</span><span className="stat-icon"><Clock size={17} /></span></div>
              <strong>{data.summary.pendingOrders}</strong>
              <small>Awaiting confirmation</small>
            </div>
            <div className="stat-card">
              <div className="stat-card-top"><span>Delivered</span><span className="stat-icon"><CheckCircle2 size={17} /></span></div>
              <strong>{data.summary.deliveredOrders}</strong>
              <small>Eligible for revenue</small>
            </div>
            <div className="stat-card">
              <div className="stat-card-top"><span>Cancelled</span><span className="stat-icon"><XCircle size={17} /></span></div>
              <strong>{data.summary.cancelledOrders}</strong>
              <small>Excluded from revenue</small>
            </div>
          </div>

          <div className="dashboard-chart-grid">
            <section className="chart-card">
              <div className="chart-heading"><div><span className="eyebrow">DAILY REVENUE</span><h2>Revenue by date</h2></div><span className="chart-period">INR</span></div>
              {data.revenueByDate.length ? (
                <div className="bar-chart">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={data.revenueByDate}>
                      <CartesianGrid vertical={false} stroke="#ede8df" />
                      <XAxis dataKey="date" tick={{ fill: "#77746d", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#77746d", fontSize: 11 }} />
                      <Tooltip formatter={(value) => [formatAmount(Number(value)), "Revenue"]} />
                      <Bar dataKey="revenue" fill="#be5b39" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <EmptyState title="No delivered sales yet" body="Delivered order revenue will appear here." />}
            </section>

            <section className="chart-card">
              <div className="chart-heading"><div><span className="eyebrow">ORDER PIPELINE</span><h2>Orders by status</h2></div></div>
              {data.ordersByStatus.length ? (
                <div className="bar-chart">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={data.ordersByStatus} layout="vertical" margin={{ left: 16 }}>
                      <CartesianGrid horizontal={false} stroke="#ede8df" />
                      <XAxis type="number" allowDecimals={false} />
                      <YAxis type="category" dataKey="status" width={108} tick={{ fill: "#77746d", fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#46584a" radius={[0, 4, 4, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <EmptyState title="No orders yet" body="Status distribution appears once orders arrive." />}
            </section>
          </div>

          {showMonthly && (
            <section className="chart-card analytics-section-gap">
              <div className="chart-heading"><div><span className="eyebrow">MONTHLY SALES</span><h2>Delivered revenue by month</h2></div></div>
              {data.monthlySales && data.monthlySales.length ? (
                <div className="bar-chart">
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={data.monthlySales}>
                      <CartesianGrid vertical={false} stroke="#ede8df" />
                      <XAxis dataKey="month" tick={{ fill: "#77746d", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#77746d", fontSize: 11 }} />
                      <Tooltip formatter={(value) => [formatAmount(Number(value)), "Revenue"]} />
                      <Bar dataKey="revenue" fill="#263b36" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <EmptyState title="No monthly sales yet" body="Monthly delivered totals appear here." />}
            </section>
          )}

          <div className="dashboard-lower-grid">
            <section className="chart-card">
              <div className="chart-heading"><div><span className="eyebrow">POPULAR DISHES</span><h2>Top-selling items</h2></div></div>
              {data.topItems.length ? (
                <table className="data-table">
                  <thead><tr><th>Item</th><th>Qty sold</th><th>Revenue</th></tr></thead>
                  <tbody>
                    {data.topItems.map((item) => (
                      <tr key={item.name}>
                        <td><strong>{item.name}</strong></td>
                        <td>{item.quantitySold}</td>
                        <td>{formatAmount(item.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="muted-copy">No non-cancelled orders yet.</p>}
            </section>

            {showRestaurants && (
              <section className="chart-card">
                <div className="chart-heading"><div><span className="eyebrow">KITCHENS</span><h2>Restaurant performance</h2></div></div>
                {data.restaurantPerformance.length ? (
                  <table className="data-table">
                    <thead><tr><th>Restaurant</th><th>Orders</th><th>Revenue</th></tr></thead>
                    <tbody>
                      {data.restaurantPerformance.map((rest) => (
                        <tr key={rest.restaurantId}>
                          <td><strong>{rest.name}</strong></td>
                          <td>{rest.totalOrders} ({rest.deliveredOrders} delivered)</td>
                          <td>{formatAmount(rest.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <p className="muted-copy">No restaurant order data yet.</p>}
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function AdminAnalyticsPage() {
  return (
    <AnalyticsView
      eyebrow="SALES ANALYTICS"
      title="Performance from real orders."
      description="Live MongoDB aggregations across all FoodFlow kitchens. Revenue counts Delivered orders only."
      loader={fetchAdminAnalytics}
      showRestaurants
    />
  );
}

export function OwnerAnalyticsPage() {
  return (
    <AnalyticsView
      eyebrow="RESTAURANT ANALYTICS"
      title="Your kitchen at a glance."
      description="Live order counts and delivered revenue scoped strictly to your assigned restaurants."
      loader={fetchOwnerAnalytics}
      showMonthly
    />
  );
}
