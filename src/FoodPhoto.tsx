import { useState } from "react"
import { UtensilsCrossed } from "lucide-react"
import type { FoodItem } from "./menu"

export default function FoodPhoto({ item, className = "", decorative = false, eager = false }: {
  item?: Pick<FoodItem, "name" | "image" | "imageTile">
  className?: string
  decorative?: boolean
  eager?: boolean
}) {
  const [failed, setFailed] = useState("")
  const tile = Math.max(0, Math.min(3, item?.imageTile ?? 0))
  const available = item?.image && item.image !== failed
  return <span className={`food-photo ${className}`} role={decorative ? undefined : "img"}
    aria-label={decorative ? undefined : `${item?.name || "Food"}: representative sample photo`}
    aria-hidden={decorative || undefined}>
    {available ? <img src={item.image} alt="" aria-hidden="true" loading={eager ? "eager" : "lazy"} decoding="async"
      className="food-photo-sheet" onError={() => setFailed(item.image!)}
      style={{ left: `${-(tile % 2) * 100}%`, transform: `translateY(${tile < 2 ? -25 : -75}%)` }} />
      : <span className="food-photo-fallback"><UtensilsCrossed size={24} /><small>Photo unavailable</small></span>}
  </span>
}
