const baseUrl = import.meta.env.BASE_URL

export const products = [
  {
    id: 1,
    name: 'Midnight Indigo Dress',
    image: `${baseUrl}images/dress-1.png`,
    variantImages: {
      Navy: `${baseUrl}images/dress-1.png`,
      Azure: `${baseUrl}images/dress-9.png`,
    },
    originalPrice: 1999,
    discountPrice: 1499,
    colors: ['Navy', 'Azure'],
    description:
      'A flowy statement silhouette crafted for elevated evening wear with graceful drape and artisanal border details.',
  },
  {
    id: 2,
    name: 'Sky Breeze Dress',
    image: `${baseUrl}images/dress-2.png`,
    variantImages: {
      Sky: `${baseUrl}images/dress-2.png`,
      Ocean: `${baseUrl}images/dress-8.png`,
    },
    originalPrice: 2099,
    discountPrice: 1599,
    colors: ['Sky', 'Ocean'],
    description:
      'Soft and breezy ethnic-inspired flare dress designed for festive brunches and effortless movement.',
  },
  {
    id: 3,
    name: 'Royal Noir Gown',
    image: `${baseUrl}images/dress-3.png`,
    variantImages: {
      Noir: `${baseUrl}images/dress-3.png`,
      Ink: `${baseUrl}images/dress-6.png`,
    },
    originalPrice: 1899,
    discountPrice: 1399,
    colors: ['Noir', 'Ink'],
    description:
      'Minimal polka elegance with a flattering fall, ideal for day-to-evening transitions and chic comfort.',
  },
  {
    id: 4,
    name: 'Emerald Flow Dress',
    image: `${baseUrl}images/dress-4.png`,
    variantImages: {
      Emerald: `${baseUrl}images/dress-4.png`,
      Mint: `${baseUrl}images/dress-7.png`,
    },
    originalPrice: 1999,
    discountPrice: 1499,
    colors: ['Emerald', 'Mint'],
    description:
      'A polished printed midi with a tailored waist tie that balances modern femininity with boutique charm.',
  },
  {
    id: 5,
    name: 'Floral Garden Dress',
    image: `${baseUrl}images/dress-5.png`,
    variantImages: {
      Royal: `${baseUrl}images/dress-5.png`,
      Sunset: `${baseUrl}images/dress-10.png`,
    },
    originalPrice: 2199,
    discountPrice: 1699,
    colors: ['Royal', 'Sunset'],
    description:
      'Regal full-length printed dress with intricate motifs and rich tones for elevated celebration styling.',
  },
  {
    id: 6,
    name: 'Classic Noir Ethnic Dress',
    image: `${baseUrl}images/dress-6.png`,
    variantImages: {
      Noir: `${baseUrl}images/dress-6.png`,
      Obsidian: `${baseUrl}images/dress-3.png`,
    },
    originalPrice: 2199,
    discountPrice: 1699,
    colors: ['Noir', 'Obsidian'],
    description:
      'Heritage-inspired patterning meets modern fit in this statement piece made for standout festive looks.',
  },
  {
    id: 7,
    name: 'Ivory Blossom Dress',
    image: `${baseUrl}images/dress-7.png`,
    variantImages: {
      Ivory: `${baseUrl}images/dress-7.png`,
      Pearl: `${baseUrl}images/dress-2.png`,
    },
    originalPrice: 1799,
    discountPrice: 1299,
    colors: ['Ivory', 'Pearl'],
    description:
      'Crisp and refined polka silhouette with soft structure, delivering contemporary elegance with all-day ease.',
  },
  {
    id: 8,
    name: 'Ocean Dot Dress',
    image: `${baseUrl}images/dress-8.png`,
    variantImages: {
      Ocean: `${baseUrl}images/dress-8.png`,
      Teal: `${baseUrl}images/dress-2.png`,
    },
    originalPrice: 1899,
    discountPrice: 1399,
    colors: ['Ocean', 'Teal'],
    description:
      'A playful floral cotton style with gathered volume and airy comfort for modern everyday dressing.',
  },
  {
    id: 9,
    name: 'Polka Noir Dress',
    image: `${baseUrl}images/dress-9.png`,
    variantImages: {
      Blue: `${baseUrl}images/dress-9.png`,
      Midnight: `${baseUrl}images/dress-1.png`,
    },
    originalPrice: 1999,
    discountPrice: 1499,
    colors: ['Blue', 'Midnight'],
    description:
      'Tiered elegance with handcrafted-inspired motifs and graceful flare for statement-ready boutique appeal.',
  },
  {
    id: 10,
    name: 'Forest Charm Dress',
    image: `${baseUrl}images/dress-10.png`,
    variantImages: {
      Sunset: `${baseUrl}images/dress-10.png`,
      Bloom: `${baseUrl}images/dress-11.png`,
    },
    originalPrice: 1899,
    discountPrice: 1399,
    colors: ['Sunset', 'Bloom'],
    description:
      'Warm botanical print and feminine volume combine to create a vibrant, occasion-ready contemporary look.',
  },
  {
    id: 11,
    name: 'Sunset Bloom Dress',
    image: `${baseUrl}images/dress-11.png`,
    variantImages: {
      Bloom: `${baseUrl}images/dress-11.png`,
      Forest: `${baseUrl}images/dress-4.png`,
    },
    originalPrice: 2099,
    discountPrice: 1599,
    colors: ['Bloom', 'Forest'],
    description:
      'Structured neckline and fluid drape bring premium sophistication to this high-impact printed maxi.',
  },
]

export const sizes = ['S', 'M', 'L', 'XL']
