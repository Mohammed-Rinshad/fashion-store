function Loader({ isVisible }) {
  const logoSrc = `${import.meta.env.BASE_URL}images/lora-logo.png`

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#F5E6D3] transition-opacity duration-700 ${
        isVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <div className="flex flex-col items-center gap-6">
        <div className="loader-circle h-44 w-44 rounded-full border border-[#6B3E2E]/20 bg-white/60 p-4 shadow-2xl backdrop-blur-sm">
          <img
            src={logoSrc}
            alt="LORA Logo"
            className="loader-logo h-full w-full rounded-full object-cover"
          />
        </div>
        <p className="font-serif text-lg tracking-wide text-[#6B3E2E]">
          The Women&apos;s Attire
        </p>
      </div>
    </div>
  )
}

export default Loader
