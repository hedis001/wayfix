import Link from "next/link";
import { formatPrice, products } from "@/lib/products";

export default function HomePage() {
  const featured = products.slice(0, 2);
  return (
    <>
      <h1 className="text-3xl font-semibold">Simple things for everyday use</h1>
      <p className="mt-2 text-neutral-700">Small batch homeware, shipped across the EU.</p>
      <section aria-labelledby="featured-heading" className="mt-10">
        <h2 id="featured-heading" className="text-xl font-semibold">
          Featured
        </h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {featured.map((p) => (
            <li key={p.id} className="rounded border border-neutral-200 p-4">
              <Link href={`/products/${p.id}`} className="font-medium underline">
                {p.name}
              </Link>
              <p>{formatPrice(p.price)}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
