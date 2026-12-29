import { AlertCircle, ArrowLeft, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FoodImage } from "../components/FoodImage";
import { Button, EmptyState } from "../components/ui";
import { ApiError, apiRequest } from "../lib/api";
import { useCart } from "../lib/useCart";
import { formatAmount } from "../lib/format";
import type { MenuItem } from "../types";

export function CartPage() {
  const { lines, subtotal, itemCount, setQuantity, removeItem, clearCart } = useCart();
  const [unavailableIds, setUnavailableIds] = useState<string[]>([]);

  useEffect(() => {
    if (!lines.length) {
      return;
    }

    let cancelled = false;
    const validate = async () => {
      const checks = await Promise.all(
        lines.map(async (line) => {
          try {
            const result = await apiRequest<{ menuItem: MenuItem }>(
              `/menu/${encodeURIComponent(line.item.id)}`,
            );
            return result.menuItem.isAvailable ? null : line.item.id;
          } catch (error) {
            if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
              return line.item.id;
            }
            return null;
          }
        }),
      );
      if (!cancelled) {
        setUnavailableIds(checks.filter((id): id is string => Boolean(id)));
      }
    };

    void validate();
    return () => {
      cancelled = true;
    };
  }, [lines]);

  const activeUnavailableIds = lines.length ? unavailableIds : [];
  const unavailableSet = new Set(activeUnavailableIds);

  return (
    <main className="section-wrap cart-page">
      <Link className="back-link" to="/"><ArrowLeft size={16} /> Back to discovery</Link>
      <div className="cart-heading">
        <div><p className="eyebrow"><span className="eyebrow-line" /> A LITTLE SOMETHING GOOD</p><h1>Your bag<span className="accent-period">.</span></h1></div>
        {itemCount > 0 && <button className="text-action" type="button" onClick={clearCart}>Clear bag</button>}
      </div>
      {activeUnavailableIds.length > 0 && (
        <div className="form-error cart-warning" role="alert">
          <AlertCircle size={16} />
          <span>
            {activeUnavailableIds.length === 1
              ? "1 item in your bag is no longer available. Remove it before proceeding."
              : `${activeUnavailableIds.length} items in your bag are no longer available. Remove them before proceeding.`}
          </span>
        </div>
      )}
      {!lines.length ? (
        <EmptyState
          title="Your bag is waiting for a favorite."
          body="Take a look around the neighborhood and add something that sounds good."
          icon={<ShoppingBag size={24} />}
          action={<Link className="button button-primary" to="/">Explore kitchens</Link>}
        />
      ) : (
        <div className="cart-layout">
          <div className="cart-lines">
            <div className="cart-restaurant-label">
              <span className="restaurant-avatar">{lines[0].restaurantName.slice(0, 1)}</span>
              <div><small>FROM ONE KITCHEN</small><strong>{lines[0].restaurantName}</strong></div>
              <span className="line-count">{itemCount} items</span>
            </div>
            {lines.map((line) => {
              const isUnavailable = unavailableSet.has(line.item.id);
              return (
                <article className={`cart-line ${isUnavailable ? "cart-line-unavailable" : ""}`} key={line.item.id}>
                  <FoodImage src={line.item.image} alt={line.item.name} fallbackIndex={1} />
                  <div className="cart-line-content">
                    <span className="menu-category">{line.item.category}</span>
                    <h3>{line.item.name}</h3>
                    <span className="cart-line-price">
                      {formatAmount(line.item.price)}
                      {isUnavailable && <strong className="cart-unavailable-tag"> · Unavailable</strong>}
                    </span>
                  </div>
                  <div className="quantity-control" aria-label={`Quantity for ${line.item.name}`}>
                    <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity(line.item.id, line.quantity - 1)}><Minus size={14} /></button>
                    <span>{line.quantity}</span>
                    <button type="button" aria-label="Increase quantity" disabled={isUnavailable} onClick={() => setQuantity(line.item.id, line.quantity + 1)}><Plus size={14} /></button>
                  </div>
                  <strong className="line-total">{formatAmount(line.item.price * line.quantity)}</strong>
                  <button className="remove-line" type="button" aria-label={`Remove ${line.item.name}`} onClick={() => removeItem(line.item.id)}><Trash2 size={16} /></button>
                </article>
              );
            })}
            <p className="cart-note">Your bag is saved in your browser. Live availability is checked when you open this page.</p>
          </div>
          <aside className="cart-summary">
            <p className="eyebrow">ORDER SUMMARY</p>
            <div className="summary-line"><span>Items ({itemCount})</span><strong>{formatAmount(subtotal)}</strong></div>
            <div className="summary-line"><span>Delivery</span><span className="not-calculated">Calculated at checkout</span></div>
            <div className="summary-total"><span>Subtotal</span><strong>{formatAmount(subtotal)}</strong></div>
            {activeUnavailableIds.length > 0 ? (
              <Button type="button" disabled className="checkout-button">Remove unavailable items</Button>
            ) : (
              <Link className="button button-primary checkout-button" to="/checkout">
                Proceed to checkout
              </Link>
            )}
            <p className="checkout-note">Prices are in INR. Final totals and promotion codes are verified on the server when you place your order. Cash on Delivery is available.</p>
            <Link to="/" className="underlined-link"><ArrowLeft size={15} /> Keep exploring</Link>
          </aside>
        </div>
      )}
    </main>
  );
}
