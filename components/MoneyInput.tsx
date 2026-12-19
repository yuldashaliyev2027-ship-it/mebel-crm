"use client";

import { useState } from "react";
import { parseSum } from "@/lib/leads";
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
      onBlur={() => setText(fmt(parseSum(text)))}
    />
  );
}
