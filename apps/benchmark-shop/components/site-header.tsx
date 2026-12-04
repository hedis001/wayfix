import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="border-b border-neutral-200">
      <nav aria-label="Main" className="mx-auto flex max-w-5xl items-center gap-6 px-6 py-4">
        <Link href="/" className="text-lg font-semibold">
          Broken Shop
        </Link>
        <Link href="/products">Products</Link>
        <Link href="/cart" className="ml-auto">
          Cart
        </Link>
        <Link href="/sign-in">Sign in</Link>
      </nav>
    </header>
  );
}
