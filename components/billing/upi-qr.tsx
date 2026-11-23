"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** Renders a QR code (SVG) for the given payload — the UPI deep link. */
export function UpiQr({ value, size = 260 }: { value: string; size?: number }) {
  const [svg, setSvg] = useState<string>("");
  useEffect(() => {
    let alive = true;
    QRCode.toString(value, { type: "svg", errorCorrectionLevel: "M", margin: 1, color: { dark: "#0b0f14", light: "#ffffff" } })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(""));
    return () => {
      alive = false;
    };
  }, [value]);
  return (
    <div className="rounded-2xl bg-white p-3 shadow-lg shadow-emerald-500/10" style={{ width: size, height: size }}>
      {svg ? <div className="h-full w-full [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="h-full w-full animate-pulse rounded bg-gray-200" />}
    </div>
  );
}
