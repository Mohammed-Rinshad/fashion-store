import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import Footer from './components/Footer'
import Loader from './components/Loader'
import Navbar from './components/Navbar'
import ProductCard from './components/ProductCard'
import { products, sizes } from './data/products'

function HomePage({ filteredProducts }) {
  return (
    <>
      <section className="mx-auto w-full max-w-7xl px-4 pb-10 pt-10 sm:px-6">
        <p className="font-serif text-sm uppercase tracking-[0.3em] text-[#6B3E2E]/70">
          LORA
        </p>
        <h1 className="mt-3 font-serif text-5xl text-[#6B3E2E] sm:text-6xl">The Women&apos;s Attire</h1>
        <p className="mt-4 max-w-2xl text-[#6B3E2E]/75">
          Discover premium silhouettes for modern women. Designed for festive moments, everyday elegance, and boutique storefronts.
        </p>
      </section>

      <section id="products" className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="font-serif text-3xl text-[#6B3E2E]">Featured Collection</h2>
          <span className="text-sm font-medium text-[#6B3E2E]/75">
            {filteredProducts.length} styles
          </span>
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
          {filteredProducts.map((product, index) => (
            <ProductCard key={product.id} product={product} index={index} />
          ))}
        </div>
        {!filteredProducts.length && (
          <p className="mt-8 text-center text-[#6B3E2E]/70">No dresses match your search.</p>
        )}
      </section>
    </>
  )
}

function ProductDetailsPage({ onAddToCart }) {
  const { id } = useParams()
  const product = products.find((item) => item.id === Number(id))
  const [selectedSize, setSelectedSize] = useState('M')
  const [selectedColor, setSelectedColor] = useState(product?.colors[0] ?? '')

  if (!product) return <Navigate to="/" replace />

  return (
    <section className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-2">
      <img
        src={product.image}
        alt={product.name}
        className="h-[560px] w-full rounded-2xl object-cover shadow-lg"
      />
      <div className="space-y-5">
        <h2 className="font-serif text-4xl text-[#6B3E2E]">{product.name}</h2>
        <div className="flex items-center gap-3">
          <span className="text-2xl font-semibold text-[#6B3E2E]">₹{product.discountPrice}</span>
          <span className="text-gray-400 line-through">₹{product.originalPrice}</span>
          <span className="rounded-full bg-[#6B3E2E] px-3 py-1 text-xs font-semibold text-[#F5E6D3]">
            ₹500 OFF
          </span>
        </div>
        <p className="leading-relaxed text-[#6B3E2E]/80">{product.description}</p>

        <div>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[#6B3E2E]">Colors</h3>
          <div className="flex flex-wrap gap-2">
            {product.colors.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setSelectedColor(color)}
                className={`rounded-full border px-4 py-2 text-sm ${
                  selectedColor === color
                    ? 'border-[#6B3E2E] bg-[#6B3E2E] text-[#F5E6D3]'
                    : 'border-[#6B3E2E]/30 bg-white text-[#6B3E2E]'
                }`}
              >
                {color}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[#6B3E2E]">Sizes</h3>
          <div className="flex gap-2">
            {sizes.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setSelectedSize(size)}
                className={`h-10 w-10 rounded-full border text-sm ${
                  selectedSize === size
                    ? 'border-[#6B3E2E] bg-[#6B3E2E] text-[#F5E6D3]'
                    : 'border-[#6B3E2E]/30 bg-white text-[#6B3E2E]'
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => onAddToCart(product, selectedSize, selectedColor)}
            className="rounded-full bg-[#6B3E2E] px-6 py-3 text-sm font-semibold text-[#F5E6D3] transition hover:bg-[#5a3326]"
          >
            Add to Cart
          </button>
          <Link
            to="/cart"
            className="rounded-full border border-[#6B3E2E] px-6 py-3 text-sm font-semibold text-[#6B3E2E]"
          >
            Go to Cart
          </Link>
        </div>
      </div>
    </section>
  )
}

function CartPage({ cartItems, updateQuantity }) {
  const total = cartItems.reduce((sum, item) => sum + item.discountPrice * item.quantity, 0)

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <h2 className="font-serif text-4xl text-[#6B3E2E]">Your Cart</h2>
      {!cartItems.length ? (
        <p className="mt-4 text-[#6B3E2E]/75">Your cart is empty. Explore the collection.</p>
      ) : (
        <div className="mt-6 space-y-4">
          {cartItems.map((item) => (
            <article
              key={item.key}
              className="flex flex-col gap-4 rounded-2xl bg-white p-4 shadow-md sm:flex-row sm:items-center"
            >
              <img src={item.image} alt={item.name} className="h-28 w-24 rounded-lg object-cover" />
              <div className="flex-1">
                <h3 className="font-serif text-xl text-[#6B3E2E]">{item.name}</h3>
                <p className="text-sm text-[#6B3E2E]/70">
                  {item.color} | Size {item.size}
                </p>
                <p className="mt-1 font-semibold text-[#6B3E2E]">₹{item.discountPrice}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateQuantity(item.key, -1)}
                  className="h-8 w-8 rounded-full border border-[#6B3E2E]/30 text-[#6B3E2E]"
                >
                  -
                </button>
                <span className="w-6 text-center text-sm font-medium text-[#6B3E2E]">{item.quantity}</span>
                <button
                  type="button"
                  onClick={() => updateQuantity(item.key, 1)}
                  className="h-8 w-8 rounded-full border border-[#6B3E2E]/30 text-[#6B3E2E]"
                >
                  +
                </button>
              </div>
            </article>
          ))}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#6B3E2E] p-5 text-[#F5E6D3]">
            <p className="text-lg font-semibold">Total: ₹{total}</p>
            <button type="button" className="rounded-full bg-[#F5E6D3] px-5 py-2 font-semibold text-[#6B3E2E]">
              Checkout
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function App() {
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [cartItems, setCartItems] = useState([])

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 3800)
    return () => clearTimeout(timer)
  }, [])

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return products
    return products.filter((product) => product.name.toLowerCase().includes(query))
  }, [searchQuery])

  const addToCart = (product, size, color) => {
    const key = `${product.id}-${size}-${color}`
    setCartItems((prevItems) => {
      const existing = prevItems.find((item) => item.key === key)
      if (existing) {
        return prevItems.map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + 1 } : item,
        )
      }
      return [...prevItems, { ...product, key, size, color, quantity: 1 }]
    })
  }

  const updateQuantity = (key, delta) => {
    setCartItems((prevItems) =>
      prevItems
        .map((item) => (item.key === key ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    )
  }

  return (
    <div className="min-h-screen bg-[#F5E6D3] text-[#6B3E2E]">
      <Loader isVisible={isLoading} />
      <div className={`transition-opacity duration-700 ${isLoading ? 'opacity-0' : 'opacity-100'}`}>
        <Navbar
          cartCount={cartItems.reduce((sum, item) => sum + item.quantity, 0)}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
        />

        <main className="scroll-smooth">
          <Routes>
            <Route path="/" element={<HomePage filteredProducts={filteredProducts} />} />
            <Route path="/product/:id" element={<ProductDetailsPage onAddToCart={addToCart} />} />
            <Route
              path="/cart"
              element={<CartPage cartItems={cartItems} updateQuantity={updateQuantity} />}
            />
          </Routes>
        </main>
        <Footer />
      </div>
    </div>
  )
}

export default App
