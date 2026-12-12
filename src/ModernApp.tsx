import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  Heart,
  LoaderCircle,
  Minus,
  Plus,
  ReceiptText,
  Search,
  ShoppingBag,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react"
import {
  api,
  ApiError,
  paymentSummary,
  pickupWindowLabel,
  seatingLabels,
  orderStores,
  type PaymentMethod,
  MAX_DISTINCT_ITEMS,
  money,
  statusLabel,
  type FoodStore,
  type CartLine,
  type FoodItem,
  type Order,
  type PickupSlot,
  type PickupWindow,
  type SeatingStatus,
  type StudentSession,
  type IdCustomer,
} from "./menu"
import { secureReference } from "./order-reference"
import Staff from "./Staff"
import FoodPhoto from "./FoodPhoto"
import { printReceipt } from "./Receipt"
import OrderStores from './OrderStores'
import DemoQr from './DemoQr'

type Receipt = {
  order: Order
  token: string
}
type ConfirmedAction =
  | {
      kind: "added"
      itemName: string
      storeName: string
      qty: number
      total: number
    }
  | {
      kind: "ordered"
      orderId: string
      pickupNumber?: string
      pickupSlot?: PickupWindow
      customerName: string
      total: number
    }
  | {
      kind: "cancelled"
      orderId: string
    }
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback
  } catch {
    return fallback
  }
}
function initialCart(): CartLine[] {
  const value = read<unknown>("lian.cart.v2", [])
  if (!Array.isArray(value)) return []
  const ids = new Set<string>()
  return value.filter((line): line is CartLine => {
    if (
      !line ||
      typeof line.id !== "string" ||
      ids.has(line.id) ||
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 20
    )
      return false
    ids.add(line.id)
    return true
  })
}
function initialReceipts(key: string): Receipt[] {
  const value = read<unknown>(key, [])
  return Array.isArray(value)
    ? value.filter(
        (entry) =>
          entry?.order?.id &&
          typeof entry.token === "string" &&
          Array.isArray(entry.order.items),
      )
    : []
}
function initialDraft(key: string) {
  const value = read<Record<string, unknown> | null>(key, null)
  return {
    name: typeof value?.name === "string" ? value.name.slice(0, 80) : "",
    notes: typeof value?.notes === "string" ? value.notes.slice(0, 300) : "",
    type: value?.type === "dine-in" ? "dine-in" as const : "takeout" as const,
    customerType: value?.customerType === "teacher" ? "teacher" as const : "guest" as const,
    paymentMethod: value?.paymentMethod === "gcash" ? "gcash" as const : "cash" as const,
    pickupStart: typeof value?.pickupStart === "string" ? value.pickupStart : "",
    retryKey: typeof value?.retryKey === "string" && /^[a-f0-9]{64}$/.test(value.retryKey)
      ? value.retryKey : secureReference(),
    requestId:
      typeof value?.retryKey === "string" && /^[a-f0-9]{64}$/.test(value.retryKey) &&
      typeof value?.requestId === "string" &&
      /^[a-zA-Z0-9-]{16,80}$/.test(value.requestId)
        ? value.requestId
        : secureReference(),
  }
}
export default function ModernApp({ student, idCustomer, onIdSignIn, onStudentExpired, studentControls }: {
  student: StudentSession | null
  idCustomer: IdCustomer | null
  onIdSignIn: (role: IdCustomer) => void
  onStudentExpired: () => void
  studentControls: ReactNode
}) {
  const receiptsKey = student ? `lian.student.${student.student.srCode}.receipts.v1` : "lian.receipts.v2"
  const draftKey = student ? `lian.student.${student.student.srCode}.checkout.v1` : "lian.checkout.v2"
  const [draft] = useState(() => initialDraft(draftKey))
  const [page, setPage] =
    useState<"menu" | "cart" | "checkout" | "orders" | "staff">("menu")
  const [menu, setMenu] = useState<FoodItem[]>([])
  const [stores, setStores] = useState<FoodStore[]>([])
  const [seatingStatus, setSeatingStatus] = useState<SeatingStatus | null>(null)
  const [pickupSlots, setPickupSlots] = useState<PickupSlot[]>([])
  const [pickupStart, setPickupStart] = useState(draft.pickupStart)
  const [selectedStores, setSelectedStores] = useState<string[]>([])
  const [visibleCount, setVisibleCount] = useState(8)
  const [loading, setLoading] = useState(true)
  const [menuError, setMenuError] = useState("")
  const [cart, setCart] = useState<CartLine[]>(initialCart)
  const [favorites, setFavorites] = useState<string[]>(() => {
    const value = read<unknown>("lian.favorites.v2", [])
    return Array.isArray(value)
      ? value.filter((id) => typeof id === "string")
      : []
  })
  const [receipts, setReceipts] = useState<Receipt[]>(() => initialReceipts(receiptsKey).map(receipt => ({ ...receipt, token: student?.token || receipt.token })))
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("All")
  const [savedOnly, setSavedOnly] = useState(false)
  const [sort, setSort] = useState("default")
  const [detail, setDetail] = useState<FoodItem | null>(null)
  const [confirmItem, setConfirmItem] = useState<{
    item: FoodItem
    qty: number
  } | null>(null)
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [confirmedAction, setConfirmedAction] =
    useState<ConfirmedAction | null>(null)
  const [name, setName] = useState(draft.name || (student ? `SR ${student.student.srCode}` : ""))
  const [customerType, setCustomerType] = useState<"teacher" | "guest">(draft.customerType)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(draft.paymentMethod)
  const [autoPrint, setAutoPrint] = useState(() => read<unknown>("lian.autoPrint.v1", true) !== false)
  const [type, setType] = useState<"takeout" | "dine-in">(draft.type)
  const [notes, setNotes] = useState(draft.notes)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [storageError, setStorageError] = useState("")
  const requestId = useRef(draft.requestId)
  const retryKey = useRef(draft.retryKey)
  const previousIdCustomer = useRef(idCustomer)
  useEffect(() => {
    if (previousIdCustomer.current === idCustomer) return
    previousIdCustomer.current = idCustomer
    requestId.current = secureReference()
    retryKey.current = secureReference()
  }, [idCustomer])
  const submitting = useRef(false)
  const detailRef = useRef<HTMLDialogElement>(null)
  const confirmRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLDialogElement>(null)
  const confirmedRef = useRef<HTMLDialogElement>(null)
  const scrollToMenuRef = useRef(false)
  const ignoreScrollLoadUntil = useRef(0)
  const gridEndRef = useRef<HTMLDivElement>(null)

  async function loadMenu() {
    setMenuError("")
    try {
      const result = await api<{
        items: FoodItem[], stores: FoodStore[],
        seatingStatus: SeatingStatus | null, pickupSlots: PickupSlot[],
      }>("/menu")
      setMenu(result.items)
      setStores(result.stores)
      setSeatingStatus(result.seatingStatus ?? null)
      setPickupSlots(result.pickupSlots ?? [])
    } catch (err) {
      setMenuError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    void loadMenu()
    const timer = setInterval(() => void loadMenu(), 15000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    try {
      // Student sessions belong in sessionStorage, never in persistent receipt caches.
      localStorage.setItem(receiptsKey, JSON.stringify(student ? receipts.map(({ order }) => ({ order, token: "" })) : receipts))
      localStorage.setItem("lian.cart.v2", JSON.stringify(cart))
      localStorage.setItem("lian.favorites.v2", JSON.stringify(favorites))
      localStorage.setItem(
        draftKey,
        JSON.stringify({ name, type, notes, customerType, paymentMethod, pickupStart, requestId: requestId.current, retryKey: retryKey.current }),
      )
      localStorage.setItem("lian.autoPrint.v1",JSON.stringify(autoPrint))
      setStorageError("")
    } catch {
      setStorageError(
        "Your browser could not save your cart or order history. Keep this page open.",
      )
    }
  }, [cart, favorites, receipts, name, type, notes, customerType, idCustomer, paymentMethod, autoPrint, pickupStart, receiptsKey, draftKey])
  useEffect(() => {
    setError("")
    if (page === "menu" && scrollToMenuRef.current) {
      scrollToMenuRef.current = false
      ignoreScrollLoadUntil.current = Date.now() + 300
      requestAnimationFrame(() => {
        document.getElementById("menu")?.scrollIntoView({ behavior: "auto" })
      })
      return
    }
    window.scrollTo({ top: 0 })
  }, [page])
  useEffect(() => {
    if (detail) detailRef.current?.showModal()
    else if (detailRef.current?.open) detailRef.current.close()
  }, [detail])
  useEffect(() => {
    if (confirmItem) confirmRef.current?.showModal()
    else if (confirmRef.current?.open) confirmRef.current.close()
  }, [confirmItem])
  useEffect(() => {
    if (cancelTarget) cancelRef.current?.showModal()
    else if (cancelRef.current?.open) cancelRef.current.close()
  }, [cancelTarget])
  useEffect(() => {
    if (confirmedAction) confirmedRef.current?.showModal()
    else if (confirmedRef.current?.open) confirmedRef.current.close()
  }, [confirmedAction])
  useEffect(() => {
    if (page !== "orders") return
    let active = true
    async function update() {
      if (student) {
        try {
          const result = await api<{ orders: Order[] }>("/student/orders", { headers: { Authorization: `Bearer ${student.token}` } })
          if (active) { setReceipts(result.orders.map(order => ({ order, token: student.token }))); setError("") }
        } catch (err) {
          if (active) {
            if (err instanceof ApiError && err.status === 401) onStudentExpired()
            else setError((err as Error).message)
          }
        }
        return
      }
      const updated = await Promise.allSettled(
        receipts.map(async (receipt) => {
          const result = await api<{ order: Order }>(
            `/orders/${receipt.order.id}`,
            { headers: { Authorization: `Bearer ${receipt.token}` } },
          )
          return { ...receipt, order: result.order }
        }),
      )
      if (!active) return
      const failed = updated.find((result) => result.status === "rejected")
      setError(failed?.status === "rejected" ? failed.reason.message : "")
      setReceipts((current) =>
        current.map((receipt) => {
          const result = updated.find(
            (entry) =>
              entry.status === "fulfilled" &&
              entry.value.order.id === receipt.order.id,
          )
          return result?.status === "fulfilled" ? result.value : receipt
        }),
      )
    }
    void update()
    const timer = setInterval(() => void update(), 5000)
    return () => {
      active = false
      clearInterval(timer)
    }
    // Refresh this snapshot while the order screen is open.
  }, [page, receipts.length])

  const categories = [
    "All",
    ...new Set(
      menu
        .filter(
          (item) =>
            selectedStores.length === 0 ||
            selectedStores.includes(item.storeId),
        )
        .map((item) => item.category),
    ),
  ]
  const storeName = (storeId?: string) =>
    stores.find((store) => store.id === storeId)?.name || "Cafeteria counter"
  const selectedStoreObjects = stores.filter((store) =>
    selectedStores.includes(store.id),
  )
  function toggleStore(id: string) {
    setSelectedStores((current) => {
      const next = current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id]
      return next
    })
  }
  function selectSingleStore(id: string) {
    setSelectedStores([id])
    setCategory("All")
  }
  function selectAllStores() {
    setSelectedStores([])
    setCategory("All")
  }
  function goToMenuSection() {
    scrollToMenuRef.current = true
    setPage("menu")
  }
  useEffect(() => {
    if (!categories.includes(category)) {
      setCategory("All")
    }
  }, [categories.join("|"), category])
  useEffect(() => {
    setVisibleCount(8)
  }, [selectedStores, category, savedOnly, query, sort])
  const filtered = useMemo(() => {
    const result = menu.filter(
      (item) =>
        (selectedStores.length === 0 ||
          selectedStores.includes(item.storeId)) &&
        (category === "All" || item.category === category) &&
        (!savedOnly || favorites.includes(item.id)) &&
        `${item.name} ${item.description} ${item.category} ${storeName(item.storeId)}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    if (sort === "low") result.sort((a, b) => a.price - b.price)
    if (sort === "high") result.sort((a, b) => b.price - a.price)
    return result
  }, [menu, stores, selectedStores, category, savedOnly, favorites, query, sort])
  const availableCount = useMemo(
    () => filtered.filter((item) => !item.soldOut).length,
    [filtered],
  )
  const visibleItems = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  )
  useEffect(() => {
    if (page !== "menu" || visibleCount >= filtered.length) return
    let lastY = window.scrollY
    function handleScroll() {
      const currentY = window.scrollY
      const scrollingDown = currentY > lastY
      lastY = currentY
      if (!scrollingDown || Date.now() < ignoreScrollLoadUntil.current) return
      const el = gridEndRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.top <= window.innerHeight + 180) {
        setVisibleCount((current) => Math.min(filtered.length, current + 8))
      }
    }
    window.addEventListener("scroll", handleScroll, { passive: true })
    return () => window.removeEventListener("scroll", handleScroll)
  }, [page, visibleCount, filtered.length])
  const lines = cart.map((line) => ({
    ...line,
    item: menu.find((item) => item.id === line.id),
  }))
  const total =
    lines.reduce(
      (sum, line) =>
        sum + Math.round((line.item?.price || 0) * 100) * line.quantity,
      0,
    ) / 100
  const count = cart.reduce((sum, line) => sum + line.quantity, 0)
  const cartGroups = [...new Set(lines.map(line => line.item?.storeId || 'unknown'))].map(id => ({
    id, name: storeName(id),
    total: lines.filter(line => (line.item?.storeId || 'unknown') === id).reduce((sum,line) => sum + Math.round((line.item?.price || 0) * 100) * line.quantity,0) / 100,
  }))
  const overCartLimit = cart.length > MAX_DISTINCT_ITEMS
  const cartLimitMessage = `Maximum ${MAX_DISTINCT_ITEMS} different items per order. Remove an item before adding another.`
  const invalid = lines.some((line) => !line.item || line.item.soldOut)
  const cannotAddNew = (id: string) => cart.length >= MAX_DISTINCT_ITEMS && !cart.some(line => line.id === id)
  function quantity(id: string, delta: number, showFeedback = false) {
    if (submitting.current) return
    const item = menu.find((item) => item.id === id)
    if (delta > 0 && (!item || item.soldOut)) return
    if (delta > 0 && cannotAddNew(id)) { setError(cartLimitMessage); return }
    setCart((current) => {
      const line = current.find((line) => line.id === id)
      if (!line)
        return delta > 0
          ? [...current, { id, quantity: Math.min(20, delta) }]
          : current
      return current
        .map((line) =>
          line.id === id
            ? { ...line, quantity: Math.min(20, line.quantity + delta) }
            : line,
        )
        .filter((line) => line.quantity > 0)
    })
    requestId.current = secureReference()
    if (showFeedback && delta > 0 && item) {
      setConfirmedAction({
        kind: "added",
        itemName: item.name,
        storeName: storeName(item.storeId),
        qty: delta,
        total: item.price * delta,
      })
    }
  }
  function openAddConfirm(item: FoodItem) {
    const currentQty = cart.find((line) => line.id === item.id)?.quantity || 0
    if (item.soldOut || currentQty >= 20 || !!menuError) return
    if (cannotAddNew(item.id)) { setError(cartLimitMessage); return }
    setConfirmItem({ item, qty: 1 })
  }
  function favorite(id: string) {
    setFavorites((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id],
    )
  }
  async function placeOrder(event: React.FormEvent) {
    event.preventDefault()
    if (submitting.current || !cart.length || invalid || menuError || !pickupStart) return
    if (overCartLimit) { setError(cartLimitMessage); return }
    submitting.current = true
    setBusy(true)
    setError("")
    try {
      const receipt = await api<Receipt>("/orders", {
        method: "POST",
        ...(student ? { headers: { Authorization: `Bearer ${student.token}` } } : {}),
        body: JSON.stringify({
          name,
          customerType: idCustomer ?? customerType,
          paymentMethod,
          pickupStart,
          type,
          notes,
          items: cart,
          expectedTotal: total,
          requestId: requestId.current,
          retryKey: retryKey.current,
        }),
      })
      setReceipts((current) => [
        { ...receipt, token: student?.token || receipt.token },
        ...current.filter((entry) => entry.order.id !== receipt.order.id),
      ])
      retryKey.current = secureReference()
      setCart([])
      setName(student ? `SR ${student.student.srCode}` : "")
      setType("takeout")
      setPickupStart("")
      setNotes("")
      requestId.current = secureReference()
      setConfirmedAction({
        kind: "ordered",
        orderId: receipt.order.id,
        pickupNumber: receipt.order.pickupNumber,
        pickupSlot: receipt.order.pickupSlot,
        customerName: receipt.order.name,
        total: receipt.order.total,
      })
      if (autoPrint) {
        try { printReceipt(receipt.order) }
        catch { setError("Your order is saved. Use Print order slip in My Orders to print again.") }
      }
    } catch (err) {
      setError((err as Error).message)
      if (student && err instanceof ApiError && err.status === 401) onStudentExpired()
      void loadMenu()
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }
  async function cancelOrder(order: Order) {
    const receipt = receipts.find((entry) => entry.order.id === order.id)
    if (!receipt || cancelling) return
    setCancelling(true)
    setError("")
    try {
      const result = await api<{ order: Order }>(
        `/orders/${order.id}/cancel`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${receipt.token}` },
        },
      )
      setReceipts((current) =>
        current.map((entry) =>
          entry.order.id === order.id ? { ...entry, order: result.order } : entry,
        ),
      )
      setCancelTarget(null)
      setConfirmedAction({
        kind: "cancelled",
        orderId: result.order.id,
      })
    } catch (err) {
      setError((err as Error).message)
      setCancelTarget(null)
    } finally {
      setCancelling(false)
    }
  }
  const steps = ["queued", "preparing", "ready", "completed"]
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="container header-content">
          <button
            className="brand"
            onClick={() => setPage("staff")}
            aria-label="Open staff account"
            title="Staff sign in / dashboard"
          >
            <span className="brand-icon">
              <UtensilsCrossed size={23} />
            </span>
            <span>
              Lian Cafeteria<small>BSU Nasugbu Campus</small>
            </span>
          </button>
          <nav aria-label="Main navigation">
            <button
              className={page === "menu" ? "nav-link active" : "nav-link"}
              onClick={() => setPage("menu")}
            >
              Menu
            </button>
            <button
              className={page === "orders" ? "nav-link active" : "nav-link"}
              onClick={() => setPage("orders")}
            >
              My orders
            </button>
            <button
              className="cart-button"
              onClick={() => setPage("cart")}
              aria-label={`View cart, ${count} items`}
            >
              <ShoppingBag size={18} />
              <span className="cart-label">Cart</span>
              <span className="count">{count}</span>
            </button>
          </nav>
        </div>
      </header>
      {studentControls}
      <main id="main" className="container main-content">
        {storageError && (
          <p className="error" role="alert">
            {storageError}
          </p>
        )}
        {menuError && (
          <div className="error" role="alert">
            {menuError}{" "}
            <button
              onClick={() => {
                setLoading(true)
                void loadMenu()
              }}
            >
              Retry
            </button>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {page === "menu" && (
          <>
            <section className="hero">
              <div>
                <span className="eyebrow">YOUR CAMPUS FOOD STOP</span>
                <h1>
                  Good food.
                  <br />
                  <span>Simple ordering.</span>
                </h1>
                <p>
                  Budget-friendly choices for students and teachers. Mix meals, snacks, and drinks from 9 stalls, then pay and collect at the central counter.
                </p>
                <a className="primary" href="#menu">
                  Browse menu <ArrowRight size={17} />
                </a>
              </div>
              <div className="hero-art" aria-hidden="true">
                <FoodPhoto item={menu.find(item => item.id === "adobo")} className="hero-photo" decorative eager />
                <div className="art-caption">
                  <UtensilsCrossed size={16} /> Made for your lunch break
                </div>
              </div>
            </section>
            <details className="my-4 rounded-xl border border-[#e1e8df] bg-white px-5 py-4 text-sm">
              <summary className="cursor-pointer font-semibold text-[var(--green)]">How to order</summary>
              <ol className="mt-3 list-decimal space-y-1 pl-5 leading-relaxed text-[var(--muted)]">
                <li>Choose food from any stall and add it to your cart.</li>
                <li>Check seat availability, choose dine-in or takeout, and pick a pickup window.</li>
                <li>Check My Orders. When your food is ready, show your pickup number at the central counter.</li>
              </ol>
              <p className="mt-3 text-xs text-[var(--muted)]">Use a sample name for practice orders.</p>
            </details>
            <section className="stores-section" aria-labelledby="stores-title">
              <div className="section-heading">
                <div>
                  <h2 id="stores-title">Choose your food stall</h2>
                  <p>Select one or more stalls to compare, or explore all 9 together.</p>
                </div>
                <div className="stores-actions">
                  {selectedStores.length > 0 && (
                    <span className="stores-selected-count">
                      {selectedStores.length} {selectedStores.length === 1 ? "store" : "stores"} selected
                    </span>
                  )}
                  <button
                    className={`secondary ${selectedStores.length === 0 ? "selected" : ""}`}
                    aria-pressed={selectedStores.length === 0}
                    onClick={selectAllStores}
                  >
                    All stores
                  </button>
                </div>
              </div>
              <div className="store-grid">{stores.map(store => {
                const items = menu.filter(item => item.storeId === store.id)
                const available = items.filter(item => !item.soldOut)
                const isSelected = selectedStores.includes(store.id)
                return <button key={store.id} className={`store-choice ${isSelected ? 'selected' : ''}`} aria-pressed={isSelected} onClick={() => toggleStore(store.id)}><span className="store-icon store-photo"><FoodPhoto item={items[0]} decorative /></span><span className="store-choice-info"><strong>{store.name}</strong><span>{store.description}</span><small>{available.length} available items{available.length > 0 ? ` · From ${money(Math.min(...available.map(item => item.price)))}` : ''}</small></span>{isSelected && <Check size={17}/>}</button>
              })}</div>
            </section>
            <section id="menu" className="menu-section">
              <div className="section-heading">
                <div>
                  <h2>
                    {selectedStoreObjects.length === 0
                      ? "All stores’ menus"
                      : selectedStoreObjects.length === 1
                        ? selectedStoreObjects[0].name
                        : `${selectedStoreObjects.length} stores’ menus`}
                  </h2>
                  <p>
                    {selectedStoreObjects.length === 0
                      ? "Compare the menus and add items from different stalls to your cart."
                      : selectedStoreObjects.length === 1
                        ? selectedStoreObjects[0].description
                        : `Showing menus from ${selectedStoreObjects.map((store) => store.name).join(", ")}.`}
                  </p>
                </div>
              </div>
              <div className="menu-tools">
                <label className="search">
                  <Search size={18} />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search food or drinks…"
                    aria-label="Search menu"
                  />
                  {query && (
                    <button
                      className="icon-button"
                      aria-label="Clear search"
                      onClick={() => setQuery("")}
                    >
                      <X size={16} />
                    </button>
                  )}
                </label>
                <div className="menu-tools-controls">
                  <div className="available-counter" aria-live="polite">
                    <strong>{availableCount}</strong>{" "}
                    <span>{availableCount === 1 ? "item" : "items"} available</span>
                  </div>
                  <label className="sort">
                    <span className="sr-only">Sort menu</span>
                    <select
                      value={sort}
                      onChange={(event) => setSort(event.target.value)}
                    >
                      <option value="default">Menu order</option>
                      <option value="low">Price: low to high</option>
                      <option value="high">Price: high to low</option>
                    </select>
                  </label>
                  <button
                    className={`saved-filter ${savedOnly ? "selected" : ""}`}
                    aria-pressed={savedOnly}
                    onClick={() => setSavedOnly(!savedOnly)}
                  >
                    <Heart size={16} /> Saved
                  </button>
                </div>
              </div>
              <div className="categories" aria-label="Food categories">
                {categories.map((value) => (
                  <button
                    key={value}
                    aria-pressed={category === value}
                    className={category === value ? "selected" : ""}
                    onClick={() => setCategory(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
              {loading && !menu.length ? (
                <div className="empty">
                  <LoaderCircle className="spin" />
                  <h3>Loading the menu</h3>
                </div>
              ) : !filtered.length ? (
                <div className="empty">
                  <Search size={32} />
                  <h3>No items found</h3>
                  <p>Try another search or category.</p>
                  <button
                    className="secondary"
                    onClick={() => {
                      setQuery("")
                      setCategory("All")
                      setSavedOnly(false)
                      setSelectedStores([])
                    }}
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <>
                  <div className="food-grid">
                    {visibleItems.map((item) => {
                      const inCartQty =
                        cart.find((line) => line.id === item.id)?.quantity || 0
                      return (
                        <article
                          key={item.id}
                          className={`food-card ${
                            item.soldOut ? "unavailable" : ""
                          }`}
                        >
                          <div
                            className={`food-art tone-${item.category.replace(/ /g, "-").toLowerCase()}`}
                          >
                            <button
                              className="food-open"
                              aria-label={`View ${item.name}`}
                              onClick={() => setDetail(item)}
                            >
                              <FoodPhoto item={item} decorative />
                            </button>
                            <button
                              className={`favorite icon-button ${
                                favorites.includes(item.id) ? "is-favorite" : ""
                              }`}
                              aria-label={`${
                                favorites.includes(item.id) ? "Unsave" : "Save"
                              } ${item.name}`}
                              aria-pressed={favorites.includes(item.id)}
                              onClick={() => favorite(item.id)}
                            >
                              <Heart
                                size={16}
                                fill={
                                  favorites.includes(item.id)
                                    ? "currentColor"
                                    : "none"
                                }
                              />
                            </button>
                            {item.soldOut ? (
                              <span className="sold-out">Sold out</span>
                            ) : (
                              inCartQty > 0 && (
                                <span className="in-cart-badge">
                                  {inCartQty} in cart
                                </span>
                              )
                            )}
                          </div>
                          <div className="food-body">
                            <div className="food-meta">
                              <button
                                className="food-store-name"
                                onClick={() => selectSingleStore(item.storeId)}
                              >
                                {storeName(item.storeId)}
                              </button>
                              <span className="food-category">
                                {item.category}
                              </span>
                            </div>
                            <button
                              className="food-name"
                              onClick={() => setDetail(item)}
                            >
                              {item.name}
                            </button>
                            <p>{item.description}</p>
                            {item.caloriesKcal != null && <p className="food-calories">Est. {item.caloriesKcal} kcal / serving</p>}
                            <div className="food-bottom">
                              <strong>{money(item.price)}</strong>
                              <button
                                className="add-button"
                                disabled={
                                  item.soldOut ||
                                  inCartQty >= 20 ||
                                  cannotAddNew(item.id) ||
                                  !!menuError
                                }
                                aria-label={`Add ${item.name} to cart`}
                                onClick={() => openAddConfirm(item)}
                              >
                                <Plus size={15} /> Add
                              </button>
                            </div>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                  {visibleCount < filtered.length && (
                    <div ref={gridEndRef} className="menu-load-more">
                      <span className="muted">
                        Showing {visibleItems.length} of {filtered.length} items · Scroll down for more
                      </span>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() =>
                          setVisibleCount((current) =>
                            Math.min(filtered.length, current + 8),
                          )
                        }
                      >
                        Show more ({Math.min(8, filtered.length - visibleItems.length)})
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        )}
        {(page === "cart" || page === "checkout") && (
          <>
            <button
              className="back-link"
              onClick={() => setPage(page === "checkout" ? "cart" : "menu")}
            >
              <ArrowLeft size={17} />
              {page === "checkout" ? "Back to cart" : "Back to menu"}
            </button>
            <div className="section-heading">
              <div>
                <h1>{page === "cart" ? "Your cart" : "Checkout"}</h1>
                <p>
                  {page === "cart"
                    ? `${count} items from ${cartGroups.length} ${cartGroups.length === 1 ? 'store' : 'stores'}`
                    : "A few details and you’re ready to go."}
                </p>
              </div>
            </div>
            {!cart.length && confirmedAction?.kind === "ordered" ? (
              <div className="empty panel">
                <Check size={40} />
                <h2>Order sent!</h2>
                <p>Your order has been submitted and is waiting for staff confirmation.</p>
                <div className="order-actions">
                  <button className="secondary" onClick={goToMenuSection}>
                    Back to menu
                  </button>
                  <button className="primary" onClick={() => setPage("orders")}>
                    View my orders <ArrowRight size={17} />
                  </button>
                </div>
              </div>
            ) : !cart.length ? (
              <div className="empty panel">
                <ShoppingBag size={40} />
                <h2>Your cart is empty</h2>
                <p>Add something delicious from the menu.</p>
                <button className="primary" onClick={goToMenuSection}>
                  Browse menu <ArrowRight size={17} />
                </button>
              </div>
            ) : (
              <div className="checkout-layout">
                <div>
                  {page === "cart" ? (
                    <section className="panel cart-lines">
                      <div className="cart-store-totals"><h2>Ordering from {cartGroups.length} {cartGroups.length === 1 ? 'store' : 'stores'}</h2>{cartGroups.map(group => <div key={group.id}><span>{group.name}</span><strong>{money(group.total)}</strong></div>)}</div>
                      {lines.map((line) => (
                        <div className="cart-line" key={line.id}>
                          <FoodPhoto item={line.item} className="cart-art" decorative />
                          <div className="cart-item-info">
                            <h3>
                              {line.item?.name || "Item no longer available"}
                            </h3>
                            <p className="cart-store-name">{storeName(line.item?.storeId)}</p>
                            {line.item?.caloriesKcal != null && <p className="food-calories">Est. {line.item.caloriesKcal * line.quantity} kcal · {line.quantity} {line.quantity === 1 ? "serving" : "servings"}</p>}
                            <p>
                              {line.item
                                ? money(line.item.price) + " each"
                                : "Remove this item to continue"}
                            </p>
                            {line.item?.soldOut && (
                              <span className="text-error">
                                Sold out · Remove to continue
                              </span>
                            )}
                            <div className="quantity">
                              <button
                                aria-label={`Decrease ${line.item?.name || "item"} quantity`}
                                onClick={() => quantity(line.id, -1)}
                              >
                                <Minus size={14} />
                              </button>
                              <span aria-live="polite">{line.quantity}</span>
                              <button
                                disabled={
                                  line.quantity >= 20 ||
                                  !line.item ||
                                  line.item.soldOut
                                }
                                aria-label={`Increase ${line.item?.name || "item"} quantity`}
                                onClick={() => quantity(line.id, 1)}
                              >
                                <Plus size={14} />
                              </button>
                            </div>
                          </div>
                          <div className="cart-line-end">
                            <strong>
                              {money((line.item?.price || 0) * line.quantity)}
                            </strong>
                            <button
                              className="icon-button"
                              aria-label={`Remove ${line.item?.name || "item"} from cart`}
                              onClick={() => {
                                setCart((current) =>
                                  current.filter(
                                    (entry) => entry.id !== line.id,
                                  ),
                                )
                                requestId.current = secureReference()
                              }}
                            >
                              <Trash2 size={17} />
                            </button>
                          </div>
                        </div>
                      ))}
                      <button
                        className="back-link"
                        onClick={goToMenuSection}
                      >
                        <Plus size={16} />
                        Add more items
                      </button>
                    </section>
                  ) : (
                    <form
                      id="checkout-form"
                      onSubmit={placeOrder}
                      className="panel checkout-form"
                    >
                      <h2>Order details</h2>
                      {student ? <p className="checkout-identity">Student · SR {student.student.srCode}</p>
                        : idCustomer ? <p className="checkout-identity">Ordering as {idCustomer === "teacher" ? "Teacher" : "Guest"}</p>
                        : <label>
                        Ordering as
                        <select value={customerType} disabled={busy} onChange={event => { setCustomerType(event.target.value as "teacher" | "guest"); requestId.current = secureReference() }}>
                          <option value="guest">Guest</option><option value="teacher">Teacher</option>
                        </select>
                      </label>}
                      {!student && !idCustomer && <button type="button" className="secondary checkout-id-button" disabled={busy}
                        onClick={() => onIdSignIn(customerType)}>Sign in with ID</button>}
                      <label>
                        Your name
                        <input
                          autoComplete="name"
                          value={name}
                          disabled={busy}
                          minLength={2}
                          maxLength={80}
                          required
                          placeholder="Name for your order"
                          onChange={(event) => {
                            setName(event.target.value)
                            requestId.current = secureReference()
                          }}
                        />
                      </label>
                      <div className="seating-status" role="status">
                        <span>Dining room now</span>
                        <strong className={`seat-badge seat-${seatingStatus ?? "unknown"}`}>
                          {seatingStatus ? seatingLabels[seatingStatus] : "Awaiting staff update"}
                        </strong>
                      </div>
                      <fieldset disabled={busy}>
                        <legend>Order type</legend>
                        <div className="order-types">
                          {(["takeout", "dine-in"] as const).map((value) => (
                            <label
                              className={type === value ? "chosen" : ""}
                              key={value}
                            >
                              <input
                                type="radio"
                                name="order-type"
                                value={value}
                                checked={type === value}
                                onChange={() => {
                                  setType(value)
                                  requestId.current = secureReference()
                                }}
                              />
                              <span>
                                <strong>
                                  {value === "takeout" ? "Takeout" : "Dine in"}
                                </strong>
                                <small>
                                  {value === "takeout"
                                    ? "Pick up and go"
                                    : "Enjoy at the cafeteria"}
                                </small>
                              </span>
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <label>
                        Pickup window (Philippine time)
                        <select value={pickupStart} disabled={busy} required onChange={event => {
                          setPickupStart(event.target.value)
                          requestId.current = secureReference()
                        }}>
                          <option value="">Choose a pickup time</option>
                          {pickupStart && !pickupSlots.some(slot => slot.start === pickupStart) &&
                            <option value={pickupStart}>Previously selected window · closed</option>}
                          {pickupSlots.map(slot => <option key={slot.start} value={slot.start} disabled={!slot.remaining && slot.start !== pickupStart}>
                            {pickupWindowLabel(slot)}{slot.remaining ? "" : " · Full"}
                          </option>)}
                        </select>
                      </label>
                      <p className="pickup-hint">Go to the counter during your pickup window once your order is ready.</p>
                      <fieldset disabled={busy}>
                        <legend>Payment method at the central counter</legend>
                        <div className="order-types">{(["cash","gcash"] as const).map(method => <label key={method} className={paymentMethod === method ? "chosen" : ""}>
                          <input type="radio" name="payment-method" value={method} checked={paymentMethod === method} onChange={() => { setPaymentMethod(method); requestId.current = secureReference() }} />
                          <span><strong>{method === "cash" ? "Cash" : "GCash"}</strong><small>{method === "cash" ? "Pay at the counter" : "Staff confirms payment"}</small></span>
                        </label>)}</div>
                        {paymentMethod === "gcash" && <p className="gcash-checkout-note">Ask the central counter for its GCash QR or number. Staff checks the total received and records each stall’s allocation. This app does not transfer money.</p>}
                      </fieldset>
                      <label>
                        Notes <span className="muted">(optional)</span>
                        <textarea
                          value={notes}
                          disabled={busy}
                          maxLength={300}
                          placeholder="Any requests? Staff will confirm what is possible."
                          onChange={(event) => {
                            setNotes(event.target.value)
                            requestId.current = secureReference()
                          }}
                        />
                      </label>
                      <div className="info-note">
                        <Clock3 size={19} />
                        <p>
                          Estimated preparation: 3–5 minutes after staff
                          confirms. Actual time depends on the queue.
                        </p>
                      </div>
                    </form>
                  )}
                </div>
                <aside className="panel summary">
                  <h2>Order summary</h2>
                  {page === "checkout" && (
                    <div className="mini-lines">
                      {lines.map((line) => (
                        <div key={line.id}>
                          <span>
                            {line.quantity} ×{" "}
                            {line.item?.name || "Unavailable item"}
                            <small className="summary-store-name">{storeName(line.item?.storeId)}</small>
                          </span>
                          <strong>
                            {money((line.item?.price || 0) * line.quantity)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="store-subtotals">{cartGroups.map(group => <div key={group.id}><span>{group.name}</span><strong>{money(group.total)}</strong></div>)}</div>
                  <div className="summary-row">
                    <span>Subtotal</span>
                    <span>{money(total)}</span>
                  </div>
                  <div className="summary-row">
                    <span>Service fee</span>
                    <span>{money(0)}</span>
                  </div>
                  <div className="summary-total">
                    <span>Total</span>
                    <strong>{money(total)}</strong>
                  </div>
                  <p className="payment-note">
                    Cash or manual GCash · Pay and collect at the central counter
                  </p>
                  {page === "checkout" && <label className="check-label print-preference"><input type="checkbox" checked={autoPrint} disabled={busy} onChange={event => setAutoPrint(event.target.checked)} />Print order slip after placing order</label>}
                  {cart.length >= MAX_DISTINCT_ITEMS && <p className="text-error" role="status">{cartLimitMessage}</p>}
                  {invalid && (
                    <p className="text-error">
                      Remove unavailable items to continue.
                    </p>
                  )}
                  {page === "cart" ? (
                    <button
                      key="continue-to-checkout"
                      type="button"
                      className="primary full"
                      disabled={invalid || overCartLimit || loading || !!menuError}
                      onClick={(event) => { event.preventDefault(); setPage("checkout") }}
                    >
                      Continue to checkout <ArrowRight size={17} />
                    </button>
                  ) : (
                    <button
                      key="place-order"
                      className="primary full"
                      type="submit"
                      form="checkout-form"
                      disabled={busy || invalid || overCartLimit || !!menuError || !pickupStart}
                    >
                      {busy ? (
                        <>
                          <LoaderCircle size={17} className="spin" /> Sending
                          order…
                        </>
                      ) : (
                        <>
                          Place order <ArrowRight size={17} />
                        </>
                      )}
                    </button>
                  )}
                </aside>
              </div>
            )}
          </>
        )}
        {page === "orders" && (
          <>
            <div className="section-heading">
              <div>
                <h1>My orders</h1>
                <p>Updates come directly from cafeteria staff.</p>
              </div>
              <ReceiptText size={28} />
            </div>
            {!receipts.length ? (
              <div className="empty panel">
                <ReceiptText size={40} />
                <h2>No orders yet</h2>
                <p>Your order details will appear here after checkout.</p>
                <button className="primary" onClick={goToMenuSection}>
                  Browse menu
                </button>
              </div>
            ) : (
              <div className="orders-list">
                {receipts.map(({ order, token }) => (
                  <article className="panel order-card" key={order.id}>
                    <div className="order-heading">
                      <div>
                        <span className="eyebrow">{order.id}</span>
                        {order.pickupNumber && <p className="pickup-number">Pickup {order.pickupNumber}</p>}
                        {order.pickupSlot && <p className="pickup-hint">{pickupWindowLabel(order.pickupSlot)}</p>}
                        <h2>{order.name}</h2>
                        <p>
                          {new Date(order.createdAt).toLocaleString("en-PH")} ·{" "}
                          {order.type === "takeout" ? "Takeout" : "Dine in"}
                        </p>
                      </div>
                      <span className={`status status-${order.status}`}>
                        {statusLabel[order.status]}
                      </span>
                    </div>
                    {(!order.fulfillments || order.fulfillments.length === 1) && order.status !== "cancelled" && (
                      <ol className="order-progress">
                        {steps.map((step, index) => (
                          <li
                            className={
                              steps.indexOf(order.status) >= index ? "done" : ""
                            }
                            key={step}
                          >
                            <span>
                              {steps.indexOf(order.status) >= index ? (
                                <Check size={13} />
                              ) : (
                                index + 1
                              )}
                            </span>
                            {["Sent", "Preparing", "Ready", "Collected"][index]}
                          </li>
                        ))}
                      </ol>
                    )}
                    <p className="order-guidance">
                      {order.status === "queued"
                        ? "Your order has been sent. Please wait for staff to confirm it."
                        : order.status === "ready"
                          ? (order.pickupSlot
                            ? "Your order is ready. Show your pickup number at the central counter during your window. If it has passed, you can collect now."
                            : "Your order is ready. Show your order reference, pay any balance and collect at the central counter.")
                          : order.status === "cancelled"
                            ? "This order was cancelled. Place a new order anytime or ask at the counter for details."
                            : order.status === "completed"
                              ? "Your available items have been collected. Check any cancelled store items below."
                              : "Stalls prepare their items separately. Staff coordinates pickup at the central counter."}
                    </p>
                    <OrderStores order={order}/>
                    <DemoQr order={order} authorization={student?.token || token}/>
                    {order.notes && (
                      <p className="muted">Note: {order.notes}</p>
                    )}
                    <div className="summary-total">
                      <span>{(order.amountDue ?? order.total) !== order.total ? `Original total ${money(order.total)} · Active items` : 'Total across stores'}</span>
                      <strong>{money(order.amountDue ?? order.total)}</strong>
                    </div>
                    <div className="pos-order-summary"><span>Recorded paid <strong>{money(paymentSummary(order).paid)}</strong></span><span>{paymentSummary(order).unrecorded ? 'Payment not recorded' : 'Balance'} <strong>{paymentSummary(order).unrecorded ? 'Unrecorded' : money(paymentSummary(order).balance)}</strong></span></div>
                    <div className="order-actions">
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => { try { printReceipt(order) } catch { setError("Could not open printing. Please try again.") } }}
                      >
                        Print order slip
                      </button>
                      {["queued", "preparing"].includes(order.status) && !orderStores(order).some(part => ["queued","preparing"].includes(part.status) && !!part.payment) && (
                        <button
                          className="danger-button"
                          onClick={() => setCancelTarget(order)}
                        >
                          Cancel order
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
        {page === "staff" && <Staff menu={menu} stores={stores} onMenuChange={loadMenu} seatingStatus={seatingStatus} onSeatingChange={setSeatingStatus} />}
      </main>
      <footer className="container footer">
        <a href="/demo-scan">Demo QR scanner</a>
        <span>
          Lian Cafeteria <span className="footer-campus">· BSU Nasugbu</span>
        </span>
        <button onClick={() => setPage(page === "staff" ? "menu" : "staff")}>
          {page === "staff" ? "Customer menu" : "Staff sign in"}
        </button>
      </footer>
      {page === "menu" && count > 0 && (
        <button className="mobile-cart" onClick={() => setPage("cart")}>
          <ShoppingBag size={18} />
          <span>View cart · {count} items</span>
          <strong>{money(total)}</strong>
        </button>
      )}
      <dialog
        ref={detailRef}
        onCancel={() => setDetail(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setDetail(null)
        }}
        className="food-dialog"
      >
        {detail && (
          <>
            <button
              className="dialog-close icon-button"
              aria-label="Close item details"
              onClick={() => setDetail(null)}
            >
              <X size={20} />
            </button>
            <FoodPhoto item={detail} className="detail-art" />
            <span className="eyebrow">{detail.category}</span>
            <h2>{detail.name}</h2>
            <p className="food-store-name">{storeName(detail.storeId)}</p>
            <p>{detail.description}</p>
            {detail.caloriesKcal != null && <p className="food-calories">Estimated energy: {detail.caloriesKcal} kcal per serving</p>}
            <p className="nutrition-note">Sample portion estimate. Actual calories vary with serving size, ingredients and preparation. Meals described with rice include rice; soup-only items exclude extra rice.</p>
            <p className="muted">
              For allergy or dietary questions, please ask staff before
              ordering.
            </p>
            <div className="food-bottom">
              <strong>
                {money(
                  menu.find((item) => item.id === detail.id)?.price ||
                    detail.price,
                )}
              </strong>
              <button
                className="primary"
                disabled={
                  menu.find((item) => item.id === detail.id)?.soldOut ||
                  !!menuError ||
                  (cart.find((line) => line.id === detail.id)?.quantity || 0) >=
                    20
                }
                onClick={() => {
                  const liveItem =
                    menu.find((item) => item.id === detail.id) || detail
                  setDetail(null)
                  openAddConfirm(liveItem)
                }}
              >
                {menu.find((item) => item.id === detail.id)?.soldOut
                  ? "Sold out"
                  : "Add to cart"}
                <Plus size={17} />
              </button>
            </div>
          </>
        )}
      </dialog>
      <dialog
        ref={confirmRef}
        onCancel={() => setConfirmItem(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setConfirmItem(null)
        }}
        className="food-dialog confirm-dialog"
      >
        {confirmItem && (() => {
          const liveItem =
            menu.find((entry) => entry.id === confirmItem.item.id) ||
            confirmItem.item
          const inCartQty =
            cart.find((line) => line.id === liveItem.id)?.quantity || 0
          const maxAddable = Math.max(0, 20 - inCartQty)
          const clampedQty = Math.min(confirmItem.qty, Math.max(1, maxAddable))
          return (
            <>
              <button
                className="dialog-close icon-button"
                aria-label="Close confirmation"
                onClick={() => setConfirmItem(null)}
              >
                <X size={20} />
              </button>
              <span className="eyebrow">Confirm item</span>
              <h2>Add to cart?</h2>
              <div className="confirm-item-preview">
                <FoodPhoto item={liveItem} className="confirm-art" decorative />
                <div className="confirm-item-meta">
                  <span className="food-store-name">
                    {storeName(liveItem.storeId)}
                  </span>
                  <strong>{liveItem.name}</strong>
                  <small>
                    {liveItem.category} · {money(liveItem.price)} each
                  </small>
                </div>
              </div>
              {liveItem.description && (
                <p className="confirm-description">{liveItem.description}</p>
              )}
              <div className="confirm-qty-row">
                <div>
                  <span className="confirm-qty-label">Quantity</span>
                  {inCartQty > 0 && (
                    <small className="confirm-in-cart">
                      {inCartQty} already in cart (max 20)
                    </small>
                  )}
                </div>
                <div className="quantity">
                  <button
                    type="button"
                    disabled={clampedQty <= 1}
                    aria-label="Decrease quantity"
                    onClick={() =>
                      setConfirmItem((current) =>
                        current
                          ? { ...current, qty: Math.max(1, current.qty - 1) }
                          : null,
                      )
                    }
                  >
                    <Minus size={14} />
                  </button>
                  <span aria-live="polite">{clampedQty}</span>
                  <button
                    type="button"
                    disabled={clampedQty >= maxAddable}
                    aria-label="Increase quantity"
                    onClick={() =>
                      setConfirmItem((current) =>
                        current
                          ? {
                              ...current,
                              qty: Math.min(maxAddable, current.qty + 1),
                            }
                          : null,
                      )
                    }
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
              <div className="confirm-total-row">
                <span>Subtotal</span>
                <strong>{money(liveItem.price * clampedQty)}</strong>
              </div>
              <div className="confirm-actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setConfirmItem(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={liveItem.soldOut || maxAddable < 1 || cannotAddNew(liveItem.id) || !!menuError}
                  onClick={() => {
                    quantity(liveItem.id, clampedQty, true)
                    setConfirmItem(null)
                  }}
                >
                  <Check size={16} /> Confirm & Add
                </button>
              </div>
            </>
          )
        })()}
      </dialog>
      <dialog
        ref={cancelRef}
        onCancel={() => {
          if (!cancelling) setCancelTarget(null)
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget && !cancelling)
            setCancelTarget(null)
        }}
        className="food-dialog confirm-dialog"
      >
        {cancelTarget && (
          <>
            <button
              className="dialog-close icon-button"
              aria-label="Close cancel confirmation"
              disabled={cancelling}
              onClick={() => setCancelTarget(null)}
            >
              <X size={20} />
            </button>
            <span className="eyebrow">{cancelTarget.id}</span>
            <h2>Cancel this order?</h2>
            <p className="confirm-description">
              Order for <strong>{cancelTarget.name}</strong> (
              {money(cancelTarget.amountDue ?? cancelTarget.total)}) will be
              cancelled for any items still queued or preparing.
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="secondary"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
              >
                Keep order
              </button>
              <button
                type="button"
                className="danger-solid"
                disabled={cancelling}
                onClick={() => void cancelOrder(cancelTarget)}
              >
                {cancelling ? (
                  <>
                    <LoaderCircle size={16} className="spin" /> Cancelling…
                  </>
                ) : (
                  "Yes, cancel order"
                )}
              </button>
            </div>
          </>
        )}
      </dialog>
      <dialog
        ref={confirmedRef}
        onCancel={() => {
          const kind = confirmedAction?.kind
          setConfirmedAction(null)
          if (kind === "ordered") setPage("orders")
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const kind = confirmedAction?.kind
            setConfirmedAction(null)
            if (kind === "ordered") setPage("orders")
          }
        }}
        className="food-dialog confirmed-dialog"
      >
        {confirmedAction && (
          <>
            <button
              className="dialog-close icon-button"
              aria-label="Close confirmation"
              onClick={() => {
                const kind = confirmedAction.kind
                setConfirmedAction(null)
                if (kind === "ordered") setPage("orders")
              }}
            >
              <X size={20} />
            </button>
            <div
              className={`confirmed-badge ${confirmedAction.kind === "cancelled" ? "is-cancelled" : ""}`}
              aria-hidden="true"
            >
              {confirmedAction.kind === "cancelled" ? (
                <X size={24} />
              ) : (
                <Check size={24} />
              )}
            </div>
            {confirmedAction.kind === "added" && (
              <>
                <span className="eyebrow">Cart updated</span>
                <h2>Added to cart!</h2>
                <p>
                  {confirmedAction.qty} × <strong>{confirmedAction.itemName}</strong>{" "}
                  from {confirmedAction.storeName} ({money(confirmedAction.total)}).
                </p>
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setConfirmedAction(null)}
                  >
                    Continue browsing
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      setConfirmedAction(null)
                      setPage("cart")
                    }}
                  >
                    <ShoppingBag size={16} /> View cart ({count})
                  </button>
                </div>
              </>
            )}
            {confirmedAction.kind === "ordered" && (
              <>
                <span className="eyebrow">{confirmedAction.orderId}</span>
                {confirmedAction.pickupNumber && <p className="pickup-number">Pickup {confirmedAction.pickupNumber}</p>}
                {confirmedAction.pickupSlot && <p className="pickup-hint">{pickupWindowLabel(confirmedAction.pickupSlot)}</p>}
                <h2>Order sent!</h2>
                <p>
                  Thanks, <strong>{confirmedAction.customerName}</strong>. Your
                  order ({money(confirmedAction.total)}) has been sent and is
                  waiting for staff confirmation.
                </p>
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setConfirmedAction(null)
                      goToMenuSection()
                    }}
                  >
                    Back to menu
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      setConfirmedAction(null)
                      setPage("orders")
                    }}
                  >
                    View my orders <ArrowRight size={16} />
                  </button>
                </div>
              </>
            )}
            {confirmedAction.kind === "cancelled" && (
              <>
                <span className="eyebrow">{confirmedAction.orderId}</span>
                <h2>Order cancelled</h2>
                <p>
                  Order <strong>{confirmedAction.orderId}</strong> has been
                  cancelled.
                </p>
                <button
                  type="button"
                  className="primary full"
                  onClick={() => setConfirmedAction(null)}
                >
                  Done
                </button>
              </>
            )}
          </>
        )}
      </dialog>
    </div>
  )
}
