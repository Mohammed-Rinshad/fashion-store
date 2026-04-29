import { Link, NavLink } from 'react-router-dom'

function Navbar({ cartCount, searchQuery, setSearchQuery }) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#6B3E2E]/15 bg-[#F5E6D3]/90 backdrop-blur-md">
      <nav className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link to="/" className="font-serif text-2xl font-semibold tracking-wide text-[#6B3E2E]">
          LORA
        </Link>

        <div className="order-3 w-full sm:order-2 sm:w-[380px]">
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search dresses (Blue, Floral, Noir...)"
            className="w-full rounded-full border border-[#6B3E2E]/20 bg-white px-4 py-2 text-sm text-[#6B3E2E] outline-none ring-[#6B3E2E] transition focus:ring-2"
          />
        </div>

        <div className="order-2 flex items-center gap-5 text-sm font-medium text-[#6B3E2E] sm:order-3">
          <NavLink to="/" className="hover:opacity-80">
            Home
          </NavLink>
          <NavLink to="/cart" className="hover:opacity-80">
            Cart ({cartCount})
          </NavLink>
        </div>
      </nav>
    </header>
  )
}

export default Navbar
