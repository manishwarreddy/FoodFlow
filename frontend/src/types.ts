export type Role = "admin" | "restaurant_owner" | "customer";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt?: string;
}

export interface Restaurant {
  id: string;
  name: string;
  description?: string;
  address: string;
  phone: string;
  email?: string;
  cuisine: string;
  image?: string;
  isActive: boolean;
  ownerId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  name: string;
  description?: string;
  price: number;
  category: string;
  image?: string;
  isAvailable: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PageResult<T> {
  items: T[];
  pagination: Pagination;
}

export type OrderStatus =
  | "Pending"
  | "Confirmed"
  | "Preparing"
  | "Out for delivery"
  | "Delivered"
  | "Cancelled";

export interface OrderItem {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface DeliveryAddress {
  street: string;
  city: string;
  state?: string;
  postalCode: string;
  instructions?: string;
}

export interface OrderContact {
  name: string;
  phone: string;
  email?: string;
}

export interface OrderPromotionSnapshot {
  promotionId: string | null;
  code: string;
  title: string;
  discountType: "percentage" | "fixed";
  discountValue: number;
  discountAmount: number;
}

export interface Order {
  id: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  restaurantId: string;
  restaurantName?: string;
  restaurantCuisine?: string;
  items: OrderItem[];
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
  currency: "INR";
  promotion?: OrderPromotionSnapshot | null;
  deliveryAddress: DeliveryAddress;
  contact: OrderContact;
  paymentMethod: "Cash on Delivery";
  paymentStatus: "Pending" | "Paid" | "Failed" | "Refunded";
  status: OrderStatus;
  cancellationReason?: string;
  cancelledAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Promotion {
  id: string;
  title: string;
  description: string;
  discountType: "percentage" | "fixed";
  discountValue: number;
  minOrderAmount: number;
  maxDiscount: number | null;
  startDate: string;
  expiryDate: string;
  isActive: boolean;
  restaurantId: string | null;
  restaurantName: string | null;
  code: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AnalyticsSummary {
  totalOrders: number;
  totalRevenue: number;
  pendingOrders: number;
  confirmedOrders: number;
  preparingOrders: number;
  outForDeliveryOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
}

export interface AnalyticsData {
  currency: "INR";
  summary: AnalyticsSummary;
  ordersByStatus: { status: OrderStatus; count: number }[];
  revenueByDate: { date: string; revenue: number; orders: number }[];
  monthlySales?: { month: string; revenue: number; orders: number }[];
  topItems: { name: string; quantitySold: number; revenue: number }[];
  restaurantPerformance: {
    restaurantId: string;
    name: string;
    cuisine: string;
    totalOrders: number;
    deliveredOrders: number;
    cancelledOrders: number;
    revenue: number;
  }[];
}
