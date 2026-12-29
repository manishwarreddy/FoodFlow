import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { MenuItem } from "../types";
import { useToast } from "./useToast";
import { CartContext, type CartLine } from "./CartContextBase";

function readCart(): CartLine[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem("foodflow.cart") || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (line): line is CartLine =>
        Boolean(
          line &&
            typeof line === "object" &&
            "item" in line &&
            line.item &&
            typeof line.item.id === "string" &&
            typeof line.restaurantId === "string" &&
            typeof line.restaurantName === "string" &&
            Number.isInteger(line.quantity) &&
            line.quantity > 0,
        ),
    );
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(readCart);
  const { notify } = useToast();

  useEffect(() => {
    try {
      localStorage.setItem("foodflow.cart", JSON.stringify(lines));
    } catch {
      notify("Your bag could not be saved in this browser.", "error");
    }
  }, [lines, notify]);

  const addItem = useCallback(
    (item: MenuItem, restaurantName: string) => {
      if (lines[0] && lines[0].restaurantId !== item.restaurantId) {
        notify("Your bag is for one kitchen at a time. Clear it to switch restaurants.", "info");
        return;
      }
      setLines((current) => {
        const existing = current.find((line) => line.item.id === item.id);
        if (existing) {
          return current.map((line) =>
            line.item.id === item.id ? { ...line, quantity: line.quantity + 1 } : line,
          );
        }
        return [
          ...current,
          {
            item,
            restaurantId: item.restaurantId,
            restaurantName,
            quantity: 1,
          },
        ];
      });
      notify(`${item.name} added to your bag.`);
    },
    [lines, notify],
  );

  const setQuantity = useCallback((itemId: string, quantity: number) => {
    setLines((current) =>
      quantity <= 0
        ? current.filter((line) => line.item.id !== itemId)
        : current.map((line) =>
            line.item.id === itemId ? { ...line, quantity: Math.min(quantity, 99) } : line,
          ),
    );
  }, []);

  const removeItem = useCallback(
    (itemId: string) => setQuantity(itemId, 0),
    [setQuantity],
  );
  const clearCart = useCallback(() => setLines([]), []);

  const value = useMemo(
    () => ({
      lines,
      itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
      subtotal: lines.reduce((sum, line) => sum + line.item.price * line.quantity, 0),
      addItem,
      setQuantity,
      removeItem,
      clearCart,
    }),
    [lines, addItem, setQuantity, removeItem, clearCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
