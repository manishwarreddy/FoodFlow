import { motion } from "framer-motion";
import { ArrowLeft, MapPin, Phone, Search, Utensils } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FoodImage } from "../components/FoodImage";
import { MenuItemCard } from "../components/MenuItemCard";
import { EmptyState, ErrorPanel, LoadingBlock } from "../components/ui";
import { apiRequest, fetchMenuItems } from "../lib/api";
import type { MenuItem, Restaurant } from "../types";

type SortOrder = "default" | "price-asc" | "price-desc";

export function RestaurantPage() {
  const { id = "" } = useParams();
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("default");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [restaurantResult, menu] = await Promise.all([
        apiRequest<{ restaurant: Restaurant }>(`/restaurants/${encodeURIComponent(id)}`),
        fetchMenuItems(id),
      ]);
      setRestaurant(restaurantResult.restaurant);
      setItems(menu);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "This kitchen could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);
  const retry = () => {
    setLoading(true);
    setError("");
    void load();
  };

  const categories = useMemo(
    () => ["All", ...new Set(items.map((item) => item.category))],
    [items],
  );
  const visibleItems = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    const list = items.filter((item) => {
      const matchesCategory = category === "All" || item.category === category;
      const matchesSearch =
        !needle ||
        [item.name, item.category, item.description].some((value) =>
          value?.toLocaleLowerCase().includes(needle),
        );
      return matchesCategory && matchesSearch;
    });
    if (sortOrder === "price-asc") {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortOrder === "price-desc") {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return list;
  }, [category, items, search, sortOrder]);

  const groupedItems = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of visibleItems) {
      const group = map.get(item.category) || [];
      group.push(item);
      map.set(item.category, group);
    }
    return [...map.entries()];
  }, [visibleItems]);

  if (loading) {
    return <main className="section-wrap detail-loading"><LoadingBlock label="Loading restaurant" /></main>;
  }
  if (error || !restaurant) {
    return (
      <main className="section-wrap detail-error">
        <Link className="back-link" to="/"><ArrowLeft size={16} /> Back to discovery</Link>
        <ErrorPanel message={error || "Restaurant not found."} onRetry={retry} />
      </main>
    );
  }

  return (
    <main className="restaurant-detail">
      <div className="detail-cover">
        <FoodImage src={restaurant.image} alt={`${restaurant.name} restaurant`} fallbackIndex={3} />
        <div className="detail-cover-shade" />
        <div className="detail-cover-content">
          <Link className="cover-back-link" to="/"><ArrowLeft size={16} /> All kitchens</Link>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <span className="detail-cuisine">{restaurant.cuisine}</span>
            <h1>{restaurant.name}</h1>
            <p>{restaurant.description || "A neighborhood kitchen with something good cooking."}</p>
          </motion.div>
        </div>
        <span className="cover-caption">FROM THE NEIGHBORHOOD, WITH LOVE</span>
      </div>
      <div className="section-wrap detail-content">
        <div className="detail-meta-row">
          <span><MapPin size={16} /> {restaurant.address}</span>
          {restaurant.phone && <a href={`tel:${restaurant.phone}`}><Phone size={15} /> {restaurant.phone}</a>}
          <span><Utensils size={15} /> {items.length} {items.length === 1 ? "dish" : "dishes"} on the menu</span>
        </div>
        <div className="menu-section-heading">
          <div>
            <p className="eyebrow"><span className="eyebrow-line" /> TAKE A LOOK</p>
            <h2>From this kitchen.</h2>
          </div>
          {items.length > 0 && (
            <div className="menu-controls-row">
              <label className="search-box menu-search">
                <Search size={16} aria-hidden="true" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search this menu"
                  aria-label="Search menu items"
                />
              </label>
              <label className="sort-select" htmlFor="restaurant-menu-sort">
                <span>Sort</span>
                <select
                  id="restaurant-menu-sort"
                  value={sortOrder}
                  onChange={(event) => setSortOrder(event.target.value as SortOrder)}
                >
                  <option value="default">Default</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
              </label>
            </div>
          )}
        </div>
        {categories.length > 1 && (
          <div className="cuisine-filters menu-category-filters categories-row" role="group" aria-label="Filter menu by category">
            {categories.map((value) => (
              <button
                key={value}
                className={`filter-chip ${category === value ? "selected" : ""}`}
                type="button"
                onClick={() => setCategory(value)}
              >
                {value}
              </button>
            ))}
          </div>
        )}
        {visibleItems.length ? (
          category === "All" && sortOrder === "default" ? (
            <div className="menu-category-groups">
              {groupedItems.map(([groupName, groupItems]) => (
                <section className="menu-category-group" key={groupName}>
                  <h3 className="menu-group-heading">
                    {groupName} <span>{groupItems.length}</span>
                  </h3>
                  <div className="menu-grid">
                    {groupItems.map((item) => (
                      <MenuItemCard key={item.id} item={item} restaurantName={restaurant.name} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="menu-grid">
              {visibleItems.map((item) => (
                <MenuItemCard key={item.id} item={item} restaurantName={restaurant.name} />
              ))}
            </div>
          )
        ) : (
          <EmptyState
            title={items.length ? "No dishes match your filter." : "The menu is taking a little breather."}
            body={items.length ? "Try clearing your search or choosing another category." : "This kitchen hasn’t listed any available dishes just yet."}
            icon={<Utensils size={22} />}
            action={
              items.length ? (
                <button className="text-action" type="button" onClick={() => { setSearch(""); setCategory("All"); }}>
                  Clear filters
                </button>
              ) : undefined
            }
          />
        )}
      </div>
    </main>
  );
}
