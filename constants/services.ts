export type Service = {
  id: string;
  name: string;
  category: "braids" | "locs" | "press" | "addon";
  price: number;
  priceLabel: string;
  duration: string;
  description: string;
};

export const SERVICES: Service[] = [
  {
    id: "box-braids",
    name: "Box Braids",
    category: "braids",
    price: 180,
    priceLabel: "from $180",
    duration: "5–8 hrs",
    description: "Classic box braids in any size, tailored to your style.",
  },
  {
    id: "knotless-braids",
    name: "Knotless Braids",
    category: "braids",
    price: 220,
    priceLabel: "from $220",
    duration: "6–9 hrs",
    description: "Lightweight, natural-looking knotless braids.",
  },
  {
    id: "silk-press",
    name: "Silk Press",
    category: "press",
    price: 95,
    priceLabel: "from $95",
    duration: "2–3 hrs",
    description: "Sleek, heat-styled silk press with long-lasting results.",
  },
  {
    id: "starter-locs",
    name: "Starter Locs",
    category: "locs",
    price: 150,
    priceLabel: "from $150",
    duration: "3–5 hrs",
    description: "Begin your loc journey with a professional foundation.",
  },
  {
    id: "deep-condition",
    name: "Deep Conditioning",
    category: "addon",
    price: 25,
    priceLabel: "+$25",
    duration: "30 min",
    description: "Intensive moisture treatment for healthy hair.",
  },
  {
    id: "scalp-treatment",
    name: "Scalp Treatment",
    category: "addon",
    price: 20,
    priceLabel: "+$20",
    duration: "20 min",
    description: "Targeted scalp care to promote healthy growth.",
  },
];

export const FEATURED_SERVICES = SERVICES.filter((s) => s.category !== "addon");

export const BUSINESS_INFO = {
  name: "ZahBeauty",
  stylist: "Freedza Vilfranc",
  location: "Babylon, Long Island, NY",
  phone: "347-339-3046",
  email: "zahbeauty3@gmail.com",
  hours: "Wed–Sat, 9am–10pm",
  instagram: "zahbeauty",
  tiktok: "zahbeauty",
  pinterest: "zahbeauty",
};
