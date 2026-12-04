import type { Metadata } from "next";
import Link from "next/link";
import { formatPrice, getProduct, sampleCart } from "@/lib/products";

export const metadata: Metadata = { title: "Cart" };

export default function CartPage() {
  const lines = sampleCart.flatMap(({ productId, quantity }) => {
    const product = getProduct(productId);
    return product ? [{ product, quantity }] : [];
  });
  const total = lines.reduce((sum, l) => sum + l.product.price * l.quantity, 0);

  return (
    <>
      <h1 className="text-3xl font-semibold">Your cart</h1>
      <table className="mt-6 w-full text-left">
        <caption className="sr-only">Items in your cart</caption>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col">Quantity</th>
            <th scope="col">Price</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ product, quantity }) => (
            <tr key={product.id}>
              <td>{product.name}</td>
              <td>{quantity}</td>
              <td>{formatPrice(product.price * quantity)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2}>
              Total
            </th>
            <td>{formatPrice(total)}</td>
          </tr>
        </tfoot>
      </table>
      <Link
        href="/checkout"
        className="mt-6 inline-block rounded bg-neutral-900 px-4 py-2 text-white"
      >
        Go to checkout
      </Link>
    </>
  );
}
