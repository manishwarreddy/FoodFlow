import { Plus, Tag } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Modal } from "../components/Modal";
import { Button, EmptyState, ErrorPanel, Field, LoadingBlock, PageTitle, SelectField, TextAreaField } from "../components/ui";
import { apiRequest, fetchAllRestaurants, fetchPromotions } from "../lib/api";
import { formatAmount, formatDate } from "../lib/format";
import { useToast } from "../lib/useToast";
import type { Promotion, Restaurant } from "../types";

function toDateInput(value?: string) {
  if (!value) return "";
  return new Date(value).toISOString().slice(0, 10);
}

function PromotionEditor({
  promotion,
  restaurants,
  onClose,
  onSaved,
}: {
  promotion: Promotion | null;
  restaurants: Restaurant[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(promotion?.title || "");
  const [description, setDescription] = useState(promotion?.description || "");
  const [code, setCode] = useState(promotion?.code || "");
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">(promotion?.discountType || "percentage");
  const [discountValue, setDiscountValue] = useState(promotion ? String(promotion.discountValue) : "10");
  const [minOrderAmount, setMinOrderAmount] = useState(promotion ? String(promotion.minOrderAmount) : "0");
  const [maxDiscount, setMaxDiscount] = useState(promotion?.maxDiscount != null ? String(promotion.maxDiscount) : "");
  const [startDate, setStartDate] = useState(
    () => toDateInput(promotion?.startDate) || new Date().toISOString().slice(0, 10),
  );
  const [expiryDate, setExpiryDate] = useState(
    () =>
      toDateInput(promotion?.expiryDate) ||
      new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
  const [restaurantId, setRestaurantId] = useState(promotion?.restaurantId || "");
  const [isActive, setIsActive] = useState(promotion ? promotion.isActive : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        code: code.trim() ? code.trim().toUpperCase() : null,
        discountType,
        discountValue: Number(discountValue),
        minOrderAmount: Number(minOrderAmount) || 0,
        maxDiscount: maxDiscount.trim() ? Number(maxDiscount) : null,
        startDate: new Date(`${startDate}T00:00:00Z`).toISOString(),
        expiryDate: new Date(`${expiryDate}T23:59:59Z`).toISOString(),
        restaurantId: restaurantId || null,
        isActive,
      };
      await apiRequest(promotion ? `/promotions/${promotion.id}` : "/promotions", {
        method: promotion ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save promotion.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open title={promotion ? "Edit promotion" : "Create promotion"} onClose={onClose} wide>
      <form className="editor-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="form-grid">
          <Field id="promo-title" label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
          <Field id="promo-code" label="Promo code (optional)" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={40} placeholder="e.g. WELCOME20" />
          <SelectField id="promo-type" label="Discount type" value={discountType} onChange={(e) => setDiscountType(e.target.value as "percentage" | "fixed")}>
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Fixed amount (INR)</option>
          </SelectField>
          <Field id="promo-value" label="Discount value" type="number" min="0.01" step="0.01" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} required />
          <Field id="promo-min" label="Minimum order (INR)" type="number" min="0" step="0.01" value={minOrderAmount} onChange={(e) => setMinOrderAmount(e.target.value)} />
          <Field id="promo-max" label="Max discount cap (INR, optional)" type="number" min="0" step="0.01" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
          <Field id="promo-start" label="Start date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
          <Field id="promo-expiry" label="Expiry date" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} required />
          <SelectField id="promo-restaurant" label="Restaurant scope" value={restaurantId} onChange={(e) => setRestaurantId(e.target.value)}>
            <option value="">All active restaurants</option>
            {restaurants.map((restaurant) => (
              <option key={restaurant.id} value={restaurant.id}>{restaurant.name}</option>
            ))}
          </SelectField>
          <label className="toggle-field">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            <span><strong>Active</strong><small>Only active, non-expired promotions can be applied.</small></span>
          </label>
        </div>
        <TextAreaField id="promo-description" label="Description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={600} />
        <div className="modal-actions">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : promotion ? "Save changes" : "Create promotion"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function PromotionsAdminPage() {
  const { notify } = useToast();
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Promotion | null | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const [promoData, restData] = await Promise.all([
        fetchPromotions({ includeAll: true }),
        fetchAllRestaurants({ includeInactive: true }),
      ]);
      setPromotions(promoData);
      setRestaurants(restData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load promotions.");
    } finally {
      setLoading(false);
    }
  }, []);

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const remove = async (promotion: Promotion) => {
    if (!window.confirm(`Delete promotion "${promotion.title}"?`)) return;
    try {
      await apiRequest(`/promotions/${promotion.id}`, { method: "DELETE" });
      setPromotions((current) => current.filter((p) => p.id !== promotion.id));
      notify("Promotion deleted.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete promotion.", "error");
    }
  };

  return (
    <div className="dashboard-page">
      <PageTitle
        eyebrow="PROMOTIONS"
        title="Offers and codes."
        description="Manage server-validated promotional discounts in INR."
        action={<Button onClick={() => setEditing(null)}><Plus size={16} /> New promotion</Button>}
      />
      {loading ? (
        <LoadingBlock label="Loading promotions" />
      ) : error ? (
        <ErrorPanel message={error} onRetry={() => { setLoading(true); setError(""); void load(); }} />
      ) : promotions.length ? (
        <div className="offers-grid">
          {promotions.map((promo) => {
            const isExpired = new Date(promo.expiryDate) < new Date();
            return (
              <article className="offer-card" key={promo.id}>
                <div className="management-title-line">
                  <span className="offer-badge">
                    <Tag size={12} />{" "}
                    {promo.discountType === "percentage"
                      ? `${promo.discountValue}% off`
                      : `${formatAmount(promo.discountValue)} off`}
                  </span>
                  <span className={`status-pill ${promo.isActive && !isExpired ? "status-active" : "status-inactive"}`}>
                    <span /> {isExpired ? "Expired" : promo.isActive ? "Active" : "Inactive"}
                  </span>
                </div>
                <h3>{promo.title}</h3>
                <p>{promo.description || "No description provided."}</p>
                {promo.code && <code className="promo-code-chip">{promo.code}</code>}
                <small>
                  Min {formatAmount(promo.minOrderAmount)}
                  {promo.maxDiscount != null ? ` · Max ${formatAmount(promo.maxDiscount)}` : ""}
                  {" · "}{promo.restaurantName || "All restaurants"}
                </small>
                <small>{formatDate(promo.startDate)} → {formatDate(promo.expiryDate)}</small>
                <div className="management-actions">
                  <button className="text-action" type="button" onClick={() => setEditing(promo)}>Edit</button>
                  <button className="text-action danger-text" type="button" onClick={() => void remove(promo)}>Delete</button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No promotions created yet."
          body="Create a discount code to offer verified savings at checkout."
          icon={<Tag size={22} />}
          action={<Button onClick={() => setEditing(null)}><Plus size={15} /> New promotion</Button>}
        />
      )}
      {editing !== undefined && (
        <PromotionEditor
          promotion={editing}
          restaurants={restaurants}
          onClose={() => setEditing(undefined)}
          onSaved={async () => { await load(); notify("Promotion saved."); }}
        />
      )}
    </div>
  );
}
