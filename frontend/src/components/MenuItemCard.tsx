import { Plus } from "lucide-react";
import type { MenuItem } from "../types";
import { useCart } from "../lib/useCart";
import { formatAmount } from "../lib/format";
import { FoodImage } from "./FoodImage";

export function MenuItemCard({
  item,
  restaurantName,
  management = false,
  onEdit,
  onDelete,
}: {
  item: MenuItem;
  restaurantName: string;
  management?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { addItem } = useCart();
  const fallbackIndex = [...item.name].reduce((sum, character) => sum + character.charCodeAt(0), 0);

  return (
    <article className={`menu-item-card ${management ? "management-item" : ""}`}>
      <div className="menu-item-photo">
        <FoodImage
          src={item.image}
          alt={item.name}
          fallbackIndex={fallbackIndex}
        />
        {!item.isAvailable && <span className="availability-badge">Unavailable</span>}
      </div>
      <div className="menu-item-info">
        <div className="menu-item-top">
          <span className="menu-category">{item.category}</span>
          <strong className="menu-price">{formatAmount(item.price)}</strong>
        </div>
        <h3>{item.name}</h3>
        <p>{item.description || "Made fresh in the kitchen."}</p>
        {management ? (
          <div className="management-actions">
            <button className="text-action" type="button" onClick={onEdit}>Edit item</button>
            <button className="text-action danger-text" type="button" onClick={onDelete}>Delete</button>
          </div>
        ) : (
          <button
            className="add-to-bag"
            type="button"
            aria-label={`Add ${item.name} to bag`}
            disabled={!item.isAvailable}
            onClick={() => addItem(item, restaurantName)}
          >
            <Plus size={16} />
            Add
          </button>
        )}
      </div>
    </article>
  );
}
