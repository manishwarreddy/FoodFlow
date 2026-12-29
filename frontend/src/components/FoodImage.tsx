import { useState } from "react";
import { imageUrl } from "../lib/api";

const foodPhotos = [
  "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85",
];

function foodPhoto(index = 0) {
  return foodPhotos[Math.abs(index) % foodPhotos.length];
}

export function FoodImage({
  src,
  alt,
  className = "",
  fallbackIndex = 0,
  fallbackLabel = "A delicious meal",
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackIndex?: number;
  fallbackLabel?: string;
}) {
  const [failed, setFailed] = useState(false);
  const fallback = foodPhoto(fallbackIndex);
  const source = !failed && src ? imageUrl(src) : fallback;

  return (
    <div className={`food-image ${className}`}>
      <img
        src={source}
        alt={alt || fallbackLabel}
        loading="lazy"
        onError={() => {
          if (source !== fallback) setFailed(true);
        }}
      />
    </div>
  );
}
