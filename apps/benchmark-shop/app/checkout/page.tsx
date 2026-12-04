import type { Metadata } from "next";

export const metadata: Metadata = { title: "Checkout" };

const fields = [
  { id: "name", label: "Full name", type: "text", autoComplete: "name" },
  { id: "email", label: "Email", type: "email", autoComplete: "email" },
  { id: "address", label: "Street address", type: "text", autoComplete: "street-address" },
  { id: "city", label: "City", type: "text", autoComplete: "address-level2" },
  { id: "postcode", label: "Postcode", type: "text", autoComplete: "postal-code" },
] as const;

export default function CheckoutPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold">Checkout</h1>
      <form className="mt-6 flex max-w-md flex-col gap-4">
        <fieldset className="flex flex-col gap-4">
          <legend className="text-xl font-semibold">Delivery details</legend>
          {fields.map((f) => (
            <div key={f.id} className="flex flex-col">
              <label htmlFor={f.id}>{f.label}</label>
              <input
                id={f.id}
                name={f.id}
                type={f.type}
                autoComplete={f.autoComplete}
                required
                className="rounded border border-neutral-400 px-2 py-1"
              />
            </div>
          ))}
        </fieldset>
        <button type="submit" className="rounded bg-neutral-900 px-4 py-2 text-white">
          Place order
        </button>
      </form>
    </>
  );
}
