import type { Metadata } from "next";
import Link from "next/link";
import { formatPrice, products } from "@/lib/products";

export const metadata: Metadata = { title: "Products" };

export default function ProductsPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold">Products</h1>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {products.map((p) => (
          <li key={p.id} className="rounded border border-neutral-200 p-4">
            <h2 className="font-medium">
              <Link href={`/products/${p.id}`} className="underline">
                {p.name}
              </Link>
            </h2>
            <p className="text-neutral-700">{p.description}</p>
            <p className="mt-2">{formatPrice(p.price)}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
