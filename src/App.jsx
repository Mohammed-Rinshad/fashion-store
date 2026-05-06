import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  RecaptchaVerifier,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signOut,
  updateProfile,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import { products, sizes } from './data/products'

const RAZORPAY_KEY_ID = 'rzp_test_Sk6DEWL7lzb2LP'

const defaultVariantByProduct = Object.fromEntries(products.map((product) => [product.id, product.colors[0]]))

const deliverySteps = [
  { key: 'confirmed', label: 'Order Confirmed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
]

const returnReasons = ['Damaged', 'Wrong item', 'Size issue', "Didn't like"]

const fadeSlide = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 10 },
  transition: { duration: 0.32, ease: 'easeOut' },
}

function formatMoney(amount) {
  return `INR ${Number(amount || 0).toLocaleString('en-IN')}`
}

function toDate(value) {
  if (!value) return new Date()
  if (typeof value.toDate === 'function') return value.toDate()
  if (value instanceof Date) return value
  return new Date(value)
}

function formatDate(value) {
  return toDate(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatTime(value) {
  return toDate(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

function titleCaseStatus(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function parseFirebaseError(error) {
  const code = error?.code || ''
  if (code.includes('email-already-in-use')) return 'This email already has an account.'
  if (code.includes('invalid-credential') || code.includes('wrong-password')) return 'The email or password is incorrect.'
  if (code.includes('weak-password')) return 'Use a password with at least 6 characters.'
  if (code.includes('missing-password')) return 'Enter your password.'
  if (code.includes('permission-denied')) return 'Firebase rules blocked this request for the current user.'
  if (code.includes('captcha-check-failed')) return 'The phone verification check failed. Try sending the OTP again.'
  return error?.message || 'Something went wrong. Please try again.'
}

async function ensureUserDocument(user, profile = {}) {
  if (!user) return
  const userRef = doc(db, 'users', user.uid)
  const current = await getDoc(userRef)
  const payload = {
    userId: user.uid,
    name: profile.name || user.displayName || '',
    email: user.email || profile.email || '',
    phoneNumber: user.phoneNumber || profile.phoneNumber || '',
    updatedAt: serverTimestamp(),
  }

  if (!current.exists()) {
    payload.createdAt = serverTimestamp()
  }

  await setDoc(userRef, payload, { merge: true })
}

function buildTimeline(placedAt, address = {}) {
  const start = toDate(placedAt)
  const city = address.city || 'Customer city'
  const state = address.state || 'Regional hub'
  const points = [
    {
      key: 'confirmed',
      label: 'Order Confirmed',
      hours: 0,
      location: `${city} order desk`,
      note: 'Payment received and order packed for processing.',
    },
    {
      key: 'shipped',
      label: 'Shipped',
      hours: 18,
      location: `${state} sorting center`,
      note: 'Package handed to the courier partner.',
    },
    {
      key: 'out_for_delivery',
      label: 'Out for Delivery',
      hours: 42,
      location: `${city} delivery station`,
      note: 'Delivery partner assigned for the final route.',
    },
    {
      key: 'delivered',
      label: 'Delivered',
      hours: 54,
      location: address.addressLine ? address.addressLine : city,
      note: 'Package marked delivered to the customer.',
    },
  ]

  return points.map((point) => ({
    ...point,
    dateTime: new Date(start.getTime() + point.hours * 60 * 60 * 1000).toISOString(),
  }))
}

function getTimeline(order) {
  return order?.timeline?.length ? order.timeline : buildTimeline(order?.timestamps?.placedAt, order?.address)
}

function getStepIndex(status) {
  return Math.max(0, deliverySteps.findIndex((step) => step.key === status))
}

function calculateCart(cartItems) {
  const subtotal = cartItems.reduce((sum, item) => sum + item.discountPrice * item.quantity, 0)
  const shipping = subtotal > 2500 || subtotal === 0 ? 0 : 99
  return { subtotal, shipping, total: subtotal + shipping }
}

function buildProductGridItems(productsList) {
  const seenImages = new Set()

  const baseItems = productsList.map((product) => {
    const primaryColor = product.colors?.[0] || 'Default'
    seenImages.add(product.image)

    return {
      ...product,
      displayColor: primaryColor,
      displayImage: product.image,
      gridKey: `${product.id}-${primaryColor}-${product.image}`,
    }
  })

  const variantItems = productsList.flatMap((product) =>
    Object.entries(product.variantImages || {}).flatMap(([color, image]) => {
      if (!image || image === product.image || seenImages.has(image)) return []
      seenImages.add(image)

      return [
        {
          ...product,
          displayColor: color,
          displayImage: image,
          gridKey: `${product.id}-${color}-${image}`,
        },
      ]
    }),
  )

  return [...baseItems, ...variantItems]
}

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true)
      return
    }

    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

function useCustomerOrders(user) {
  const [ordersState, setOrdersState] = useState({ uid: null, items: [], error: '' })

  useEffect(() => {
    if (!user) return undefined

    const ordersQuery = query(collection(db, 'orders'), where('userId', '==', user.uid))
    return onSnapshot(
      ordersQuery,
      (snapshot) => {
        const nextOrders = snapshot.docs
          .map((orderDoc) => ({ id: orderDoc.id, ...orderDoc.data() }))
          .sort((a, b) => toDate(b.timestamps?.placedAt || b.createdAt) - toDate(a.timestamps?.placedAt || a.createdAt))
        setOrdersState({ uid: user.uid, items: nextOrders, error: '' })
      },
      (error) => {
        setOrdersState({ uid: user.uid, items: [], error: parseFirebaseError(error) })
      },
    )
  }, [user])

  const isReadyForUser = Boolean(user && ordersState.uid === user.uid)

  return {
    orders: isReadyForUser ? ordersState.items : [],
    ordersLoading: Boolean(user && !isReadyForUser),
    ordersError: isReadyForUser ? ordersState.error : '',
  }
}

function useCustomerReturns(user) {
  const [returnsState, setReturnsState] = useState({ uid: null, items: [] })

  useEffect(() => {
    if (!user) return undefined

    const returnsQuery = query(collection(db, 'returns'), where('userId', '==', user.uid))
    return onSnapshot(returnsQuery, (snapshot) => {
      setReturnsState({ uid: user.uid, items: snapshot.docs.map((returnDoc) => ({ id: returnDoc.id, ...returnDoc.data() })) })
    })
  }, [user])

  return user && returnsState.uid === user.uid ? returnsState.items : []
}

function Icon({ name, className = 'h-5 w-5' }) {
  const paths = {
    account: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20c1.8-4 4.4-6 8-6s6.2 2 8 6" />
      </>
    ),
    bag: (
      <>
        <path d="M6 8h12l-1 12H7L6 8Z" />
        <path d="M9 8a3 3 0 0 1 6 0" />
      </>
    ),
    card: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 10h18" />
        <path d="M7 15h4" />
      </>
    ),
    logout: (
      <>
        <path d="M10 17l5-5-5-5" />
        <path d="M15 12H3" />
        <path d="M14 4h5v16h-5" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-4-4" />
      </>
    ),
    truck: (
      <>
        <path d="M3 7h11v10H3z" />
        <path d="M14 10h4l3 3v4h-7z" />
        <circle cx="7" cy="18" r="2" />
        <circle cx="17" cy="18" r="2" />
      </>
    ),
  }

  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}

function PageLoader({ text = 'Loading' }) {
  return (
    <div className="mx-auto flex min-h-[360px] w-[95%] max-w-6xl items-center justify-center">
      <div className="flex items-center gap-3 rounded-lg border border-[#1F2937]/10 bg-white px-4 py-3 text-sm font-semibold text-[#1F2937] shadow-sm">
        <span className="h-3 w-3 animate-ping rounded-full bg-[#0F766E]" />
        {text}
      </div>
    </div>
  )
}

function PremiumLoader({ isVisible }) {
  const logoSrc = `${import.meta.env.BASE_URL}images/fashion-logo.png`

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#F8FAFC]"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.5 } }}
        >
          <motion.div
            className="flex flex-col items-center gap-4"
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.45 }}
          >
            <motion.img
              src={logoSrc}
              alt="Fashion Store Demo"
              className="h-24 w-24 rounded-lg object-cover shadow-xl"
              animate={{ y: [0, -8, 0] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#111827]">Fashion Store Demo</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function StatusBadge({ children, tone = 'dark' }) {
  const tones = {
    dark: 'border-[#111827]/10 bg-[#111827] text-white',
    teal: 'border-[#0F766E]/15 bg-[#ECFDF5] text-[#0F766E]',
    amber: 'border-[#B45309]/15 bg-[#FFF7ED] text-[#B45309]',
    rose: 'border-[#BE123C]/15 bg-[#FFF1F2] text-[#BE123C]',
  }

  return <span className={`inline-flex rounded-md border px-2.5 py-1 text-xs font-semibold ${tones[tone]}`}>{children}</span>
}

function Navbar({ query, setQuery, cartCount, user, onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false)

  const navLinks = [
    { label: 'Shop', to: '/' },
    { label: 'Orders', to: '/orders' },
    { label: 'Account', to: user ? '/account' : '/auth' },
  ]

  return (
    <motion.header className="sticky top-0 z-50 border-b border-[#111827]/10 bg-white/90 backdrop-blur-xl" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      <nav className="mx-auto flex w-full max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-3 text-[#111827]">
          <img src={`${import.meta.env.BASE_URL}images/fashion-logo.png`} alt="Fashion Store Demo" className="h-10 w-10 rounded-lg object-cover" />
          <span className="font-serif text-xl font-semibold">Fashion Store Demo</span>
        </Link>

        <div className="relative ml-auto hidden w-full max-w-sm items-center md:flex">
          <Icon name="search" className="absolute left-3 h-4 w-4 text-[#64748B]" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="w-full rounded-lg border border-[#111827]/15 bg-[#F8FAFC] py-2 pl-9 pr-3 text-sm outline-none transition focus:border-[#0F766E] focus:bg-white focus:ring-4 focus:ring-[#0F766E]/10"
            placeholder="Search dresses"
          />
        </div>

        <div className="hidden items-center gap-2 md:flex">
          {navLinks.map((link) => (
            <Link key={link.to} to={link.to} className="rounded-lg px-3 py-2 text-sm font-semibold text-[#334155] transition hover:bg-[#F1F5F9] hover:text-[#111827]">
              {link.label}
            </Link>
          ))}
          {user && (
            <button type="button" onClick={onLogout} className="rounded-lg p-2 text-[#334155] transition hover:bg-[#F1F5F9]" title="Logout" aria-label="Logout">
              <Icon name="logout" />
            </button>
          )}
          <Link to="/cart" className="relative rounded-lg bg-[#111827] p-2 text-white transition hover:bg-[#0F172A]" title="Cart" aria-label="Cart">
            <Icon name="bag" />
            {cartCount > 0 && <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#F97316] px-1 text-[11px] font-bold text-white">{cartCount}</span>}
          </Link>
        </div>

        <button type="button" onClick={() => setMenuOpen((open) => !open)} className="ml-auto rounded-lg border border-[#111827]/10 p-2 md:hidden" aria-label="Toggle menu">
          <span className="block h-0.5 w-5 bg-[#111827]" />
          <span className="mt-1.5 block h-0.5 w-5 bg-[#111827]" />
        </button>
      </nav>

      <AnimatePresence>
        {menuOpen && (
          <motion.div className="border-t border-[#111827]/10 bg-white px-4 pb-4 md:hidden" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <div className="relative my-3 flex items-center">
              <Icon name="search" className="absolute left-3 h-4 w-4 text-[#64748B]" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="w-full rounded-lg border border-[#111827]/15 bg-[#F8FAFC] py-2 pl-9 pr-3 text-sm outline-none focus:border-[#0F766E]"
                placeholder="Search dresses"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {navLinks.map((link) => (
                <Link key={link.to} to={link.to} onClick={() => setMenuOpen(false)} className="rounded-lg bg-[#F1F5F9] px-3 py-2 text-sm font-semibold text-[#334155]">
                  {link.label}
                </Link>
              ))}
              <Link to="/cart" onClick={() => setMenuOpen(false)} className="rounded-lg bg-[#111827] px-3 py-2 text-sm font-semibold text-white">
                Cart ({cartCount})
              </Link>
              {user && (
                <button type="button" onClick={onLogout} className="rounded-lg bg-[#FFF1F2] px-3 py-2 text-left text-sm font-semibold text-[#BE123C]">
                  Logout
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  )
}

function HeroShelf({ productsList }) {
  const featured = productsList.slice(0, 3)

  return (
    <section className="mx-auto grid w-[95%] max-w-7xl gap-4 pt-5 lg:grid-cols-[1.1fr_0.9fr]">
      <motion.div className="overflow-hidden rounded-lg border border-[#111827]/10 bg-[#111827] text-white" {...fadeSlide}>
        <div className="grid min-h-[300px] gap-0 sm:grid-cols-[1fr_0.9fr]">
          <div className="flex flex-col justify-between p-6 sm:p-8">
            <div>
              <StatusBadge tone="teal">Customer demo</StatusBadge>
              <h1 className="mt-5 font-serif text-4xl font-semibold leading-tight sm:text-6xl">Fashion Store Demo</h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#CBD5E1]">
                Browse, pay, track, and request returns from one polished customer account.
              </p>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#collection" className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-[#111827] transition hover:bg-[#E2E8F0]">
                Shop collection
              </a>
              <Link to="/account" className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10">
                My account
              </Link>
            </div>
          </div>
          <div className="relative min-h-[260px]">
            <img src={featured[0]?.image || products[0].image} alt={featured[0]?.name || 'Featured fashion'} className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 bg-[#111827]/70 p-4 backdrop-blur">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#F97316]">Featured</p>
              <p className="mt-1 font-serif text-xl">{featured[0]?.name}</p>
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div className="grid grid-cols-2 gap-4" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08, duration: 0.35 }}>
        {featured.slice(1).map((product) => (
          <Link key={product.id} to={`/product/${product.id}`} className="group overflow-hidden rounded-lg border border-[#111827]/10 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
            <img src={product.image} alt={product.name} className="h-44 w-full object-cover transition duration-500 group-hover:scale-105 sm:h-64" />
            <div className="p-4">
              <p className="font-serif text-lg text-[#111827]">{product.name}</p>
              <p className="mt-1 text-sm font-semibold text-[#0F766E]">{formatMoney(product.discountPrice)}</p>
            </div>
          </Link>
        ))}
      </motion.div>
    </section>
  )
}

function ProductCard({ product, index, selectedVariant, setSelectedVariant, onAddToCart }) {
  const [activeColor, setActiveColor] = useState(product.displayColor || selectedVariant || product.colors[0])
  const activeImage = product.variantImages?.[activeColor] || product.displayImage || product.image
  const [isAdded, setIsAdded] = useState(false)

  const handleAdd = () => {
    onAddToCart(product, activeColor, 'M')
    setIsAdded(true)
    window.setTimeout(() => setIsAdded(false), 850)
  }

  const handleColorChange = (color) => {
    setActiveColor(color)
    setSelectedVariant(product.id, color)
  }

  return (
    <motion.article
      className="group overflow-hidden rounded-lg border border-[#111827]/10 bg-white shadow-sm transition hover:shadow-xl"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.045, duration: 0.35 }}
      whileHover={{ y: -5 }}
    >
      <div className="relative overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.img
            key={activeImage}
            src={activeImage}
            alt={product.name}
            className="h-52 w-full object-cover transition duration-500 group-hover:scale-105 min-[430px]:h-56 sm:h-72"
            initial={{ opacity: 0.65 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0.45 }}
          />
        </AnimatePresence>
        <Link
          to={`/product/${product.id}`}
          onClick={() => setSelectedVariant(product.id, activeColor)}
          className="absolute inset-x-3 bottom-3 rounded-lg bg-white/95 px-3 py-2 text-center text-xs font-bold uppercase tracking-[0.12em] text-[#111827] opacity-0 shadow-lg transition group-hover:opacity-100"
        >
          Quick view
        </Link>
      </div>

      <div className="space-y-3 p-4">
        <div>
          <h3 className="font-serif text-base leading-tight text-[#111827] sm:text-lg">{product.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold text-[#111827]">{formatMoney(product.discountPrice)}</span>
            <span className="text-[#94A3B8] line-through">{formatMoney(product.originalPrice)}</span>
            <StatusBadge tone="amber">INR 500 off</StatusBadge>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {product.colors.map((color) => (
            <motion.button
              key={color}
              type="button"
              onClick={() => handleColorChange(color)}
              whileTap={{ scale: 0.92 }}
              className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
                activeColor === color ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]' : 'border-[#111827]/10 text-[#475569] hover:border-[#0F766E]/40'
              }`}
            >
              {color}
            </motion.button>
          ))}
        </div>

        <motion.button type="button" onClick={handleAdd} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#111827] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0F172A] sm:text-sm" whileTap={{ scale: 0.97 }}>
          <Icon name="bag" className="h-4 w-4" />
          {isAdded ? 'Added' : 'Add to cart'}
        </motion.button>
      </div>
    </motion.article>
  )
}

function HomePage({ productsList, selectedVariants, setSelectedVariant, onAddToCart }) {
  const gridItems = useMemo(() => buildProductGridItems(productsList), [productsList])

  return (
    <motion.main {...fadeSlide}>
      <HeroShelf productsList={productsList} />
      <section id="collection" className="mx-auto w-[95%] max-w-7xl py-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#0F766E]">Collection</p>
            <h2 className="mt-1 font-serif text-3xl font-semibold text-[#111827] sm:text-4xl">Curated Dresses</h2>
          </div>
          <p className="text-sm font-medium text-[#64748B]">{gridItems.length} images found</p>
        </div>
        <div className="grid grid-cols-2 gap-3 min-[430px]:grid-cols-3 md:grid-cols-3 xl:grid-cols-4">
          {gridItems.map((product, index) => (
            <ProductCard
              key={product.gridKey || product.id}
              product={product}
              index={index}
              selectedVariant={product.displayColor || selectedVariants[product.id]}
              setSelectedVariant={setSelectedVariant}
              onAddToCart={onAddToCart}
            />
          ))}
        </div>
      </section>
    </motion.main>
  )
}

function ProductDetailsPage({ onAddToCart, selectedVariants, setSelectedVariant }) {
  const { id } = useParams()
  const product = products.find((item) => item.id === Number(id))
  const [selectedSize, setSelectedSize] = useState('M')

  if (!product) return <Navigate to="/" replace />

  const selectedColor = selectedVariants[product.id]
  const activeImage = product.variantImages[selectedColor] || product.image

  return (
    <motion.main className="mx-auto grid w-[95%] max-w-6xl gap-6 py-8 lg:grid-cols-[0.9fr_1fr]" {...fadeSlide}>
      <motion.div className="overflow-hidden rounded-lg border border-[#111827]/10 bg-white shadow-sm" whileHover={{ y: -3 }}>
        <AnimatePresence mode="wait">
          <motion.img key={activeImage} src={activeImage} alt={product.name} className="h-[520px] w-full object-cover" initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} exit={{ opacity: 0.4 }} />
        </AnimatePresence>
      </motion.div>

      <section className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm sm:p-7">
        <StatusBadge tone="teal">In stock</StatusBadge>
        <h1 className="mt-4 font-serif text-4xl font-semibold text-[#111827]">{product.name}</h1>
        <p className="mt-3 leading-relaxed text-[#475569]">{product.description}</p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <span className="text-2xl font-bold text-[#111827]">{formatMoney(product.discountPrice)}</span>
          <span className="text-[#94A3B8] line-through">{formatMoney(product.originalPrice)}</span>
          <StatusBadge tone="amber">Limited offer</StatusBadge>
        </div>

        <div className="mt-7 space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#64748B]">Color</p>
          <div className="flex flex-wrap gap-2">
            {product.colors.map((color) => (
              <motion.button
                key={color}
                type="button"
                onClick={() => setSelectedVariant(product.id, color)}
                whileTap={{ scale: 0.92 }}
                className={`rounded-md border px-4 py-2 text-sm font-semibold transition ${selectedColor === color ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]' : 'border-[#111827]/10 text-[#475569]'}`}
              >
                {color}
              </motion.button>
            ))}
          </div>
        </div>

        <div className="mt-6 space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#64748B]">Size</p>
          <div className="grid grid-cols-4 gap-2 sm:flex">
            {sizes.map((size) => (
              <motion.button
                key={size}
                type="button"
                onClick={() => setSelectedSize(size)}
                whileTap={{ scale: 0.92 }}
                className={`h-11 rounded-md border text-sm font-bold transition sm:w-12 ${selectedSize === size ? 'border-[#111827] bg-[#111827] text-white' : 'border-[#111827]/10 bg-white text-[#334155]'}`}
              >
                {size}
              </motion.button>
            ))}
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <motion.button type="button" onClick={() => onAddToCart(product, selectedColor, selectedSize)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#111827] px-5 py-3 text-sm font-bold text-white" whileTap={{ scale: 0.97 }}>
            <Icon name="bag" className="h-4 w-4" />
            Add to cart
          </motion.button>
          <Link to="/cart" className="inline-flex items-center justify-center rounded-lg border border-[#111827]/10 px-5 py-3 text-sm font-bold text-[#111827] transition hover:bg-[#F1F5F9]">
            View cart
          </Link>
        </div>
      </section>
    </motion.main>
  )
}

function CartLineItem({ item, updateQuantity }) {
  return (
    <motion.article className="grid grid-cols-[88px_1fr] gap-4 rounded-lg border border-[#111827]/10 bg-white p-3 shadow-sm sm:grid-cols-[96px_1fr_auto]" layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }}>
      <img src={item.image} alt={item.name} className="h-28 w-full rounded-md object-cover" />
      <div className="min-w-0">
        <h3 className="font-serif text-lg text-[#111827]">{item.name}</h3>
        <p className="mt-1 text-sm text-[#64748B]">
          {item.color} / Size {item.size}
        </p>
        <p className="mt-2 text-sm font-bold text-[#111827]">{formatMoney(item.discountPrice)}</p>
      </div>
      <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-end">
        <div className="flex items-center rounded-lg border border-[#111827]/10">
          <button type="button" onClick={() => updateQuantity(item.key, -1)} className="h-9 w-9 text-lg font-bold text-[#334155]" aria-label="Decrease quantity">
            -
          </button>
          <span className="flex h-9 min-w-10 items-center justify-center border-x border-[#111827]/10 text-sm font-bold">{item.quantity}</span>
          <button type="button" onClick={() => updateQuantity(item.key, 1)} className="h-9 w-9 text-lg font-bold text-[#334155]" aria-label="Increase quantity">
            +
          </button>
        </div>
        <p className="font-bold text-[#111827]">{formatMoney(item.discountPrice * item.quantity)}</p>
      </div>
    </motion.article>
  )
}

function OrderSummary({ cartItems }) {
  const totals = calculateCart(cartItems)

  return (
    <aside className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm">
      <h2 className="font-serif text-2xl font-semibold text-[#111827]">Order Summary</h2>
      <div className="mt-5 space-y-3 text-sm">
        <div className="flex justify-between text-[#475569]">
          <span>Subtotal</span>
          <span className="font-semibold text-[#111827]">{formatMoney(totals.subtotal)}</span>
        </div>
        <div className="flex justify-between text-[#475569]">
          <span>Shipping</span>
          <span className="font-semibold text-[#111827]">{totals.shipping ? formatMoney(totals.shipping) : 'Free'}</span>
        </div>
        <div className="border-t border-[#111827]/10 pt-3">
          <div className="flex justify-between text-base font-bold text-[#111827]">
            <span>Total</span>
            <span>{formatMoney(totals.total)}</span>
          </div>
        </div>
      </div>
    </aside>
  )
}

function CartPage({ cartItems, updateQuantity }) {
  return (
    <motion.main className="mx-auto grid w-[95%] max-w-7xl gap-6 py-8 lg:grid-cols-[1fr_360px]" {...fadeSlide}>
      <section>
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F766E]">Cart</p>
            <h1 className="font-serif text-4xl font-semibold text-[#111827]">Shopping Bag</h1>
          </div>
          <Link to="/" className="rounded-lg border border-[#111827]/10 px-3 py-2 text-sm font-bold text-[#111827]">
            Continue shopping
          </Link>
        </div>
        <div className="space-y-3">
          <AnimatePresence>
            {cartItems.map((item) => (
              <CartLineItem key={item.key} item={item} updateQuantity={updateQuantity} />
            ))}
          </AnimatePresence>
          {!cartItems.length && (
            <div className="rounded-lg border border-dashed border-[#111827]/20 bg-white p-8 text-center">
              <p className="font-serif text-2xl text-[#111827]">Your cart is empty</p>
              <Link to="/" className="mt-4 inline-flex rounded-lg bg-[#111827] px-4 py-2 text-sm font-bold text-white">
                Start shopping
              </Link>
            </div>
          )}
        </div>
      </section>

      <div className="space-y-4">
        <OrderSummary cartItems={cartItems} />
        <Link
          to={cartItems.length ? '/checkout' : '/'}
          className={`flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-bold transition ${cartItems.length ? 'bg-[#0F766E] text-white hover:bg-[#115E59]' : 'bg-[#CBD5E1] text-[#475569]'}`}
        >
          <Icon name="card" className="h-4 w-4" />
          Proceed to checkout
        </Link>
      </div>
    </motion.main>
  )
}

function AuthPage({ user, onEnsureUser }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const from = location.state?.from || '/account'

  useEffect(() => {
    if (user) navigate(from, { replace: true })
  }, [from, navigate, user])

  const handleEmailAuth = async (event) => {
    event.preventDefault()
    setBusy(true)
    setMessage('')

    try {
      const credential =
        mode === 'signup'
          ? await createUserWithEmailAndPassword(auth, email, password)
          : await signInWithEmailAndPassword(auth, email, password)

      if (mode === 'signup' && name.trim()) {
        await updateProfile(credential.user, { displayName: name.trim() })
      }

      await onEnsureUser(credential.user, { name: name.trim(), email })
      navigate(from, { replace: true })
    } catch (error) {
      setMessage(parseFirebaseError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <motion.main className="mx-auto grid w-[95%] max-w-6xl gap-6 py-8 lg:grid-cols-[0.95fr_1.05fr]" {...fadeSlide}>
      <section className="overflow-hidden rounded-lg border border-[#111827]/10 bg-[#111827] text-white shadow-sm">
        <img src={products[4].image} alt="Fashion account" className="h-72 w-full object-cover lg:h-[620px]" />
      </section>

      <section className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F766E]">Customer access</p>
        <h1 className="mt-2 font-serif text-4xl font-semibold text-[#111827]">{mode === 'signup' ? 'Create account' : 'Welcome back'}</h1>

        <div className="mt-6 grid grid-cols-2 rounded-lg bg-[#F1F5F9] p-1">
          {['login', 'signup'].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setMode(item)}
              className={`rounded-md px-3 py-2 text-sm font-bold capitalize transition ${mode === item ? 'bg-white text-[#111827] shadow-sm' : 'text-[#64748B]'}`}
            >
              {item}
            </button>
          ))}
        </div>

        <form onSubmit={handleEmailAuth} className="mt-6 space-y-4">
          {mode === 'signup' && (
            <label className="block text-sm font-semibold text-[#334155]">
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} className="mt-1 w-full rounded-lg border border-[#111827]/10 px-3 py-3 outline-none focus:border-[#0F766E] focus:ring-4 focus:ring-[#0F766E]/10" placeholder="Your name" />
            </label>
          )}
          <label className="block text-sm font-semibold text-[#334155]">
            Email
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required className="mt-1 w-full rounded-lg border border-[#111827]/10 px-3 py-3 outline-none focus:border-[#0F766E] focus:ring-4 focus:ring-[#0F766E]/10" placeholder="you@example.com" />
          </label>
          <label className="block text-sm font-semibold text-[#334155]">
            Password
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required className="mt-1 w-full rounded-lg border border-[#111827]/10 px-3 py-3 outline-none focus:border-[#0F766E] focus:ring-4 focus:ring-[#0F766E]/10" placeholder="Minimum 6 characters" />
          </label>
          {message && <p className="rounded-lg bg-[#FFF1F2] px-3 py-2 text-sm font-semibold text-[#BE123C]">{message}</p>}
          <motion.button type="submit" disabled={busy} className="w-full rounded-lg bg-[#111827] px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-[#94A3B8]" whileTap={{ scale: 0.98 }}>
            {busy ? 'Please wait' : mode === 'signup' ? 'Sign up' : 'Login'}
          </motion.button>
        </form>

        <PhoneOtpPanel onEnsureUser={onEnsureUser} onDone={() => navigate(from, { replace: true })} />
      </section>
    </motion.main>
  )
}

function PhoneOtpPanel({ onEnsureUser, onDone }) {
  const recaptchaRef = useRef(null)
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [confirmation, setConfirmation] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    return () => {
      recaptchaRef.current?.clear?.()
      recaptchaRef.current = null
    }
  }, [])

  const getVerifier = () => {
    if (!recaptchaRef.current) {
      recaptchaRef.current = new RecaptchaVerifier(auth, 'phone-recaptcha', { size: 'invisible' })
    }
    return recaptchaRef.current
  }

  const sendOtp = async () => {
    setBusy(true)
    setMessage('')

    try {
      const result = await signInWithPhoneNumber(auth, phone, getVerifier())
      setConfirmation(result)
      setMessage('OTP sent. Enter the verification code.')
    } catch (error) {
      setMessage(parseFirebaseError(error))
    } finally {
      setBusy(false)
    }
  }

  const confirmOtp = async () => {
    if (!confirmation) {
      setMessage('Send OTP first.')
      return
    }

    setBusy(true)
    setMessage('')

    try {
      const credential = await confirmation.confirm(otp)
      await onEnsureUser(credential.user, { phoneNumber: phone })
      onDone()
    } catch (error) {
      setMessage(parseFirebaseError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-7 border-t border-[#111827]/10 pt-6">
      <p className="text-sm font-bold text-[#111827]">Phone OTP login</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
        <input value={phone} onChange={(event) => setPhone(event.target.value)} className="rounded-lg border border-[#111827]/10 px-3 py-3 outline-none focus:border-[#0F766E]" placeholder="+91XXXXXXXXXX" />
        <motion.button type="button" disabled={busy || !phone} onClick={sendOtp} className="rounded-lg border border-[#0F766E]/20 px-4 py-3 text-sm font-bold text-[#0F766E] disabled:cursor-not-allowed disabled:opacity-60" whileTap={{ scale: 0.98 }}>
          Send OTP
        </motion.button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
        <input value={otp} onChange={(event) => setOtp(event.target.value)} className="rounded-lg border border-[#111827]/10 px-3 py-3 outline-none focus:border-[#0F766E]" placeholder="Verification code" />
        <motion.button type="button" disabled={busy || !otp} onClick={confirmOtp} className="rounded-lg bg-[#0F766E] px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60" whileTap={{ scale: 0.98 }}>
          Verify
        </motion.button>
      </div>
      {message && <p className="mt-3 rounded-lg bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#334155]">{message}</p>}
      <div id="phone-recaptcha" />
    </div>
  )
}

function ProtectedRoute({ user, authLoading, children }) {
  const location = useLocation()

  if (authLoading) return <PageLoader text="Checking session" />
  if (!user) return <Navigate to="/auth" replace state={{ from: location.pathname }} />
  return children
}

function AccountPage({ user, profile, orders, returns, onLogout }) {
  const recentOrders = orders.slice(0, 3)

  return (
    <motion.main className="mx-auto grid w-[95%] max-w-7xl gap-6 py-8 lg:grid-cols-[360px_1fr]" {...fadeSlide}>
      <aside className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-[#ECFDF5] text-2xl font-bold text-[#0F766E]">
            {(profile?.name || user?.email || 'C').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-serif text-2xl text-[#111827]">{profile?.name || user?.displayName || 'Customer'}</p>
            <p className="truncate text-sm text-[#64748B]">{user?.email || profile?.phoneNumber || 'Phone account'}</p>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-lg bg-[#F8FAFC] p-4">
            <p className="text-2xl font-bold text-[#111827]">{orders.length}</p>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#64748B]">Orders</p>
          </div>
          <div className="rounded-lg bg-[#F8FAFC] p-4">
            <p className="text-2xl font-bold text-[#111827]">{returns.length}</p>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#64748B]">Returns</p>
          </div>
        </div>
        <motion.button type="button" onClick={onLogout} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#FFF1F2] px-4 py-3 text-sm font-bold text-[#BE123C]" whileTap={{ scale: 0.98 }}>
          <Icon name="logout" className="h-4 w-4" />
          Logout
        </motion.button>
      </aside>

      <section className="space-y-5">
        <div className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F766E]">My Orders</p>
              <h1 className="font-serif text-3xl font-semibold text-[#111827]">Recent Purchases</h1>
            </div>
            <Link to="/orders" className="rounded-lg border border-[#111827]/10 px-3 py-2 text-sm font-bold text-[#111827]">
              View all
            </Link>
          </div>
          <div className="mt-5 space-y-3">
            {recentOrders.map((order) => (
              <OrderRow key={order.id} order={order} />
            ))}
            {!recentOrders.length && (
              <div className="rounded-lg border border-dashed border-[#111827]/20 p-6 text-center">
                <p className="font-semibold text-[#334155]">No orders yet.</p>
                <Link to="/" className="mt-3 inline-flex rounded-lg bg-[#111827] px-4 py-2 text-sm font-bold text-white">
                  Shop now
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </motion.main>
  )
}

function OrderRow({ order }) {
  const firstItem = order.items?.[0]

  return (
    <Link to={`/order/${order.id}`} className="grid grid-cols-[74px_1fr] gap-4 rounded-lg border border-[#111827]/10 bg-white p-3 transition hover:-translate-y-0.5 hover:shadow-md sm:grid-cols-[74px_1fr_auto]">
      <img src={firstItem?.image || products[0].image} alt={firstItem?.name || 'Order item'} className="h-20 w-full rounded-md object-cover" />
      <div className="min-w-0">
        <p className="truncate font-serif text-lg text-[#111827]">{firstItem?.name || 'Fashion order'}</p>
        <p className="mt-1 text-sm text-[#64748B]">
          {order.items?.length || 0} item{order.items?.length === 1 ? '' : 's'} / Order {order.id.slice(0, 8)}
        </p>
        <p className="mt-1 text-sm font-semibold text-[#111827]">{formatMoney(order.amount?.total)}</p>
      </div>
      <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:flex-col sm:items-end">
        <StatusBadge tone="teal">{titleCaseStatus(order.deliveryStatus)}</StatusBadge>
        <span className="text-xs font-semibold text-[#64748B]">{formatDate(order.timestamps?.placedAt || order.createdAt)}</span>
      </div>
    </Link>
  )
}

function OrdersPage({ orders, ordersLoading, ordersError }) {
  if (ordersLoading) return <PageLoader text="Loading orders" />

  return (
    <motion.main className="mx-auto w-[95%] max-w-6xl py-8" {...fadeSlide}>
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F766E]">My Orders</p>
        <h1 className="font-serif text-4xl font-semibold text-[#111827]">Orders</h1>
      </div>
      {ordersError && <p className="mb-4 rounded-lg bg-[#FFF1F2] px-4 py-3 text-sm font-semibold text-[#BE123C]">{ordersError}</p>}
      <div className="space-y-3">
        {orders.map((order) => (
          <OrderRow key={order.id} order={order} />
        ))}
        {!orders.length && (
          <div className="rounded-lg border border-dashed border-[#111827]/20 bg-white p-8 text-center">
            <p className="font-serif text-2xl text-[#111827]">No orders found</p>
            <Link to="/" className="mt-4 inline-flex rounded-lg bg-[#111827] px-4 py-2 text-sm font-bold text-white">
              Browse collection
            </Link>
          </div>
        )}
      </div>
    </motion.main>
  )
}

function TrackingTimeline({ order }) {
  const currentIndex = getStepIndex(order.deliveryStatus)
  const progress = currentIndex / (deliverySteps.length - 1)

  return (
    <div className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F766E]">Delivery tracking</p>
          <h2 className="font-serif text-2xl font-semibold text-[#111827]">{titleCaseStatus(order.deliveryStatus)}</h2>
        </div>
        <Icon name="truck" className="h-7 w-7 text-[#0F766E]" />
      </div>

      <div className="relative mt-8">
        <div className="absolute left-5 right-5 top-5 h-1 rounded-full bg-[#E2E8F0]" />
        <motion.div className="absolute left-5 top-5 h-1 rounded-full bg-[#0F766E]" initial={{ width: 0 }} animate={{ width: `calc((100% - 40px) * ${progress})` }} transition={{ duration: 0.7, ease: 'easeOut' }} />
        <div className="relative grid grid-cols-4 gap-2">
          {deliverySteps.map((step, index) => {
            const isDone = index <= currentIndex
            return (
              <div key={step.key} className="flex flex-col items-center text-center">
                <motion.span
                  className={`z-10 flex h-11 w-11 items-center justify-center rounded-full border-4 text-xs font-bold ${isDone ? 'border-[#D1FAE5] bg-[#0F766E] text-white' : 'border-[#F8FAFC] bg-[#CBD5E1] text-[#475569]'}`}
                  animate={isDone && index === currentIndex ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                  transition={{ duration: 1.2, repeat: isDone && index === currentIndex ? Infinity : 0 }}
                >
                  {index + 1}
                </motion.span>
                <p className="mt-3 text-xs font-bold text-[#334155] sm:text-sm">{step.label}</p>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function OrderDetailsPage({ orders, ordersLoading }) {
  const { orderId } = useParams()
  const order = orders.find((item) => item.id === orderId)

  if (ordersLoading) return <PageLoader text="Loading order" />
  if (!order) return <Navigate to="/orders" replace />

  return (
    <motion.main className="mx-auto grid w-[95%] max-w-7xl gap-6 py-8 lg:grid-cols-[1fr_380px]" {...fadeSlide}>
      <section className="space-y-5">
        <div className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F766E]">Order Details</p>
              <h1 className="font-serif text-3xl font-semibold text-[#111827]">Order {order.id}</h1>
              <p className="mt-1 text-sm text-[#64748B]">Placed on {formatDate(order.timestamps?.placedAt || order.createdAt)} at {formatTime(order.timestamps?.placedAt || order.createdAt)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone="teal">Payment {titleCaseStatus(order.paymentStatus)}</StatusBadge>
              <StatusBadge tone="amber">{titleCaseStatus(order.deliveryStatus)}</StatusBadge>
            </div>
          </div>
        </div>

        <TrackingTimeline order={order} />

        <div className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm">
          <h2 className="font-serif text-2xl font-semibold text-[#111827]">Products</h2>
          <div className="mt-4 space-y-3">
            {order.items?.map((item) => (
              <div key={item.key || `${item.productId}-${item.color}-${item.size}`} className="grid grid-cols-[84px_1fr] gap-4 rounded-lg bg-[#F8FAFC] p-3 sm:grid-cols-[84px_1fr_auto]">
                <img src={item.image} alt={item.name} className="h-24 w-full rounded-md object-cover" />
                <div>
                  <p className="font-serif text-lg text-[#111827]">{item.name}</p>
                  <p className="mt-1 text-sm text-[#64748B]">
                    {item.color} / Size {item.size} / Qty {item.quantity}
                  </p>
                </div>
                <p className="col-span-2 font-bold text-[#111827] sm:col-span-1">{formatMoney(item.discountPrice * item.quantity)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <aside className="space-y-4">
        <div className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm">
          <h2 className="font-serif text-2xl font-semibold text-[#111827]">Payment</h2>
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Status</span>
              <span className="font-bold text-[#111827]">{titleCaseStatus(order.paymentStatus)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Provider</span>
              <span className="font-bold text-[#111827]">Razorpay</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Total</span>
              <span className="font-bold text-[#111827]">{formatMoney(order.amount?.total)}</span>
            </div>
          </div>
        </div>

        <Link to={`/order/${order.id}/updates`} className="flex items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-3 text-sm font-bold text-white">
          <Icon name="truck" className="h-4 w-4" />
          View all updates
        </Link>
        <Link to={`/order/${order.id}/return`} className="flex items-center justify-center rounded-lg border border-[#BE123C]/20 bg-[#FFF1F2] px-4 py-3 text-sm font-bold text-[#BE123C]">
          Return Product
        </Link>
      </aside>
    </motion.main>
  )
}

function UpdatesPage({ orders, ordersLoading }) {
  const { orderId } = useParams()
  const order = orders.find((item) => item.id === orderId)

  if (ordersLoading) return <PageLoader text="Loading updates" />
  if (!order) return <Navigate to="/orders" replace />

  const timeline = getTimeline(order)
  const currentIndex = getStepIndex(order.deliveryStatus)

  return (
    <motion.main className="mx-auto w-[95%] max-w-4xl py-8" {...fadeSlide}>
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F766E]">Delivery timeline</p>
        <h1 className="font-serif text-4xl font-semibold text-[#111827]">All Updates</h1>
      </div>

      <div className="relative rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm">
        <div className="absolute bottom-5 left-8 top-5 w-px bg-[#E2E8F0]" />
        <div className="space-y-5">
          {timeline.map((update, index) => {
            const isDone = index <= currentIndex
            return (
              <motion.article key={update.key} className="relative grid gap-3 pl-10 sm:grid-cols-[150px_1fr]" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.08 }}>
                <span className={`absolute left-0 top-1 flex h-7 w-7 items-center justify-center rounded-full border-4 ${isDone ? 'border-[#D1FAE5] bg-[#0F766E]' : 'border-white bg-[#CBD5E1]'}`} />
                <div className="text-sm">
                  <p className="font-bold text-[#111827]">{formatDate(update.dateTime)}</p>
                  <p className="text-[#64748B]">{formatTime(update.dateTime)}</p>
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif text-xl text-[#111827]">{update.label}</h2>
                    {!isDone && <StatusBadge>Expected</StatusBadge>}
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#0F766E]">{update.location}</p>
                  <p className="mt-1 text-sm leading-relaxed text-[#64748B]">{update.note}</p>
                </div>
              </motion.article>
            )
          })}
        </div>
      </div>
    </motion.main>
  )
}

function CheckoutPage({ user, profile, cartItems, clearCart }) {
  const navigate = useNavigate()
  const [address, setAddress] = useState({
    fullName: profile?.name || user?.displayName || '',
    phone: user?.phoneNumber || '',
    addressLine: '',
    city: '',
    state: '',
    pincode: '',
  })
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const totals = calculateCart(cartItems)

  const savePaidOrder = async (razorpayResponse) => {
    const placedAt = new Date()
    const orderPayload = {
      userId: user.uid,
      items: cartItems.map((item) => ({
        key: item.key,
        productId: item.id,
        name: item.name,
        image: item.image,
        color: item.color,
        size: item.size,
        quantity: item.quantity,
        discountPrice: item.discountPrice,
        originalPrice: item.originalPrice,
      })),
      amount: totals,
      address,
      paymentStatus: 'success',
      deliveryStatus: 'confirmed',
      payment: {
        provider: 'razorpay',
        keyId: RAZORPAY_KEY_ID,
        razorpayPaymentId: razorpayResponse.razorpay_payment_id || '',
        razorpayOrderId: razorpayResponse.razorpay_order_id || '',
        razorpaySignature: razorpayResponse.razorpay_signature || '',
      },
      timeline: buildTimeline(placedAt, address),
      timestamps: {
        placedAt: placedAt.toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      createdAt: serverTimestamp(),
    }

    const orderRef = await addDoc(collection(db, 'orders'), orderPayload)
    return orderRef.id
  }

  const placeOrder = async (event) => {
    event.preventDefault()

    if (!cartItems.length) {
      setMessage('Your cart is empty.')
      return
    }

    setBusy(true)
    setMessage('')

    const loaded = await loadRazorpayScript()
    if (!loaded) {
      setMessage('Razorpay checkout could not be loaded. Check your network and try again.')
      setBusy(false)
      return
    }

    const options = {
      key: RAZORPAY_KEY_ID,
      amount: totals.total * 100,
      currency: 'INR',
      name: 'Fashion Store Demo',
      description: `${cartItems.length} item checkout`,
      image: `${window.location.origin}${import.meta.env.BASE_URL}images/fashion-logo.png`,
      prefill: {
        name: address.fullName,
        email: user.email || '',
        contact: address.phone,
      },
      notes: {
        userId: user.uid,
        city: address.city,
        pincode: address.pincode,
      },
      theme: { color: '#111827' },
      modal: {
        ondismiss: () => {
          setBusy(false)
          setMessage('Payment popup closed before completion.')
        },
      },
      handler: async (response) => {
        try {
          const orderId = await savePaidOrder(response)
          clearCart()
          navigate(`/order/${orderId}`)
        } catch (error) {
          setMessage(parseFirebaseError(error))
        } finally {
          setBusy(false)
        }
      },
    }

    const checkout = new window.Razorpay(options)
    checkout.open()
  }

  if (!cartItems.length) return <Navigate to="/cart" replace />

  return (
    <motion.main className="mx-auto grid w-[95%] max-w-7xl gap-6 py-8 lg:grid-cols-[1fr_360px]" {...fadeSlide}>
      <section className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F766E]">Checkout</p>
        <h1 className="mt-1 font-serif text-4xl font-semibold text-[#111827]">Delivery Address</h1>

        <form onSubmit={placeOrder} className="mt-6 grid gap-4 sm:grid-cols-2">
          {[
            ['fullName', 'Full name'],
            ['phone', 'Phone'],
            ['city', 'City'],
            ['state', 'State'],
            ['pincode', 'Pincode'],
          ].map(([key, label]) => (
            <label key={key} className="block text-sm font-semibold text-[#334155]">
              {label}
              <input
                value={address[key]}
                onChange={(event) => setAddress((prev) => ({ ...prev, [key]: event.target.value }))}
                required
                className="mt-1 w-full rounded-lg border border-[#111827]/10 px-3 py-3 outline-none focus:border-[#0F766E] focus:ring-4 focus:ring-[#0F766E]/10"
              />
            </label>
          ))}
          <label className="block text-sm font-semibold text-[#334155] sm:col-span-2">
            Address
            <textarea
              value={address.addressLine}
              onChange={(event) => setAddress((prev) => ({ ...prev, addressLine: event.target.value }))}
              required
              rows="4"
              className="mt-1 w-full resize-none rounded-lg border border-[#111827]/10 px-3 py-3 outline-none focus:border-[#0F766E] focus:ring-4 focus:ring-[#0F766E]/10"
            />
          </label>
          {message && <p className="rounded-lg bg-[#FFF1F2] px-3 py-2 text-sm font-semibold text-[#BE123C] sm:col-span-2">{message}</p>}
          <motion.button type="submit" disabled={busy} className="sm:col-span-2 flex items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-[#94A3B8]" whileTap={{ scale: 0.98 }}>
            <Icon name="card" className="h-4 w-4" />
            {busy ? 'Opening Razorpay' : 'Place Order'}
          </motion.button>
        </form>
      </section>
      <OrderSummary cartItems={cartItems} />
    </motion.main>
  )
}

function ReturnRequestPage({ user, orders, ordersLoading }) {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const order = orders.find((item) => item.id === orderId)
  const [reason, setReason] = useState(returnReasons[0])
  const [refundMode, setRefundMode] = useState('UPI')
  const [refundDetails, setRefundDetails] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  if (ordersLoading) return <PageLoader text="Loading order" />
  if (!order) return <Navigate to="/orders" replace />

  const submitReturn = async (event) => {
    event.preventDefault()
    setBusy(true)
    setMessage('')

    try {
      const now = new Date()
      const returnRef = await addDoc(collection(db, 'returns'), {
        userId: user.uid,
        orderId: order.id,
        items: order.items || [],
        reason,
        refundMode,
        refundDetails,
        status: 'requested',
        paymentStatus: 'refund_pending',
        timestamps: {
          requestedAt: now.toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        createdAt: serverTimestamp(),
      })
      navigate(`/return-success/${returnRef.id}`)
    } catch (error) {
      setMessage(parseFirebaseError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <motion.main className="mx-auto grid w-[95%] max-w-6xl gap-6 py-8 lg:grid-cols-[0.9fr_1.1fr]" {...fadeSlide}>
      <aside className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#BE123C]">Return Product</p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-[#111827]">Order {order.id.slice(0, 10)}</h1>
        <div className="mt-5 space-y-3">
          {order.items?.map((item) => (
            <div key={item.key || item.productId} className="flex gap-3 rounded-lg bg-[#F8FAFC] p-3">
              <img src={item.image} alt={item.name} className="h-20 w-16 rounded-md object-cover" />
              <div>
                <p className="font-serif text-lg text-[#111827]">{item.name}</p>
                <p className="text-sm text-[#64748B]">
                  {item.color} / Size {item.size}
                </p>
              </div>
            </div>
          ))}
        </div>
      </aside>

      <section className="rounded-lg border border-[#111827]/10 bg-white p-5 shadow-sm sm:p-7">
        <form onSubmit={submitReturn} className="space-y-6">
          <div>
            <p className="text-sm font-bold text-[#111827]">Select reason</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {returnReasons.map((item) => (
                <label key={item} className={`rounded-lg border p-3 text-sm font-semibold transition ${reason === item ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]' : 'border-[#111827]/10 text-[#334155]'}`}>
                  <input type="radio" name="reason" value={item} checked={reason === item} onChange={(event) => setReason(event.target.value)} className="mr-2" />
                  {item}
                </label>
              ))}
            </div>
          </div>

          <div>
            <p className="text-sm font-bold text-[#111827]">Refund details</p>
            <div className="mt-3 grid grid-cols-2 rounded-lg bg-[#F1F5F9] p-1">
              {['UPI', 'Bank'].map((item) => (
                <button key={item} type="button" onClick={() => setRefundMode(item)} className={`rounded-md px-3 py-2 text-sm font-bold ${refundMode === item ? 'bg-white text-[#111827] shadow-sm' : 'text-[#64748B]'}`}>
                  {item}
                </button>
              ))}
            </div>
            <textarea
              value={refundDetails}
              onChange={(event) => setRefundDetails(event.target.value)}
              required
              rows="5"
              className="mt-3 w-full resize-none rounded-lg border border-[#111827]/10 px-3 py-3 outline-none focus:border-[#BE123C] focus:ring-4 focus:ring-[#BE123C]/10"
              placeholder={refundMode === 'UPI' ? 'Enter UPI ID' : 'Account number, IFSC, account holder name'}
            />
          </div>

          {message && <p className="rounded-lg bg-[#FFF1F2] px-3 py-2 text-sm font-semibold text-[#BE123C]">{message}</p>}
          <motion.button type="submit" disabled={busy} className="w-full rounded-lg bg-[#BE123C] px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-[#FDA4AF]" whileTap={{ scale: 0.98 }}>
            {busy ? 'Submitting' : 'Submit return'}
          </motion.button>
        </form>
      </section>
    </motion.main>
  )
}

function ReturnSuccessPage() {
  const { returnId } = useParams()

  return (
    <motion.main className="mx-auto flex min-h-[560px] w-[95%] max-w-3xl items-center justify-center py-8" {...fadeSlide}>
      <section className="w-full rounded-lg border border-[#111827]/10 bg-white p-8 text-center shadow-sm">
        <div className="success-check mx-auto">
          <svg viewBox="0 0 52 52" aria-hidden="true">
            <circle className="success-circle" cx="26" cy="26" r="24" />
            <path className="success-tick" d="M15 27l7 7 15-17" />
          </svg>
        </div>
        <h1 className="mt-6 font-serif text-4xl font-semibold text-[#111827]">Return request submitted</h1>
        <p className="mt-3 text-[#64748B]">Request ID {returnId}</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/orders" className="rounded-lg bg-[#111827] px-4 py-3 text-sm font-bold text-white">
            Back to orders
          </Link>
          <Link to="/account" className="rounded-lg border border-[#111827]/10 px-4 py-3 text-sm font-bold text-[#111827]">
            Account
          </Link>
        </div>
      </section>
    </motion.main>
  )
}

function Footer() {
  return (
    <footer className="mt-8 border-t border-[#111827]/10 bg-white">
      <div className="mx-auto grid w-[95%] max-w-7xl gap-6 py-8 sm:grid-cols-3">
        <div>
          <h2 className="font-serif text-xl font-semibold text-[#111827]">Fashion Store Demo</h2>
          <p className="mt-2 text-sm text-[#64748B]">Customer commerce experience with Firebase and Razorpay.</p>
        </div>
        <div>
          <p className="text-sm font-bold text-[#111827]">Support</p>
          <p className="mt-2 text-sm text-[#64748B]">hello@fashionstoredemo.com</p>
          <p className="text-sm text-[#64748B]">+91 90000 00000</p>
        </div>
        <div>
          <p className="text-sm font-bold text-[#111827]">Customer</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link to="/orders" className="rounded-md bg-[#F1F5F9] px-3 py-2 text-sm font-semibold text-[#334155]">
              Orders
            </Link>
            <Link to="/account" className="rounded-md bg-[#F1F5F9] px-3 py-2 text-sm font-semibold text-[#334155]">
              Account
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}

function App() {
  const location = useLocation()
  const [isLoading, setIsLoading] = useState(true)
  const [authLoading, setAuthLoading] = useState(true)
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedVariants, setSelectedVariants] = useState(defaultVariantByProduct)
  const [cartItems, setCartItems] = useState([])
  const { orders, ordersLoading, ordersError } = useCustomerOrders(user)
  const returns = useCustomerReturns(user)

  useEffect(() => {
    const timer = window.setTimeout(() => setIsLoading(false), 900)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser)
      setAuthLoading(false)
      if (nextUser) {
        try {
          await ensureUserDocument(nextUser)
        } catch {
          setProfile(null)
        }
      } else {
        setProfile(null)
      }
    })

    return unsubscribe
  }, [])

  useEffect(() => {
    if (!user) return undefined

    return onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
      setProfile(snapshot.exists() ? snapshot.data() : null)
    })
  }, [user])

  const filteredProducts = useMemo(() => {
    const queryText = searchQuery.trim().toLowerCase()
    if (!queryText) return products
    return products.filter((product) => `${product.name} ${product.description} ${product.colors.join(' ')}`.toLowerCase().includes(queryText))
  }, [searchQuery])

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0)

  const setSelectedVariant = (productId, color) => {
    setSelectedVariants((prev) => ({ ...prev, [productId]: color }))
  }

  const addToCart = (product, color, size) => {
    const selectedColor = color || selectedVariants[product.id] || product.colors[0]
    const selectedSize = size || 'M'
    const key = `${product.id}-${selectedColor}-${selectedSize}`
    const image = product.variantImages[selectedColor] || product.image

    setCartItems((prevItems) => {
      const existing = prevItems.find((item) => item.key === key)
      if (existing) {
        return prevItems.map((item) => (item.key === key ? { ...item, quantity: item.quantity + 1 } : item))
      }
      return [...prevItems, { ...product, key, image, color: selectedColor, size: selectedSize, quantity: 1 }]
    })
  }

  const updateQuantity = (key, delta) => {
    setCartItems((prevItems) => prevItems.map((item) => (item.key === key ? { ...item, quantity: item.quantity + delta } : item)).filter((item) => item.quantity > 0))
  }

  const handleLogout = async () => {
    await signOut(auth)
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#111827]">
      <PremiumLoader isVisible={isLoading} />
      <motion.div animate={{ opacity: isLoading ? 0 : 1 }} transition={{ duration: 0.35 }}>
        <Navbar query={searchQuery} setQuery={setSearchQuery} cartCount={cartCount} user={user} onLogout={handleLogout} />
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<HomePage productsList={filteredProducts} selectedVariants={selectedVariants} setSelectedVariant={setSelectedVariant} onAddToCart={addToCart} />} />
            <Route path="/product/:id" element={<ProductDetailsPage onAddToCart={addToCart} selectedVariants={selectedVariants} setSelectedVariant={setSelectedVariant} />} />
            <Route path="/cart" element={<CartPage cartItems={cartItems} updateQuantity={updateQuantity} />} />
            <Route path="/auth" element={<AuthPage user={user} onEnsureUser={ensureUserDocument} />} />
            <Route
              path="/checkout"
              element={
                <ProtectedRoute user={user} authLoading={authLoading}>
                  <CheckoutPage user={user} profile={profile} cartItems={cartItems} clearCart={() => setCartItems([])} />
                </ProtectedRoute>
              }
            />
            <Route
              path="/account"
              element={
                <ProtectedRoute user={user} authLoading={authLoading}>
                  <AccountPage user={user} profile={profile} orders={orders} returns={returns} onLogout={handleLogout} />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders"
              element={
                <ProtectedRoute user={user} authLoading={authLoading}>
                  <OrdersPage orders={orders} ordersLoading={ordersLoading} ordersError={ordersError} />
                </ProtectedRoute>
              }
            />
            <Route
              path="/order/:orderId"
              element={
                <ProtectedRoute user={user} authLoading={authLoading}>
                  <OrderDetailsPage orders={orders} ordersLoading={ordersLoading} />
                </ProtectedRoute>
              }
            />
            <Route
              path="/order/:orderId/updates"
              element={
                <ProtectedRoute user={user} authLoading={authLoading}>
                  <UpdatesPage orders={orders} ordersLoading={ordersLoading} />
                </ProtectedRoute>
              }
            />
            <Route
              path="/order/:orderId/return"
              element={
                <ProtectedRoute user={user} authLoading={authLoading}>
                  <ReturnRequestPage user={user} orders={orders} ordersLoading={ordersLoading} />
                </ProtectedRoute>
              }
            />
            <Route
              path="/return-success/:returnId"
              element={
                <ProtectedRoute user={user} authLoading={authLoading}>
                  <ReturnSuccessPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AnimatePresence>
        <Footer />
      </motion.div>
    </div>
  )
}

export default App
