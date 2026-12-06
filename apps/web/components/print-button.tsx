"use client";

/** Opens the browser's print dialog, where the report can also be saved as a PDF. */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="min-h-11 rounded-md bg-blue-700 px-4 font-medium text-white hover:bg-blue-800 print:hidden"
    >
      Print or save as PDF
    </button>
  );
}
