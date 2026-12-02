import { useEffect, useState, type InputHTMLAttributes, type Ref } from "react";

export default function NumberField({
  value,
  onValue,
  ref,
  blankZero = false,
  ...rest
}: {
  value: number;
  onValue: (n: number) => void;
  ref?: Ref<HTMLInputElement>;
  blankZero?: boolean;
} & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type" | "ref"
>) {
  const [text, setText] = useState(
    blankZero && value === 0 ? "" : String(value),
  );
  useEffect(() => {
    if (Number(text) !== value)
      setText(blankZero && value === 0 ? "" : String(value));
  }, [value]);
  return (
    <input
      {...rest}
      ref={ref}
      type="number"
      inputMode="decimal"
      value={text}
      onFocus={(e) => {
        e.target.select();
        rest.onFocus?.(e);
      }}
      onChange={(e) => {
        setText(e.target.value);
        onValue(e.target.value === "" ? 0 : Number(e.target.value));
      }}
      onBlur={(e) => {
        if (text === "" || Number.isNaN(Number(text)))
          setText(blankZero && value === 0 ? "" : String(value));
        rest.onBlur?.(e);
      }}
    />
  );
}
