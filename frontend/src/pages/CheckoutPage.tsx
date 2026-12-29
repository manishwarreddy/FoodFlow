import { ArrowLeft, CheckCircle2, ShoppingBag, Tag } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, EmptyState, Field, PageTitle, TextAreaField } from "../components/ui";
import { createOrder, validatePromoCode } from "../lib/api";
import { useAuth } from "../lib/useAuth";
import { useCart } from "../lib/useCart";
import { formatAmount } from "../lib/format";
import { useToast } from "../lib/useToast";

export function CheckoutPage() {
  const { user } = useAuth();
  const { lines, subtotal, itemCount, clearCart } = useCart();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [instructions, setInstructions] = useState("");
  const [contactName, setContactName] = useState(user?.name || "");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState(user?.email || "");

  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    title: string;
    discountAmount: number;
    totalAmount: number;
  } | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!lines.length) {
    return (
      <main className="section-wrap cart-page">
        <EmptyState
          title="Your bag is empty."
          body="Add a few dishes from a neighborhood kitchen before heading to checkout."
          icon={<ShoppingBag size={24} />}
          action={<Link className="button button-primary" to="/">Explore kitchens</Link>}
        />
      </main>
    );
  }

  const restaurantId = lines[0].restaurantId;
  const restaurantName = lines[0].restaurantName;
  const estimatedTotal = appliedPromo ? appliedPromo.totalAmount : subtotal;

  const applyPromo = async () => {
    const trimmed = promoInput.trim().toUpperCase();
    if (!trimmed) return;
    setPromoBusy(true);
    setPromoError("");
    try {
      const result = await validatePromoCode({
        code: trimmed,
        restaurantId,
        subtotalAmount: subtotal,
      });
      setAppliedPromo({
        code: result.promotion.code || trimmed,
        title: result.promotion.title,
        discountAmount: result.discountAmount,
        totalAmount: result.totalAmount,
      });
      notify(`Promotion ${trimmed} applied.`);
    } catch (err) {
      setAppliedPromo(null);
      setPromoError(err instanceof Error ? err.message : "Could not apply promotion code.");
    } finally {
      setPromoBusy(false);
    }
  };

  const removePromo = () => {
    setAppliedPromo(null);
    setPromoInput("");
    setPromoError("");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const result = await createOrder({
        restaurantId,
        items: lines.map((line) => ({
          menuItemId: line.item.id,
          quantity: line.quantity,
        })),
        deliveryAddress: {
          street: street.trim(),
          city: city.trim(),
          state: stateName.trim(),
          postalCode: postalCode.trim(),
          instructions: instructions.trim(),
        },
        contact: {
          name: contactName.trim(),
          phone: phone.trim(),
          email: email.trim(),
        },
        paymentMethod: "Cash on Delivery",
        promoCode: appliedPromo?.code || undefined,
      });
      clearCart();
      notify("Order placed successfully.");
      navigate(`/orders/${result.order.id}?placed=1`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to place your order.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="section-wrap cart-page">
      <Link className="back-link" to="/cart"><ArrowLeft size={16} /> Back to bag</Link>
      <PageTitle
        eyebrow="CHECKOUT"
        title="Almost at your table."
        description={`Ordering from ${restaurantName}. Prices are in INR and verified on the server.`}
      />
      {error && <div className="form-error" role="alert">{error}</div>}
      <form className="cart-layout" onSubmit={handleSubmit}>
        <div className="checkout-form-stack">
          <section className="profile-form-card">
            <div className="form-card-heading">
              <span className="eyebrow">DELIVERY DETAILS</span>
              <h2>Where should we deliver?</h2>
            </div>
            <div className="editor-form">
              <Field id="checkout-street" label="Street address" value={street} onChange={(e) => setStreet(e.target.value)} maxLength={200} required />
              <div className="form-grid">
                <Field id="checkout-city" label="City" value={city} onChange={(e) => setCity(e.target.value)} maxLength={100} required />
                <Field id="checkout-state" label="State" value={stateName} onChange={(e) => setStateName(e.target.value)} maxLength={100} />
                <Field id="checkout-postal" label="Postal code" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} maxLength={20} required />
              </div>
              <TextAreaField id="checkout-instructions" label="Delivery instructions (optional)" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={300} />
            </div>
          </section>

          <section className="profile-form-card">
            <div className="form-card-heading">
              <span className="eyebrow">CONTACT INFORMATION</span>
              <h2>Who is receiving this order?</h2>
            </div>
            <div className="editor-form">
              <div className="form-grid">
                <Field id="checkout-name" label="Full name" value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={100} required />
                <Field id="checkout-phone" label="Phone number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={32} required />
              </div>
              <Field id="checkout-email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
            </div>
          </section>

          <section className="profile-form-card">
            <div className="form-card-heading">
              <span className="eyebrow">PAYMENT METHOD</span>
              <h2>Cash on Delivery</h2>
              <p>Pay when your order arrives. Online payment is not yet integrated.</p>
            </div>
            <label className="toggle-field checkout-payment-box">
              <input type="radio" name="paymentMethod" checked readOnly />
              <span>
                <strong>Cash on Delivery (INR)</strong>
                <small>No card details are collected or stored by FoodFlow.</small>
              </span>
            </label>
          </section>
        </div>

        <aside className="cart-summary">
          <p className="eyebrow">ORDER SUMMARY</p>
          <div className="checkout-items-list">
            {lines.map((line) => (
              <div className="summary-line" key={line.item.id}>
                <span>{line.quantity} × {line.item.name}</span>
                <strong>{formatAmount(line.item.price * line.quantity)}</strong>
              </div>
            ))}
          </div>

          <div className="promo-box">
            <label className="field" htmlFor="promo-code-input">
              <span>Promotion code</span>
              <div className="promo-input-row">
                <input
                  id="promo-code-input"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  placeholder="Enter code"
                  disabled={Boolean(appliedPromo)}
                />
                {appliedPromo ? (
                  <Button type="button" variant="secondary" onClick={removePromo}>Remove</Button>
                ) : (
                  <Button type="button" variant="secondary" disabled={promoBusy || !promoInput.trim()} onClick={applyPromo}>
                    <Tag size={14} /> {promoBusy ? "Checking" : "Apply"}
                  </Button>
                )}
              </div>
            </label>
            {promoError && <small className="upload-error" role="alert">{promoError}</small>}
            {appliedPromo && (
              <small className="promo-applied-note">
                <CheckCircle2 size={13} /> {appliedPromo.title} ({appliedPromo.code}) applied
              </small>
            )}
          </div>

          <div className="summary-line"><span>Items ({itemCount})</span><strong>{formatAmount(subtotal)}</strong></div>
          {appliedPromo && (
            <div className="summary-line promo-discount-line">
              <span>Discount ({appliedPromo.code})</span>
              <strong>-{formatAmount(appliedPromo.discountAmount)}</strong>
            </div>
          )}
          <div className="summary-total"><span>Total (INR)</span><strong>{formatAmount(estimatedTotal)}</strong></div>
          <Button type="submit" className="checkout-button" disabled={submitting}>
            {submitting ? "Placing order…" : "Place order"}
          </Button>
          <p className="checkout-note">Final prices and promotions are recalculated strictly from the database when your order is created.</p>
        </aside>
      </form>
    </main>
  );
}
