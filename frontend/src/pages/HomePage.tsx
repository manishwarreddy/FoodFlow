import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Clock3,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Utensils,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { RestaurantCard } from "../components/RestaurantCard";
import { MenuItemCard } from "../components/MenuItemCard";
import { FoodImage } from "../components/FoodImage";
import { EmptyState, ErrorPanel, LoadingBlock } from "../components/ui";
import { fetchAllRestaurants, fetchMenuItems, fetchPromotions } from "../lib/api";
import { formatAmount, formatDate } from "../lib/format";
import type { MenuItem, Promotion, Restaurant } from "../types";

const heroPhoto =
  "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1400&q=90";

type SortOrder = "default" | "price-asc" | "price-desc";

export function HomePage() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedCuisine, setSelectedCuisine] = useState("All kitchens");
  const [selectedCategory, setSelectedCategory] = useState("All categories");
  const [sortOrder, setSortOrder] = useState<SortOrder>("default");

  const load = async () => {
    try {
      const [restaurantData, promoData] = await Promise.all([
        fetchAllRestaurants(),
        fetchPromotions().catch(() => [] as Promotion[]),
      ]);
      setRestaurants(restaurantData);
      setPromotions(promoData);

      const menuBatches: MenuItem[][] = [];
      for (let index = 0; index < restaurantData.length; index += 6) {
        const batch = restaurantData.slice(index, index + 6);
        menuBatches.push(
          ...(await Promise.all(
            batch.map((restaurant) =>
              fetchMenuItems(restaurant.id).catch(() => [] as MenuItem[]),
            ),
          )),
        );
      }
      setDishes(menuBatches.flat());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Restaurants could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, []);
  const retry = () => {
    setLoading(true);
    setError("");
    void load();
  };

  const restaurantNames = useMemo(
    () => new Map(restaurants.map((restaurant) => [restaurant.id, restaurant.name])),
    [restaurants],
  );

  const cuisines = useMemo(
    () => ["All kitchens", ...new Set(restaurants.map((restaurant) => restaurant.cuisine).filter(Boolean))],
    [restaurants],
  );

  const categories = useMemo(
    () => ["All categories", ...new Set(dishes.map((dish) => dish.category).filter(Boolean))],
    [dishes],
  );

  const filteredRestaurants = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return restaurants.filter((restaurant) => {
      const matchesCuisine =
        selectedCuisine === "All kitchens" || restaurant.cuisine === selectedCuisine;
      const matchesSearch =
        !needle ||
        [restaurant.name, restaurant.cuisine, restaurant.address, restaurant.description]
          .some((value) => value?.toLocaleLowerCase().includes(needle));
      return matchesCuisine && matchesSearch;
    });
  }, [restaurants, search, selectedCuisine]);

  const filteredDishes = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    const list = dishes.filter((dish) => {
      const matchesCategory =
        selectedCategory === "All categories" || dish.category === selectedCategory;
      const restaurantName = restaurantNames.get(dish.restaurantId) || "";
      const matchesSearch =
        !needle ||
        [dish.name, dish.category, dish.description, restaurantName]
          .some((value) => value?.toLocaleLowerCase().includes(needle));
      return matchesCategory && matchesSearch;
    });
    if (sortOrder === "price-asc") {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortOrder === "price-desc") {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return list;
  }, [dishes, restaurantNames, search, selectedCategory, sortOrder]);

  return (
    <main>
      <section className="hero-section">
        <div className="hero-surface">
          <div className="hero-copy">
            <motion.div
              className="hero-kicker"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
            >
              <span className="kicker-mark"><Sparkles size={13} /></span>
              GOOD FOOD, CLOSER TO HOME
            </motion.div>
            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.08 }}
            >
              Find your<br />
              <span>kind of</span> delicious.
            </motion.h1>
            <motion.p
              className="hero-description"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.55, delay: 0.2 }}
            >
              Thoughtful neighborhood kitchens, dishes made with care, and the little
              joy of knowing exactly where your next favorite comes from.
            </motion.p>
            <motion.div
              className="hero-actions"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.28 }}
            >
              <a href="#restaurants" className="button button-primary button-large">
                Explore kitchens <ArrowRight size={17} />
              </a>
              <span className="hero-note"><span className="tiny-line" /> Made for real-life cravings</span>
            </motion.div>
            <div className="hero-footnote">
              <div className="hero-avatar-stack" aria-hidden="true">
                <span>F</span><span>F</span><span>F</span>
              </div>
              <span>Independent kitchens.<br /><strong>Always worth a closer look.</strong></span>
            </div>
          </div>
          <motion.div
            className="hero-visual"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.15 }}
          >
            <FoodImage src={heroPhoto} alt="A vibrant, freshly prepared meal" className="hero-photo" />
            <div className="hero-image-wash" />
            <div className="hero-photo-caption">
              <span className="caption-eyebrow">THE GOOD STUFF</span>
              <span>Gather around<br />something lovely.</span>
            </div>
            <div className="floating-note">
              <span className="floating-note-icon"><Sparkles size={17} /></span>
              <span><strong>Made with intention</strong><small>Found right in your neighborhood</small></span>
            </div>
            <div className="hero-image-index">01 <span /> 04</div>
            <div className="hero-sunburst" aria-hidden="true">F</div>
          </motion.div>
        </div>
        <a href="#restaurants" className="scroll-cue"><span>SCROLL TO TASTE</span><ArrowDown size={14} /></a>
      </section>

      <section className="discovery-section section-wrap" id="restaurants">
        <div className="section-heading-row">
          <div>
            <p className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT GOOD THING</p>
            <h2>Good things are<br className="desktop-break" /> cooking nearby.</h2>
          </div>
          <p className="section-side-note">
            A handpicked feeling, powered by the kitchens<br className="desktop-break" /> already in your neighborhood.
          </p>
        </div>
        <div className="discovery-tools">
          <label className="search-box">
            <Search size={18} aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search kitchens, cuisines, or dishes"
              aria-label="Search restaurants and dishes"
            />
            <span className="search-live">LIVE</span>
          </label>
          <div className="filter-label"><SlidersHorizontal size={16} /> FILTER BY</div>
          <div className="cuisine-filters" role="group" aria-label="Filter by cuisine">
            {cuisines.map((cuisine) => (
              <button
                className={`filter-chip ${selectedCuisine === cuisine ? "selected" : ""}`}
                type="button"
                key={cuisine}
                onClick={() => setSelectedCuisine(cuisine)}
              >
                {cuisine}
              </button>
            ))}
          </div>
        </div>
        <AnimatePresence mode="wait">
          {loading ? (
            <motion.div key="loading" className="restaurant-grid" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {[1, 2, 3].map((item) => <LoadingBlock key={item} label="Loading restaurant" />)}
            </motion.div>
          ) : error ? (
            <ErrorPanel message={error} onRetry={retry} />
          ) : filteredRestaurants.length ? (
            <motion.div
              key="restaurants"
              className="restaurant-grid"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              {filteredRestaurants.map((restaurant) => (
                <RestaurantCard restaurant={restaurant} key={restaurant.id} />
              ))}
            </motion.div>
          ) : (
            <EmptyState
              title={restaurants.length ? "Nothing on this menu yet." : "The neighborhood is getting ready."}
              body={
                restaurants.length
                  ? "Try a different cuisine or search term."
                  : "There aren’t any active restaurants to show right now. Check back soon."
              }
              action={restaurants.length ? (
                <button className="text-action" type="button" onClick={() => { setSearch(""); setSelectedCuisine("All kitchens"); }}>
                  Clear filters
                </button>
              ) : undefined}
              icon={<Clock3 size={23} />}
            />
          )}
        </AnimatePresence>
        {!loading && !error && filteredRestaurants.length > 0 && (
          <div className="discovery-foot">
            <span>{filteredRestaurants.length} {filteredRestaurants.length === 1 ? "kitchen" : "kitchens"} to explore</span>
            <span>More flavor, less fuss <span className="accent-dot">●</span></span>
          </div>
        )}
      </section>

      {!loading && !error && dishes.length > 0 && (
        <section className="section-wrap dishes-section" id="dishes">
          <div className="section-heading-row">
            <div>
              <p className="eyebrow"><span className="eyebrow-line" /> POPULAR DISHES</p>
              <h2>Fresh from the menu.</h2>
            </div>
            <label className="sort-select" htmlFor="home-dish-sort">
              <span>Sort</span>
              <select
                id="home-dish-sort"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value as SortOrder)}
              >
                <option value="default">Featured</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </label>
          </div>
          {categories.length > 1 && (
            <div className="cuisine-filters categories-row" role="group" aria-label="Filter dishes by category">
              {categories.map((category) => (
                <button
                  className={`filter-chip ${selectedCategory === category ? "selected" : ""}`}
                  type="button"
                  key={category}
                  onClick={() => setSelectedCategory(category)}
                >
                  {category}
                </button>
              ))}
            </div>
          )}
          {filteredDishes.length ? (
            <div className="menu-grid">
              {filteredDishes.slice(0, 8).map((dish) => (
                <MenuItemCard
                  key={dish.id}
                  item={dish}
                  restaurantName={restaurantNames.get(dish.restaurantId) || "FoodFlow Kitchen"}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No matching dishes."
              body="Try another search term or category filter."
              icon={<Utensils size={22} />}
              action={
                <button className="text-action" type="button" onClick={() => { setSearch(""); setSelectedCategory("All categories"); }}>
                  Reset dish filters
                </button>
              }
            />
          )}
        </section>
      )}

      <section className="section-wrap offers-section" aria-label="Active offers and promotions">
        <div className="section-heading-row">
          <div>
            <p className="eyebrow"><span className="eyebrow-line" /> LIVE PROMOTIONS</p>
            <h2>Special offers.</h2>
          </div>
          <p className="section-side-note">Validated automatically on the server at checkout.</p>
        </div>
        {promotions.length ? (
          <div className="offers-grid">
            {promotions.map((offer) => (
              <article className="offer-card" key={offer.id}>
                <span className="offer-badge">
                  <Tag size={12} />{" "}
                  {offer.discountType === "percentage"
                    ? `${offer.discountValue}% off`
                    : `${formatAmount(offer.discountValue)} off`}
                </span>
                <h3>{offer.title}</h3>
                <p>{offer.description || "Apply this promotion code during checkout."}</p>
                <div className="offer-meta">
                  {offer.code && <code className="promo-code-chip">{offer.code}</code>}
                  <small>
                    {offer.minOrderAmount > 0 ? `Min order ${formatAmount(offer.minOrderAmount)} · ` : ""}
                    {offer.restaurantName ? `${offer.restaurantName} · ` : "All kitchens · "}
                    Valid until {formatDate(offer.expiryDate)}
                  </small>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No active promotions right now."
            body="Check back soon for new offers from FoodFlow kitchens."
            icon={<Tag size={22} />}
          />
        )}
      </section>

      <section className="manifesto-section">
        <div className="manifesto-photo">
          <FoodImage
            src="https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1400&q=85"
            alt="A shared dinner table set for a meal"
            fallbackIndex={2}
          />
          <div className="manifesto-photo-tag">A LITTLE MORE LOCAL</div>
        </div>
        <div className="manifesto-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> FOOD WITH A POINT OF VIEW</p>
          <h2>Small kitchens.<br /><em>Big feeling.</em></h2>
          <p>We believe the best meals aren’t just eaten. They’re remembered. Meet the people and places making your everyday table a little more special.</p>
          <Link to="/#restaurants" className="underlined-link">Meet the kitchens <ArrowUpRight size={16} /></Link>
        </div>
      </section>

      <section className="closing-banner section-wrap">
        <div className="closing-stamp"><span>GOOD<br />FOOD<br /><b>GOOD</b><br />MOOD</span></div>
        <div>
          <p className="eyebrow">YOUR TABLE, YOUR WAY</p>
          <h2>Make room for<br /><em>one more favorite.</em></h2>
        </div>
        <a href="#restaurants" className="button button-dark">Start exploring <ArrowRight size={16} /></a>
      </section>
    </main>
  );
}
