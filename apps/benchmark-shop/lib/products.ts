export type Product = {
  id: string;
  name: string;
  price: number;
  description: string;
};

export const products: Product[] = [
  {
    id: "canvas-tote",
    name: "Canvas tote bag",
    price: 24,
    description: "A sturdy cotton tote with an inside pocket.",
  },
  {
    id: "ceramic-mug",
    name: "Ceramic mug",
    price: 16,
    description: "Hand-glazed stoneware mug, 350 ml.",
  },
  {
    id: "linen-apron",
    name: "Linen apron",
    price: 38,
    description: "Washed linen apron with adjustable straps.",
  },
  {
    id: "olive-wood-board",
    name: "Olive wood board",
    price: 45,
    description: "Serving board cut from a single piece of olive wood.",
  },
];

export const formatPrice = (euros: number) =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(euros);

export const getProduct = (id: string) => products.find((p) => p.id === id);

/** Fixed sample cart until cart state is added. */
export const sampleCart = [
  { productId: "ceramic-mug", quantity: 2 },
  { productId: "canvas-tote", quantity: 1 },
];
