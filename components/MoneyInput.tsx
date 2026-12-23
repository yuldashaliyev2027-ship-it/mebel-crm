"use client";

import { useState } from "react";
import { moneyInput as parseSum } from "@/lib/finance";
import { formatNumber } from "@/lib/format";

/** "1 500 000" ko'rinishida yoziladigan summa maydoni. "15 mln" ham tushunadi. */
export function MoneyInput({
  value,
  onChange,
  id,
  placeholder,
  className = "input",
}: {
  value: number | null | undefined;
  onChange: (n: number | null) => void;
  id?: string;
  placeholder?: string;
  className?: string;
}) {
  const fmt = (n: number | null | undefined) => (n ? formatNumber(n) : "");
  const [text, setText] = useState(fmt(value));
  return (
    <input
      id={id}
      inputMode="numeric"
      className={className}
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseSum(e.target.value));
      }}
      aria-invalid={!!text.trim() && parseSum(text) === null}
      onBlur={() => {
        const n = parseSum(text);
        if (n !== null) setText(n === 0 ? "0" : fmt(n));
      }}
    />
  );
}
