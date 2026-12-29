import { ArrowUpRight, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import type { Restaurant } from "../types";
import { FoodImage } from "./FoodImage";

function imageSeed(value: string) {
  return [...value].reduce((sum, character) => sum + character.charCodeAt(0), 0);
}

export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  return (
    <Link to={`/restaurants/${restaurant.id}`} className="restaurant-card">
      <div className="restaurant-card-image">
        <FoodImage
          src={restaurant.image}
          alt={`${restaurant.name} cuisine`}
          fallbackIndex={imageSeed(restaurant.name)}
        />
        <span className="image-arrow" aria-hidden="true">
          <ArrowUpRight size={17} />
        </span>
      </div>
      <div className="restaurant-card-body">
        <div className="restaurant-card-heading">
          <h3>{restaurant.name}</h3>
          <span className="rating-pill">Local pick</span>
        </div>
        <p>{restaurant.description || `${restaurant.cuisine} made with care.`}</p>
        <div className="restaurant-card-meta">
          <span className="cuisine-label">{restaurant.cuisine}</span>
          <span className="restaurant-address">
            <MapPin size={13} aria-hidden="true" />
            {restaurant.address}
          </span>
        </div>
      </div>
    </Link>
  );
}
