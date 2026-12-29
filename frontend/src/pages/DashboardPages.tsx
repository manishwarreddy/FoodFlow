import { motion } from "framer-motion";
import {
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Download,
  Plus,
  Search,
  Store,
  Users,
  Utensils,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ImageUploader } from "../components/ImageUploader";
import { Modal } from "../components/Modal";
import { Button, EmptyState, ErrorPanel, Field, LoadingBlock, PageTitle, SelectField, TextAreaField } from "../components/ui";
import { apiBlob, apiRequest, fetchAllRestaurants, fetchCustomers, fetchMenuItems, imageUrl, updateUserRole, uploadImageWithProgress } from "../lib/api";
import { useToast } from "../lib/useToast";
import { formatAmount, formatDate } from "../lib/format";
import type { MenuItem, Pagination, Restaurant, User } from "../types";

const chartColors = ["#ca633e", "#263b36", "#d8a974", "#869380", "#b58b58", "#6e7f73"];

function StatCard({ label, value, detail, icon: Icon, warm = false }: {
  label: string;
  value: string | number;
  detail: string;
  icon: typeof Store;
  warm?: boolean;
}) {
  return (
    <div className={`stat-card ${warm ? "stat-card-warm" : ""}`}>
      <div className="stat-card-top"><span>{label}</span><span className="stat-icon"><Icon size={18} /></span></div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

export function DashboardHomePage() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [customerCount, setCustomerCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [restaurantData, customerData] = await Promise.all([
        fetchAllRestaurants({ includeInactive: true }),
        fetchCustomers(1, 1),
      ]);
      const menuData: MenuItem[][] = [];
      for (let index = 0; index < restaurantData.length; index += 6) {
        const batch = restaurantData.slice(index, index + 6);
        menuData.push(...await Promise.all(batch.map((restaurant) => fetchMenuItems(restaurant.id, { includeUnavailable: true }))));
      }
      setRestaurants(restaurantData);
      setCustomerCount(customerData.pagination.total);
      setMenus(menuData.flat());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Workspace data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  // State changes in this effect happen only after the asynchronous API requests settle.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const retry = () => {
    setLoading(true);
    setError("");
    void load();
  };

  const cuisineData = useMemo(() => {
    const counts = new Map<string, number>();
    restaurants.forEach((restaurant) => counts.set(restaurant.cuisine, (counts.get(restaurant.cuisine) || 0) + 1));
    return [...counts.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6);
  }, [restaurants]);
  const categoryData = useMemo(() => {
    const counts = new Map<string, number>();
    menus.forEach((item) => counts.set(item.category, (counts.get(item.category) || 0) + 1));
    return [...counts.entries()].map(([name, items]) => ({ name, items })).sort((a, b) => b.items - a.items).slice(0, 7);
  }, [menus]);

  const activeRestaurantsCount = useMemo(
    () => restaurants.filter((restaurant) => restaurant.isActive).length,
    [restaurants],
  );
  const availableMenusCount = useMemo(
    () => menus.filter((item) => item.isAvailable).length,
    [menus],
  );

  return (
    <div className="dashboard-page">
      <PageTitle eyebrow="OVERVIEW" title="The good stuff, at a glance." description="A live look at kitchens, dishes, and registered customer accounts." action={<Link className="button button-secondary" to="/">View storefront <ArrowUpRight size={15} /></Link>} />
      {loading ? <div className="stats-grid"><LoadingBlock /><LoadingBlock /><LoadingBlock /></div> : error ? <ErrorPanel message={error} onRetry={retry} /> : (
        <>
          <div className="stats-grid">
            <StatCard label="Restaurants" value={restaurants.length} detail={`${activeRestaurantsCount} active · ${restaurants.length - activeRestaurantsCount} hidden`} icon={Store} warm />
            <StatCard label="Menu items" value={menus.length} detail={`${availableMenusCount} available · ${menus.length - availableMenusCount} unavailable`} icon={Utensils} />
            <StatCard label="Customer accounts" value={customerCount} detail="Registered customer profiles" icon={Users} />
          </div>
          <div className="dashboard-chart-grid">
            <section className="chart-card">
              <div className="chart-heading"><div><span className="eyebrow">KITCHEN MIX</span><h2>Where the flavor is.</h2></div><span className="chart-period">Active restaurants</span></div>
              {cuisineData.length ? (
                <div className="chart-content">
                  <div className="chart-donut">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={cuisineData} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="94%" paddingAngle={4} stroke="none">
                          {cuisineData.map((entry, index) => <Cell key={entry.name} fill={chartColors[index % chartColors.length]} />)}
                        </Pie>
                        <Tooltip formatter={(value) => [`${value}`, "Kitchens"]} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="donut-center"><strong>{restaurants.length}</strong><small>kitchens</small></div>
                  </div>
                  <div className="chart-legend">
                    {cuisineData.map((entry, index) => (
                      <div key={entry.name}><span className="legend-dot" style={{ background: chartColors[index % chartColors.length] }} /><span>{entry.name}</span><strong>{entry.value}</strong></div>
                    ))}
                  </div>
                </div>
              ) : <EmptyState title="No cuisine data yet" body="Active restaurants will appear here." />}
            </section>
            <section className="chart-card">
              <div className="chart-heading"><div><span className="eyebrow">AVAILABLE DISHES</span><h2>On the menu.</h2></div><span className="chart-period">By category</span></div>
              {categoryData.length ? (
                <div className="bar-chart">
                  <ResponsiveContainer width="100%" height={255}>
                    <BarChart data={categoryData} layout="vertical" margin={{ top: 6, right: 18, left: 8, bottom: 0 }}>
                      <CartesianGrid horizontal={false} stroke="#ede8df" />
                      <XAxis type="number" hide />
                      <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} width={92} tick={{ fill: "#77746d", fontSize: 12 }} />
                      <Tooltip cursor={{ fill: "#f6f2ea" }} />
                      <Bar dataKey="items" fill="#c9613c" radius={[0, 5, 5, 0]} barSize={14} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <EmptyState title="No dishes to chart yet" body="Available menu items will appear here." />}
            </section>
          </div>
          <div className="dashboard-lower-grid">
            <section className="recent-card">
              <div className="recent-card-heading"><div><span className="eyebrow">IN THE NEIGHBORHOOD</span><h2>Active kitchens</h2></div><Link className="text-action" to="/dashboard/restaurants">Manage all <ArrowUpRight size={14} /></Link></div>
              {restaurants.slice(0, 4).map((restaurant) => (
                <div className="recent-row" key={restaurant.id}>
                  <span className="recent-avatar">{restaurant.name.slice(0, 1)}</span>
                  <span className="recent-name"><strong>{restaurant.name}</strong><small>{restaurant.cuisine}</small></span>
                  <span className="status-pill status-active"><span /> Active</span>
                </div>
              ))}
              {!restaurants.length && <p className="muted-copy">No active restaurants are available through the current API.</p>}
            </section>
            <aside className="insight-card">
              <span className="insight-mark">F</span>
              <p className="eyebrow">A NOTE ON THE NUMBERS</p>
              <h2>Real data.<br /><em>No made-up metrics.</em></h2>
              <p>These views reflect active restaurants, available menu items, and customer accounts returned by FoodFlow’s API. Sales and order analytics aren’t available yet.</p>
              <Link to="/dashboard/reports" className="underlined-link">Explore CSV reports <ArrowUpRight size={15} /></Link>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

interface RestaurantFormValues {
  name: string;
  description: string;
  address: string;
  phone: string;
  email: string;
  cuisine: string;
  isActive: boolean;
  owner: string;
}
const blankRestaurant: RestaurantFormValues = {
  name: "", description: "", address: "", phone: "", email: "", cuisine: "", isActive: true, owner: "",
};

function RestaurantEditor({ restaurant, owners, onClose, onSaved, reload }: {
  restaurant: Restaurant | null;
  owners: User[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [form, setForm] = useState<RestaurantFormValues>(restaurant ? {
    name: restaurant.name,
    description: restaurant.description || "",
    address: restaurant.address,
    phone: restaurant.phone,
    email: restaurant.email || "",
    cuisine: restaurant.cuisine,
    isActive: restaurant.isActive,
    owner: restaurant.ownerId || "",
  } : blankRestaurant);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState("");
  const { notify } = useToast();
  const update = (key: keyof RestaurantFormValues, value: string | boolean) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setUploadError("");
    try {
      const body = restaurant
        ? { ...form, owner: form.owner || null }
        : {
            name: form.name,
            description: form.description,
            address: form.address,
            phone: form.phone,
            email: form.email,
            cuisine: form.cuisine,
            owner: form.owner || null,
          };
      const result = await apiRequest<{ restaurant: Restaurant }>(
        restaurant ? `/restaurants/${restaurant.id}` : "/restaurants",
        { method: restaurant ? "PUT" : "POST", body: JSON.stringify(body) },
      );
      if (pendingImage && !restaurant) {
        setUploadProgress(0);
        try {
          await uploadImageWithProgress(
            `/restaurants/${result.restaurant.id}/image`,
            pendingImage,
            setUploadProgress,
          );
        } catch (imageErr) {
          const message = imageErr instanceof Error ? imageErr.message : "Restaurant image upload failed.";
          setUploadError(message);
          notify(`Restaurant created, but image upload failed: ${message}`, "error");
        }
      }
      await onSaved();
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Restaurant could not be saved.");
    } finally {
      setSaving(false);
      setUploadProgress(null);
    }
  };

  return (
    <Modal open title={restaurant ? "Edit restaurant" : "Add a restaurant"} onClose={onClose} wide>
      <form className="editor-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="form-grid">
          <Field id="restaurant-name" label="Restaurant name" value={form.name} onChange={(event) => update("name", event.target.value)} maxLength={100} required />
          <Field id="restaurant-cuisine" label="Cuisine" value={form.cuisine} onChange={(event) => update("cuisine", event.target.value)} maxLength={80} required />
          <Field id="restaurant-address" label="Address" value={form.address} onChange={(event) => update("address", event.target.value)} maxLength={300} required />
          <Field id="restaurant-phone" label="Phone" value={form.phone} onChange={(event) => update("phone", event.target.value)} maxLength={32} required />
          <Field id="restaurant-email" label="Contact email" type="email" value={form.email} onChange={(event) => update("email", event.target.value)} maxLength={254} />
          <SelectField id="restaurant-owner" label="Assigned owner (optional)" value={form.owner} onChange={(event) => update("owner", event.target.value)}>
            <option value="">No owner assigned</option>
            {owners.map((owner) => (
              <option key={owner.id} value={owner.id}>{owner.name} ({owner.email})</option>
            ))}
          </SelectField>
          {restaurant && (
            <label className="toggle-field">
              <input type="checkbox" checked={form.isActive} onChange={(event) => update("isActive", event.target.checked)} />
              <span><strong>Visible to customers</strong><small>Inactive restaurants are hidden from discovery.</small></span>
            </label>
          )}
        </div>
        <TextAreaField id="restaurant-description" label="A little about this kitchen" value={form.description} onChange={(event) => update("description", event.target.value)} maxLength={1000} />
        <ImageUploader
          endpoint={restaurant ? `/restaurants/${restaurant.id}/image` : undefined}
          currentImage={restaurant?.image}
          label="Restaurant image"
          onUploaded={reload}
          onFileChange={setPendingImage}
          progress={uploadProgress}
          uploadError={uploadError}
        />
        <div className="modal-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving…" : restaurant ? "Save changes" : "Create restaurant"}</Button></div>
      </form>
    </Modal>
  );
}

export function RestaurantsAdminPage() {
  const { notify } = useToast();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [owners, setOwners] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Restaurant | null | undefined>(undefined);
  const [search, setSearch] = useState("");
  const reload = useCallback(async () => {
    try {
      const [restData, ownerResult] = await Promise.all([
        fetchAllRestaurants({ includeInactive: true }),
        fetchCustomers(1, 100, "restaurant_owner").catch(() => ({ users: [] as User[] })),
      ]);
      setRestaurants(restData);
      setOwners(ownerResult.users);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Restaurants could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);
  // State changes in this effect happen only after the asynchronous API request settles.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void reload(); }, [reload]);
  const refresh = () => {
    setLoading(true);
    setError("");
    void reload();
  };

  const filtered = restaurants.filter((restaurant) =>
    `${restaurant.name} ${restaurant.cuisine} ${restaurant.address}`.toLowerCase().includes(search.toLowerCase()),
  );
  const saveAndReload = async () => {
    setLoading(true);
    setError("");
    await reload();
    notify("Restaurant saved.");
  };
  const deleteRestaurant = async (restaurant: Restaurant) => {
    if (!window.confirm(`Delete ${restaurant.name} and its menu items? This cannot be undone.`)) return;
    try {
      await apiRequest(`/restaurants/${restaurant.id}`, { method: "DELETE" });
      setRestaurants((current) => current.filter((item) => item.id !== restaurant.id));
      notify("Restaurant and associated menu items deleted.");
    } catch (deleteError) {
      notify(deleteError instanceof Error ? deleteError.message : "Restaurant could not be deleted.", "error");
    }
  };
  const toggleActive = async (restaurant: Restaurant) => {
    try {
      const result = await apiRequest<{ restaurant: Restaurant }>(`/restaurants/${restaurant.id}`, {
        method: "PUT",
        body: JSON.stringify({ isActive: !restaurant.isActive }),
      });
      setRestaurants((current) => current.map((item) => item.id === restaurant.id ? result.restaurant : item));
      notify(result.restaurant.isActive ? "Restaurant is visible to customers." : "Restaurant has been hidden.");
    } catch (updateError) {
      notify(updateError instanceof Error ? updateError.message : "Restaurant could not be updated.", "error");
    }
  };

  return (
    <div className="dashboard-page">
      <PageTitle eyebrow="RESTAURANT STUDIO" title="Kitchens worth knowing." description="Manage restaurant profiles and their visibility in discovery." action={<Button onClick={() => setEditing(null)}><Plus size={16} /> Add restaurant</Button>} />
      <div className="management-toolbar">
        <label className="dashboard-search"><Search size={17} /><input aria-label="Search restaurants" placeholder="Search restaurants" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <span className="toolbar-count">{restaurants.length} {restaurants.length === 1 ? "kitchen" : "kitchens"} in view</span>
      </div>
      <div className="api-limit-note"><CircleHelp size={16} /><span>Administrators can view and manage both active and hidden kitchens here. Customers only see active kitchens.</span></div>
      {loading ? <div className="management-list"><LoadingBlock /><LoadingBlock /></div> : error ? <ErrorPanel message={error} onRetry={refresh} /> : filtered.length ? (
        <div className="management-list">
          {filtered.map((restaurant) => (
            <motion.article className="restaurant-management-row" key={restaurant.id} layout>
              <div className="management-restaurant-photo"><img src={restaurant.image ? imageUrl(restaurant.image) : "https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=300&q=80"} alt="" /></div>
              <div className="management-restaurant-details">
                <div className="management-title-line"><h3>{restaurant.name}</h3><span className={`status-pill ${restaurant.isActive ? "status-active" : "status-inactive"}`}><span />{restaurant.isActive ? "Active" : "Hidden"}</span></div>
                <p>{restaurant.cuisine} <span>·</span> {restaurant.address}</p>
                <small>{restaurant.phone}{restaurant.email ? ` · ${restaurant.email}` : ""}</small>
              </div>
              <div className="management-row-actions">
                <button className="text-action" type="button" onClick={() => setEditing(restaurant)}>Edit profile</button>
                <Link className="text-action" to={`/dashboard/menu?restaurant=${restaurant.id}`}>Manage menu <ArrowUpRight size={14} /></Link>
                <button className="text-action" type="button" onClick={() => void toggleActive(restaurant)}>
                  {restaurant.isActive ? "Hide kitchen" : "Show kitchen"}
                </button>
                <button className="text-action danger-text" type="button" onClick={() => void deleteRestaurant(restaurant)}>Delete</button>
              </div>
            </motion.article>
          ))}
        </div>
      ) : <EmptyState title="No kitchens found." body={restaurants.length ? "Try another search, or clear it to see every active kitchen." : "Create your first restaurant profile to start building your FoodFlow presence."} action={!restaurants.length ? <Button onClick={() => setEditing(null)}><Plus size={15} /> Add restaurant</Button> : undefined} icon={<Store size={22} />} />}
      {editing !== undefined && <RestaurantEditor restaurant={editing} owners={owners} onClose={() => setEditing(undefined)} onSaved={saveAndReload} reload={reload} />}
    </div>
  );
}

interface MenuFormValues {
  restaurantId: string;
  name: string;
  description: string;
  price: string;
  category: string;
  isAvailable: boolean;
}

const FOOD_CATEGORIES = [
  "Starters",
  "Mains",
  "Pizza",
  "Burgers",
  "Pasta",
  "Bowls",
  "Salads",
  "Desserts",
  "Beverages",
  "Sides",
];

function MenuEditor({ item, restaurantId, restaurants, onClose, onSaved, reload }: {
  item: MenuItem | null;
  restaurantId: string;
  restaurants: Restaurant[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [form, setForm] = useState<MenuFormValues>(item ? {
    restaurantId: item.restaurantId,
    name: item.name,
    description: item.description || "",
    price: String(item.price),
    category: item.category,
    isAvailable: item.isAvailable,
  } : { restaurantId, name: "", description: "", price: "", category: "", isAvailable: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState("");
  const { notify } = useToast();
  const update = (key: keyof MenuFormValues, value: string | boolean) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const price = Number(form.price);
    if (!Number.isFinite(price) || price <= 0) {
      setError("Enter a price greater than zero.");
      return;
    }
    setSaving(true);
    setError("");
    setUploadError("");
    try {
      const body = item
        ? { name: form.name, description: form.description, price, category: form.category, isAvailable: form.isAvailable }
        : { restaurantId: form.restaurantId, name: form.name, description: form.description, price, category: form.category };
      const result = await apiRequest<{ menuItem: MenuItem }>(item ? `/menu/${item.id}` : "/menu", {
        method: item ? "PUT" : "POST",
        body: JSON.stringify(body),
      });
      if (pendingImage && !item) {
        setUploadProgress(0);
        try {
          await uploadImageWithProgress(
            `/menu/${result.menuItem.id}/image`,
            pendingImage,
            setUploadProgress,
          );
        } catch (imageErr) {
          const message = imageErr instanceof Error ? imageErr.message : "Dish image upload failed.";
          setUploadError(message);
          notify(`Dish created, but image upload failed: ${message}`, "error");
        }
      }
      await onSaved();
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Menu item could not be saved.");
    } finally {
      setSaving(false);
      setUploadProgress(null);
    }
  };

  return (
    <Modal open title={item ? "Edit menu item" : "Add a dish"} onClose={onClose} wide>
      <form className="editor-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        {!item && (
          <SelectField id="menu-restaurant" label="Restaurant" value={form.restaurantId} onChange={(event) => update("restaurantId", event.target.value)} required>
            {restaurants.map((restaurant) => <option key={restaurant.id} value={restaurant.id}>{restaurant.name}{restaurant.isActive ? "" : " (Hidden)"}</option>)}
          </SelectField>
        )}
        <div className="form-grid">
          <Field id="menu-name" label="Dish name" value={form.name} onChange={(event) => update("name", event.target.value)} maxLength={100} required />
          <label className="field" htmlFor="menu-category">
            <span>Category</span>
            <input
              id="menu-category"
              list="foodflow-categories"
              value={form.category}
              onChange={(event) => update("category", event.target.value)}
              maxLength={80}
              placeholder="Select or type a category"
              required
            />
            <datalist id="foodflow-categories">
              {FOOD_CATEGORIES.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
          </label>
          <Field id="menu-price" label="Price (currency as configured by your business)" type="number" min="0.01" step="0.01" value={form.price} onChange={(event) => update("price", event.target.value)} required />
          {item && <label className="toggle-field"><input type="checkbox" checked={form.isAvailable} onChange={(event) => update("isAvailable", event.target.checked)} /><span><strong>Available to customers</strong><small>Unavailable items are hidden from the menu.</small></span></label>}
        </div>
        <TextAreaField id="menu-description" label="Description" value={form.description} onChange={(event) => update("description", event.target.value)} maxLength={1000} />
        <ImageUploader
          endpoint={item ? `/menu/${item.id}/image` : undefined}
          currentImage={item?.image}
          label="Dish image"
          onUploaded={reload}
          onFileChange={setPendingImage}
          progress={uploadProgress}
          uploadError={uploadError}
        />
        <div className="modal-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving || (!item && restaurants.length === 0)}>{saving ? "Saving…" : item ? "Save changes" : "Create dish"}</Button></div>
      </form>
    </Modal>
  );
}

export function MenuAdminPage() {
  const { notify } = useToast();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [restaurantId, setRestaurantId] = useState("");
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<MenuItem | null | undefined>(undefined);
  const [search, setSearch] = useState("");

  const loadRestaurants = useCallback(async () => {
    const data = await fetchAllRestaurants({ includeInactive: true });
    setRestaurants(data);
    if (!data.length) setLoading(false);
    const requestedId = new URLSearchParams(window.location.search).get("restaurant");
    setRestaurantId((current) => {
      if (data.some((restaurant) => restaurant.id === current)) return current;
      if (requestedId && data.some((restaurant) => restaurant.id === requestedId)) return requestedId;
      return data[0]?.id || "";
    });
  }, []);
  const loadMenu = useCallback(async () => {
    if (!restaurantId) return;
    try {
      setItems(await fetchMenuItems(restaurantId, { includeUnavailable: true }));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Menu could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    loadRestaurants().catch((loadError: unknown) => {
      setError(loadError instanceof Error ? loadError.message : "Restaurants could not be loaded.");
      setLoading(false);
    });
  }, [loadRestaurants]);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (restaurantId) void loadMenu();
  }, [loadMenu, restaurantId]);

  const selectedRestaurant = restaurants.find((restaurant) => restaurant.id === restaurantId);
  const visibleItems = items.filter((item) =>
    `${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase()),
  );

  const saveAndReload = async () => {
    setError("");
    await loadMenu();
    notify("Menu item saved.");
  };
  const deleteItem = async (item: MenuItem) => {
    if (!window.confirm(`Delete ${item.name}? This cannot be undone.`)) return;
    try {
      await apiRequest(`/menu/${item.id}`, { method: "DELETE" });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      notify("Menu item deleted.");
    } catch (deleteError) {
      notify(deleteError instanceof Error ? deleteError.message : "Menu item could not be deleted.", "error");
    }
  };
  const toggleAvailable = async (item: MenuItem) => {
    try {
      const result = await apiRequest<{ menuItem: MenuItem }>(`/menu/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      setItems((current) => current.map((entry) => entry.id === item.id ? result.menuItem : entry));
      notify(result.menuItem.isAvailable ? "Dish is available." : "Dish is now hidden.");
    } catch (updateError) {
      notify(updateError instanceof Error ? updateError.message : "Availability could not be updated.", "error");
    }
  };

  return (
    <div className="dashboard-page">
      <PageTitle eyebrow="MENU STUDIO" title="A menu with a point of view." description="Create dishes, shape their details, and keep the menu feeling fresh." action={<Button onClick={() => setEditing(null)} disabled={!restaurants.length}><Plus size={16} /> Add dish</Button>} />
      <div className="menu-admin-toolbar">
        <SelectField id="admin-restaurant-select" label="Kitchen" value={restaurantId} onChange={(event) => { setLoading(true); setError(""); setRestaurantId(event.target.value); }}>
          {!restaurants.length && <option value="">No active kitchens</option>}
          {restaurants.map((restaurant) => <option key={restaurant.id} value={restaurant.id}>{restaurant.name}</option>)}
        </SelectField>
        <label className="dashboard-search"><Search size={17} /><input aria-label="Search menu items" placeholder="Search dishes" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <span className="toolbar-count">{items.length} {items.length === 1 ? "dish" : "dishes"} in view</span>
      </div>
      <div className="api-limit-note"><CircleHelp size={16} /><span>Administrators can view both available and hidden dishes here. Customers only see available dishes from active kitchens.</span></div>
      {loading ? <div className="menu-admin-grid"><LoadingBlock /><LoadingBlock /></div> : error ? <ErrorPanel message={error} onRetry={() => { setLoading(true); setError(""); void loadMenu(); }} /> : visibleItems.length ? (
        <div className="menu-admin-grid">
          {visibleItems.map((item) => (
            <div className="menu-admin-card" key={item.id}>
              <article className="menu-admin-photo"><img src={item.image ? imageUrl(item.image) : "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80"} alt="" /></article>
              <div className="menu-admin-info"><span className="menu-category">{item.category}</span><h3>{item.name}</h3><p>{item.description || "No description added."}</p><div className="menu-admin-card-footer"><span>{formatAmount(item.price)}</span><button className={`status-pill ${item.isAvailable ? "status-active" : "status-inactive"}`} type="button" onClick={() => void toggleAvailable(item)}><span />{item.isAvailable ? "Available" : "Hidden"}</button></div><div className="management-actions"><button className="text-action" type="button" onClick={() => setEditing(item)}>Edit dish</button><button className="text-action danger-text" type="button" onClick={() => void deleteItem(item)}>Delete</button></div></div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title={items.length ? "No dishes match your search." : "This menu is ready for its first dish."}
          body={items.length ? "Try a different name or category." : "Add a menu item to help customers find something they love."}
          icon={<Utensils size={22} />}
          action={!items.length && selectedRestaurant ? <Button onClick={() => setEditing(null)}><Plus size={15} /> Add a dish</Button> : undefined}
        />
      )}
      {editing !== undefined && selectedRestaurant && <MenuEditor item={editing} restaurantId={restaurantId} restaurants={restaurants} onClose={() => setEditing(undefined)} onSaved={saveAndReload} reload={loadMenu} />}
    </div>
  );
}

export function CustomersAdminPage() {
  const { notify } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [roleFilter, setRoleFilter] = useState<"customer" | "restaurant_owner" | "all">("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const result = await fetchCustomers(page, 20, roleFilter);
      setUsers(result.users);
      setPagination(result.pagination);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Users could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [page, roleFilter]);
  // State changes in this effect happen only after the asynchronous API request settles.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const refresh = () => {
    setLoading(true);
    setError("");
    void load();
  };

  const deleteCustomer = async (customer: User) => {
    if (!window.confirm(`Delete customer account ${customer.email}? This cannot be undone.`)) return;
    try {
      await apiRequest(`/users/${customer.id}`, { method: "DELETE" });
      notify("Customer account deleted.");
      void load();
    } catch (deleteError) {
      notify(deleteError instanceof Error ? deleteError.message : "Customer could not be deleted.", "error");
    }
  };

  const toggleOwnerRole = async (target: User) => {
    const nextRole = target.role === "restaurant_owner" ? "customer" : "restaurant_owner";
    try {
      await updateUserRole(target.id, nextRole);
      notify(`Updated ${target.name}'s role to ${nextRole}.`);
      void load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Role could not be updated.", "error");
    }
  };

  return (
    <div className="dashboard-page">
      <PageTitle eyebrow="ACCOUNTS & ROLES" title="People at the table." description="View accounts and assign restaurant_owner access where needed." />
      <div className="management-toolbar">
        <SelectField id="user-role-filter" label="Role" value={roleFilter} onChange={(e) => { setLoading(true); setPage(1); setRoleFilter(e.target.value as "customer" | "restaurant_owner" | "all"); }}>
          <option value="all">All accounts</option>
          <option value="customer">Customers</option>
          <option value="restaurant_owner">Restaurant owners</option>
        </SelectField>
      </div>
      {loading ? <LoadingBlock label="Loading users" /> : error ? <ErrorPanel message={error} onRetry={refresh} /> : users.length ? (
        <section className="data-table-wrap">
          <table className="data-table">
            <thead><tr><th>User</th><th>Email</th><th>Role</th><th>Joined</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {users.map((customer) => (
                <tr key={customer.id}>
                  <td><div className="table-person"><span className="avatar">{customer.name.slice(0, 1).toUpperCase()}</span><strong>{customer.name}</strong></div></td>
                  <td>{customer.email}</td>
                  <td><span className="role-label">{customer.role}</span></td>
                  <td>{formatDate(customer.createdAt)}</td>
                  <td>
                    {customer.role !== "admin" && (
                      <div className="table-inline-actions">
                        <button className="text-action" type="button" onClick={() => void toggleOwnerRole(customer)}>
                          {customer.role === "restaurant_owner" ? "Make customer" : "Make owner"}
                        </button>
                        <button className="text-action danger-text" type="button" onClick={() => void deleteCustomer(customer)}>Delete</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pagination && pagination.totalPages > 1 && (
            <div className="pagination-row">
              <span>Page {pagination.page} of {pagination.totalPages} · {pagination.total} customers</span>
              <div><button type="button" disabled={page <= 1} aria-label="Previous page" onClick={() => { setLoading(true); setError(""); setPage((value) => value - 1); }}><ChevronLeft size={18} /></button><button type="button" disabled={page >= pagination.totalPages} aria-label="Next page" onClick={() => { setLoading(true); setError(""); setPage((value) => value + 1); }}><ChevronRight size={18} /></button></div>
            </div>
          )}
        </section>
      ) : <EmptyState title="No customer accounts yet." body="Registered customer profiles will appear here." icon={<Users size={22} />} />}
    </div>
  );
}

export function ReportsAdminPage() {
  const { notify } = useToast();
  const [busy, setBusy] = useState("");
  const download = async (kind: "restaurants" | "menu") => {
    setBusy(kind);
    try {
      const blob = await apiBlob(`/reports/${kind}`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${kind}.csv`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(`${kind === "menu" ? "Menu" : "Restaurant"} report downloaded.`);
    } catch (downloadError) {
      notify(downloadError instanceof Error ? downloadError.message : "Report could not be downloaded.", "error");
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="dashboard-page">
      <PageTitle eyebrow="REPORTS" title="The details, ready to take." description="Download live CSV exports generated from FoodFlow’s MongoDB records." />
      <div className="report-grid">
        <article className="report-card report-warm">
          <div className="report-card-icon"><Store size={20} /></div>
          <span className="eyebrow">RESTAURANT DATA</span>
          <h2>Restaurant report</h2>
          <p>Restaurant IDs, descriptions, cuisine, addresses, visibility, and timestamps.</p>
          <button className="button button-dark" type="button" disabled={busy !== ""} onClick={() => void download("restaurants")}>
            <ArrowDownToLine size={16} /> {busy === "restaurants" ? "Preparing…" : "Download CSV"}
          </button>
          <span className="report-file"><Download size={14} /> restaurants.csv</span>
        </article>
        <article className="report-card">
          <div className="report-card-icon"><Utensils size={20} /></div>
          <span className="eyebrow">MENU DATA</span>
          <h2>Menu report</h2>
          <p>Menu item details alongside their linked restaurant names and cuisine.</p>
          <button className="button button-dark" type="button" disabled={busy !== ""} onClick={() => void download("menu")}>
            <ArrowDownToLine size={16} /> {busy === "menu" ? "Preparing…" : "Download CSV"}
          </button>
          <span className="report-file"><Download size={14} /> menu.csv</span>
        </article>
      </div>
      <div className="report-security-note"><Check size={16} /><p>Exports require administrator access. The API streams rows and applies CSV escaping and formula-injection protection.</p></div>
    </div>
  );
}
