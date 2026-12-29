import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect } from "react";
import { NotFoundPage, SiteLayout } from "./components/AppShell";
import { DashboardLayout } from "./components/DashboardLayout";
import { OwnerLayout } from "./components/OwnerLayout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { CartProvider } from "./lib/CartContext";
import { AuthProvider } from "./lib/AuthContext";
import { ToastProvider } from "./lib/ToastContext";

const HomePage = lazy(() => import("./pages/HomePage").then((module) => ({ default: module.HomePage })));
const RestaurantPage = lazy(() => import("./pages/RestaurantPage").then((module) => ({ default: module.RestaurantPage })));
const CartPage = lazy(() => import("./pages/CartPage").then((module) => ({ default: module.CartPage })));
const LoginPage = lazy(() => import("./pages/AuthPages").then((module) => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import("./pages/AuthPages").then((module) => ({ default: module.RegisterPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((module) => ({ default: module.ProfilePage })));
const DashboardHomePage = lazy(() => import("./pages/DashboardPages").then((module) => ({ default: module.DashboardHomePage })));
const RestaurantsAdminPage = lazy(() => import("./pages/DashboardPages").then((module) => ({ default: module.RestaurantsAdminPage })));
const MenuAdminPage = lazy(() => import("./pages/DashboardPages").then((module) => ({ default: module.MenuAdminPage })));
const CustomersAdminPage = lazy(() => import("./pages/DashboardPages").then((module) => ({ default: module.CustomersAdminPage })));
const ReportsAdminPage = lazy(() => import("./pages/DashboardPages").then((module) => ({ default: module.ReportsAdminPage })));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage").then((module) => ({ default: module.CheckoutPage })));
const MyOrdersPage = lazy(() => import("./pages/OrdersPages").then((module) => ({ default: module.MyOrdersPage })));
const OrderDetailPage = lazy(() => import("./pages/OrdersPages").then((module) => ({ default: module.OrderDetailPage })));
const OrdersManagementPage = lazy(() => import("./pages/OrdersAdminPage").then((module) => ({ default: module.OrdersManagementPage })));
const PromotionsAdminPage = lazy(() => import("./pages/PromotionsAdminPage").then((module) => ({ default: module.PromotionsAdminPage })));
const AdminAnalyticsPage = lazy(() => import("./pages/AnalyticsPages").then((module) => ({ default: module.AdminAnalyticsPage })));
const OwnerAnalyticsPage = lazy(() => import("./pages/AnalyticsPages").then((module) => ({ default: module.OwnerAnalyticsPage })));
const OwnerRestaurantsPage = lazy(() => import("./pages/OwnerPages").then((module) => ({ default: module.OwnerRestaurantsPage })));
const OwnerMenuPage = lazy(() => import("./pages/OwnerPages").then((module) => ({ default: module.OwnerMenuPage })));

function RouteLoading() {
  return <div className="route-loading" role="status">Setting the table…</div>;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);
  return null;
}

function RoutesView() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route element={<SiteLayout />}>
            <Route index element={<HomePage />} />
            <Route path="restaurants/:id" element={<RestaurantPage />} />
            <Route path="cart" element={<CartPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route element={<ProtectedRoute />}>
              <Route path="profile" element={<ProfilePage />} />
              <Route path="checkout" element={<CheckoutPage />} />
              <Route path="orders" element={<MyOrdersPage />} />
              <Route path="orders/:id" element={<OrderDetailPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          <Route element={<ProtectedRoute role="admin" />}>
            <Route path="dashboard" element={<DashboardLayout />}>
              <Route index element={<DashboardHomePage />} />
              <Route path="orders" element={<OrdersManagementPage scopeLabel="ADMIN ORDERS" title="All customer orders." description="Track and update fulfillment status across every FoodFlow restaurant." />} />
              <Route path="analytics" element={<AdminAnalyticsPage />} />
              <Route path="promotions" element={<PromotionsAdminPage />} />
              <Route path="restaurants" element={<RestaurantsAdminPage />} />
              <Route path="menu" element={<MenuAdminPage />} />
              <Route path="customers" element={<CustomersAdminPage />} />
              <Route path="reports" element={<ReportsAdminPage />} />
            </Route>
          </Route>
          <Route element={<ProtectedRoute role="restaurant_owner" />}>
            <Route path="owner" element={<OwnerLayout />}>
              <Route index element={<OwnerAnalyticsPage />} />
              <Route path="analytics" element={<OwnerAnalyticsPage />} />
              <Route path="restaurants" element={<OwnerRestaurantsPage />} />
              <Route path="menu" element={<OwnerMenuPage />} />
              <Route path="orders" element={<OrdersManagementPage scopeLabel="OWNER ORDERS" title="Orders for your kitchens." description="View and advance orders placed at restaurants assigned to your account." />} />
            </Route>
          </Route>
          <Route path="/admin" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <RoutesView />
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
