import { Link } from 'react-router-dom'

function ProductCard({ product, index }) {
  return (
    <article
      className="card-fade group overflow-hidden rounded-2xl bg-white shadow-md transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
      style={{ animationDelay: `${index * 120}ms` }}
    >
      <div className="overflow-hidden">
        <img
          src={product.image}
          alt={product.name}
          className="h-[360px] w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      </div>
      <div className="space-y-3 p-5">
        <h3 className="font-serif text-xl text-[#6B3E2E]">{product.name}</h3>
        <div className="flex items-center gap-3 text-sm">
          <span className="font-semibold text-[#6B3E2E]">₹{product.discountPrice}</span>
          <span className="text-gray-400 line-through">₹{product.originalPrice}</span>
          <span className="rounded-full bg-[#6B3E2E] px-2 py-1 text-xs font-semibold text-[#F5E6D3]">
            ₹500 OFF
          </span>
        </div>
        <Link
          to={`/product/${product.id}`}
          className="inline-block rounded-full bg-[#6B3E2E] px-4 py-2 text-sm font-medium text-[#F5E6D3] transition hover:bg-[#5a3326]"
        >
          View Details
        </Link>
      </div>
    </article>
  )
}

export default ProductCard
