"use client";

import { useEffect, useId, useRef, useState } from "react";

type Box = { x: number; y: number; width: number; height: number };

/**
 * The page screenshot with the affected element outlined, scrolled so the element is in view.
 * The scroll area is focusable so keyboard users can pan it, and a text description says where
 * the element is for people who cannot see the image.
 */
export function ElementHighlighter({
  src,
  width,
  height,
  box,
  selector,
}: {
  src: string;
  width: number;
  height: number;
  box: Box;
  selector: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const captionId = useId();

  useEffect(() => {
    const area = scrollRef.current;
    const target = boxRef.current;
    if (!area || !target) return;
    area.scrollTop = target.offsetTop - area.clientHeight / 2 + target.offsetHeight / 2;
    area.scrollLeft = target.offsetLeft - area.clientWidth / 2 + target.offsetWidth / 2;
  }, [zoomed]);

  const pct = (value: number, of: number) => `${(value / of) * 100}%`;

  return (
    <figure className="flex flex-col gap-2">
      <div
        ref={scrollRef}
        role="region"
        aria-label="Page screenshot with the element outlined"
        aria-describedby={captionId}
        tabIndex={0}
        className="max-h-96 overflow-auto rounded border border-neutral-300 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900"
      >
        <div
          className="relative"
          style={{ width: zoomed ? "200%" : "100%", aspectRatio: `${width} / ${height}` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- private, already-sized screenshot */}
          <img src={src} alt="" className="absolute inset-0 h-full w-full" />
          <div
            ref={boxRef}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-sm outline-3 outline-fuchsia-600 ring-4 ring-white/80"
            style={{
              left: pct(box.x, width),
              top: pct(box.y, height),
              width: pct(Math.max(box.width, 4), width),
              height: pct(Math.max(box.height, 4), height),
            }}
          />
        </div>
      </div>
      <figcaption
        id={captionId}
        className="flex flex-wrap items-center justify-between gap-2 text-sm text-neutral-700 dark:text-neutral-300"
      >
        <span>
          Outlined: <code className="break-all">{selector}</code>, {Math.round(box.y)} px from the
          top of the page, {box.width} × {box.height} px.
        </span>
        <button
          type="button"
          aria-pressed={zoomed}
          onClick={() => setZoomed((z) => !z)}
          className="min-h-11 rounded-md border border-neutral-500 px-3 font-medium"
        >
          Zoom in
        </button>
      </figcaption>
    </figure>
  );
}
