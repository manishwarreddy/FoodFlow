const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Backend stores numeric prices denominated in INR.
export const CURRENCY_CODE = "INR";

export const formatAmount = (amount: number) =>
  inrFormatter.format(Number.isFinite(amount) ? amount : 0);

export const formatDate = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value))
    : "—";

export const formatDateTime = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";

export function orderStatusClass(status: string) {
  switch (status) {
    case "Delivered":
      return "status-active";
    case "Cancelled":
      return "status-cancelled";
    default:
      return "status-inactive";
  }
}
