import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatPrice, getProduct, products } from "@/lib/products";

export function generateStaticParams() {
  return products.map((p) => ({ id: p.id }));
}

export async function generateMetadata({ params }: PageProps<"/products/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: getProduct(id)?.name ?? "Product" };
}

export default async function ProductPage({ params }: PageProps<"/products/[id]">) {
  const { id } = await params;
  const product = getProduct(id);
  if (!product) notFound();

  return (
    <article>
      <h1 className="text-3xl font-semibold">{product.name}</h1>
      <p className="mt-2 text-xl">{formatPrice(product.price)}</p>
      <p className="mt-4 text-neutral-700">{product.description}</p>
      <form className="mt-6 flex items-end gap-3">
        <div className="flex flex-col">
          <label htmlFor="quantity">Quantity</label>
          <input
            id="quantity"
            name="quantity"
            type="number"
            min={1}
            defaultValue={1}
            className="w-20 rounded border border-neutral-400 px-2 py-1"
          />
        </div>
        <button type="submit" className="rounded bg-neutral-900 px-4 py-2 text-white">
          Add to cart
        </button>
      </form>
    </article>
  );
}
