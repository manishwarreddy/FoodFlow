import { ArrowUpRight, Plus, Search, Store, Utensils } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ImageUploader } from "../components/ImageUploader";
import { Modal } from "../components/Modal";
import { Button, EmptyState, ErrorPanel, Field, LoadingBlock, PageTitle, SelectField, TextAreaField } from "../components/ui";
import { apiRequest, fetchAllRestaurants, fetchMenuItems, imageUrl, uploadImageWithProgress } from "../lib/api";
import { formatAmount } from "../lib/format";
import { useToast } from "../lib/useToast";
import type { MenuItem, Restaurant } from "../types";

const FOOD_CATEGORIES = ["Starters", "Mains", "Pizza", "Burgers", "Pasta", "Bowls", "Salads", "Desserts", "Beverages", "Sides"];

export function OwnerRestaurantsPage() {
  const { notify } = useToast();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Restaurant | null>(null);

  const load = useCallback(async () => {
    try {
      setRestaurants(await fetchAllRestaurants({ mine: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your restaurants.");
    } finally {
      setLoading(false);
    }
  }, []);

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="dashboard-page">
      <PageTitle
        eyebrow="MY RESTAURANTS"
        title="Assigned kitchens."
        description="Update your restaurant profile, visibility, and cover photo."
      />
      {loading ? (
        <LoadingBlock label="Loading assigned restaurants" />
      ) : error ? (
        <ErrorPanel message={error} onRetry={() => { setLoading(true); setError(""); void load(); }} />
      ) : restaurants.length ? (
        <div className="management-list">
          {restaurants.map((restaurant) => (
            <article className="restaurant-management-row" key={restaurant.id}>
              <div className="management-restaurant-photo">
                <img
                  src={restaurant.image ? imageUrl(restaurant.image) : "https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=300&q=80"}
                  alt=""
                />
              </div>
              <div className="management-restaurant-details">
                <div className="management-title-line">
                  <h3>{restaurant.name}</h3>
                  <span className={`status-pill ${restaurant.isActive ? "status-active" : "status-inactive"}`}>
                    <span /> {restaurant.isActive ? "Active" : "Hidden"}
                  </span>
                </div>
                <p>{restaurant.cuisine} <span>·</span> {restaurant.address}</p>
                <small>{restaurant.phone}{restaurant.email ? ` · ${restaurant.email}` : ""}</small>
              </div>
              <div className="management-row-actions">
                <button className="text-action" type="button" onClick={() => setEditing(restaurant)}>Edit profile</button>
                <Link className="text-action" to={`/owner/menu?restaurant=${restaurant.id}`}>Manage menu <ArrowUpRight size={14} /></Link>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No restaurants assigned yet."
          body="Ask a FoodFlow administrator to assign a restaurant to your owner account."
          icon={<Store size={22} />}
        />
      )}
      {editing && (
        <OwnerRestaurantEditor
          restaurant={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => { await load(); notify("Restaurant profile updated."); }}
          reload={load}
        />
      )}
    </div>
  );
}

function OwnerRestaurantEditor({
  restaurant,
  onClose,
  onSaved,
  reload,
}: {
  restaurant: Restaurant;
  onClose: () => void;
  onSaved: () => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [name, setName] = useState(restaurant.name);
  const [description, setDescription] = useState(restaurant.description || "");
  const [address, setAddress] = useState(restaurant.address);
  const [phone, setPhone] = useState(restaurant.phone);
  const [email, setEmail] = useState(restaurant.email || "");
  const [cuisine, setCuisine] = useState(restaurant.cuisine);
  const [isActive, setIsActive] = useState(restaurant.isActive);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await apiRequest(`/restaurants/${restaurant.id}`, {
        method: "PUT",
        body: JSON.stringify({ name, description, address, phone, email, cuisine, isActive }),
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update restaurant.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open title="Edit restaurant profile" onClose={onClose} wide>
      <form className="editor-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="form-grid">
          <Field id="owner-rest-name" label="Restaurant name" value={name} onChange={(e) => setName(e.target.value)} required />
          <Field id="owner-rest-cuisine" label="Cuisine" value={cuisine} onChange={(e) => setCuisine(e.target.value)} required />
          <Field id="owner-rest-address" label="Address" value={address} onChange={(e) => setAddress(e.target.value)} required />
          <Field id="owner-rest-phone" label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          <Field id="owner-rest-email" label="Contact email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="toggle-field">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            <span><strong>Visible to customers</strong><small>Hidden restaurants do not appear in discovery.</small></span>
          </label>
        </div>
        <TextAreaField id="owner-rest-desc" label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
        <ImageUploader endpoint={`/restaurants/${restaurant.id}/image`} currentImage={restaurant.image} label="Restaurant image" onUploaded={reload} />
        <div className="modal-actions">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function OwnerMenuPage() {
  const { notify } = useToast();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [restaurantId, setRestaurantId] = useState("");
  const [items, setItems] = useState<MenuItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<MenuItem | null | undefined>(undefined);

  const loadRestaurants = useCallback(async () => {
    const data = await fetchAllRestaurants({ mine: true });
    setRestaurants(data);
    if (!data.length) setLoading(false);
    const requested = new URLSearchParams(window.location.search).get("restaurant");
    setRestaurantId((current) => {
      if (data.some((r) => r.id === current)) return current;
      if (requested && data.some((r) => r.id === requested)) return requested;
      return data[0]?.id || "";
    });
  }, []);

  const loadMenu = useCallback(async () => {
    if (!restaurantId) return;
    try {
      setItems(await fetchMenuItems(restaurantId, { includeUnavailable: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load menu.");
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    loadRestaurants().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load restaurants.");
      setLoading(false);
    });
  }, [loadRestaurants]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (restaurantId) void loadMenu();
  }, [loadMenu, restaurantId]);

  const visibleItems = items.filter((item) =>
    `${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase()),
  );

  const deleteItem = async (item: MenuItem) => {
    if (!window.confirm(`Delete ${item.name}?`)) return;
    try {
      await apiRequest(`/menu/${item.id}`, { method: "DELETE" });
      setItems((current) => current.filter((i) => i.id !== item.id));
      notify("Menu item deleted.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete item.", "error");
    }
  };

  const toggleAvailable = async (item: MenuItem) => {
    try {
      const result = await apiRequest<{ menuItem: MenuItem }>(`/menu/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      setItems((current) => current.map((i) => (i.id === item.id ? result.menuItem : i)));
      notify(result.menuItem.isAvailable ? "Dish is now available." : "Dish is now hidden.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not update availability.", "error");
    }
  };

  return (
    <div className="dashboard-page">
      <PageTitle
        eyebrow="MENU STUDIO"
        title="Manage your dishes."
        description="Add items, update INR pricing, toggle availability, and upload photos."
        action={<Button onClick={() => setEditing(null)} disabled={!restaurants.length}><Plus size={16} /> Add dish</Button>}
      />
      <div className="menu-admin-toolbar">
        <SelectField id="owner-rest-select" label="Restaurant" value={restaurantId} onChange={(e) => { setLoading(true); setRestaurantId(e.target.value); }}>
          {!restaurants.length && <option value="">No assigned kitchens</option>}
          {restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </SelectField>
        <label className="dashboard-search"><Search size={17} /><input placeholder="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      </div>
      {loading ? (
        <LoadingBlock label="Loading menu" />
      ) : error ? (
        <ErrorPanel message={error} onRetry={() => { setLoading(true); setError(""); void loadMenu(); }} />
      ) : visibleItems.length ? (
        <div className="menu-admin-grid">
          {visibleItems.map((item) => (
            <div className="menu-admin-card" key={item.id}>
              <article className="menu-admin-photo">
                <img src={item.image ? imageUrl(item.image) : "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80"} alt="" />
              </article>
              <div className="menu-admin-info">
                <span className="menu-category">{item.category}</span>
                <h3>{item.name}</h3>
                <p>{item.description || "No description added."}</p>
                <div className="menu-admin-card-footer">
                  <span>{formatAmount(item.price)}</span>
                  <button className={`status-pill ${item.isAvailable ? "status-active" : "status-inactive"}`} type="button" onClick={() => void toggleAvailable(item)}>
                    <span /> {item.isAvailable ? "Available" : "Hidden"}
                  </button>
                </div>
                <div className="management-actions">
                  <button className="text-action" type="button" onClick={() => setEditing(item)}>Edit dish</button>
                  <button className="text-action danger-text" type="button" onClick={() => void deleteItem(item)}>Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No dishes found."
          body={restaurants.length ? "Add your first menu item to start accepting orders." : "No restaurant is assigned to your account yet."}
          icon={<Utensils size={22} />}
        />
      )}
      {editing !== undefined && restaurantId && (
        <OwnerMenuEditor
          item={editing}
          restaurantId={restaurantId}
          restaurants={restaurants}
          onClose={() => setEditing(undefined)}
          onSaved={async () => { await loadMenu(); notify("Menu item saved."); }}
          reload={loadMenu}
        />
      )}
    </div>
  );
}

function OwnerMenuEditor({
  item,
  restaurantId,
  restaurants,
  onClose,
  onSaved,
  reload,
}: {
  item: MenuItem | null;
  restaurantId: string;
  restaurants: Restaurant[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  reload: () => Promise<void>;
}) {
  const { notify } = useToast();
  const [selectedRest, setSelectedRest] = useState(item?.restaurantId || restaurantId);
  const [name, setName] = useState(item?.name || "");
  const [description, setDescription] = useState(item?.description || "");
  const [price, setPrice] = useState(item ? String(item.price) : "");
  const [category, setCategory] = useState(item?.category || "");
  const [isAvailable, setIsAvailable] = useState(item ? item.isAvailable : true);
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setError("Enter a price greater than zero.");
      return;
    }
    setSaving(true);
    setError("");
    setUploadError("");
    try {
      const body = item
        ? { name, description, price: numericPrice, category, isAvailable }
        : { restaurantId: selectedRest, name, description, price: numericPrice, category };
      const result = await apiRequest<{ menuItem: MenuItem }>(item ? `/menu/${item.id}` : "/menu", {
        method: item ? "PUT" : "POST",
        body: JSON.stringify(body),
      });
      if (pendingImage && !item) {
        setProgress(0);
        try {
          await uploadImageWithProgress(`/menu/${result.menuItem.id}/image`, pendingImage, setProgress);
        } catch (imgErr) {
          const msg = imgErr instanceof Error ? imgErr.message : "Image upload failed.";
          setUploadError(msg);
          notify(`Dish created, but image upload failed: ${msg}`, "error");
        }
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save menu item.");
    } finally {
      setSaving(false);
      setProgress(null);
    }
  };

  return (
    <Modal open title={item ? "Edit dish" : "Add a dish"} onClose={onClose} wide>
      <form className="editor-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        {!item && (
          <SelectField id="owner-menu-rest" label="Restaurant" value={selectedRest} onChange={(e) => setSelectedRest(e.target.value)}>
            {restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </SelectField>
        )}
        <div className="form-grid">
          <Field id="owner-menu-name" label="Dish name" value={name} onChange={(e) => setName(e.target.value)} required />
          <label className="field" htmlFor="owner-menu-cat">
            <span>Category</span>
            <input id="owner-menu-cat" list="owner-food-cats" value={category} onChange={(e) => setCategory(e.target.value)} required />
            <datalist id="owner-food-cats">
              {FOOD_CATEGORIES.map((c) => <option key={c} value={c} />)}
            </datalist>
          </label>
          <Field id="owner-menu-price" label="Price (INR)" type="number" min="0.01" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required />
          {item && (
            <label className="toggle-field">
              <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} />
              <span><strong>Available</strong><small>Hidden items cannot be ordered.</small></span>
            </label>
          )}
        </div>
        <TextAreaField id="owner-menu-desc" label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
        <ImageUploader
          endpoint={item ? `/menu/${item.id}/image` : undefined}
          currentImage={item?.image}
          label="Dish image"
          onUploaded={reload}
          onFileChange={setPendingImage}
          progress={progress}
          uploadError={uploadError}
        />
        <div className="modal-actions">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : item ? "Save changes" : "Create dish"}</Button>
        </div>
      </form>
    </Modal>
  );
}
