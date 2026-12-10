import React from "react";
import "../word-review.css";

const sizes = [3, 10, 25, 50];

export function ReviewLength({ value, available, onChange, disabled = false }) {
  const lengths =
    value === "all" || sizes.includes(value)
      ? sizes
      : [...sizes, value].sort((a, b) => a - b);
  return (
    <label className="review-length">
      Round length
      <select
        value={value}
        disabled={disabled || available === 0}
        onChange={(event) => {
          const size = event.target.value;
          onChange(size === "all" ? size : Number(size));
        }}
      >
        {lengths.map((size) => (
          <option key={size} value={size}>
            Up to {size} cards
          </option>
        ))}
        <option value="all">All {available.toLocaleString()} cards</option>
      </select>
    </label>
  );
}
