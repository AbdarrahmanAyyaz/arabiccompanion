import React from "react";
const paths = {
  home: (
    <>
      <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" />
    </>
  ),
  map: (
    <>
      <path d="m9 3-6 3v15l6-3 6 3 6-3V3l-6 3-6-3Z" />
      <path d="M9 3v15M15 6v15" />
    </>
  ),
  leaf: (
    <>
      <path d="M20 3C9 2 3 7 5 14c2 7 14 5 15-11Z" />
      <path d="M4 21 15 9" />
    </>
  ),
  chat: (
    <path d="M21 11a9 9 0 0 1-9 9 10 10 0 0 1-4-.8L3 21l1.7-5A9 9 0 1 1 21 11Z" />
  ),
  book: (
    <>
      <path d="M12 5C8 2 4 3 2 4v16c3-2 7-2 10 0 3-2 7-2 10 0V4c-2-1-6-2-10 1ZM12 5v15" />
    </>
  ),
  settings: (
    <>
      <path d="m10 3-1 3-3 1-3 3 2 3-1 4 4 2 3-1 3 3 3-2v-4l3-2-1-4-3-1-2-4Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  arrow: (
    <>
      <path d="M4 12h16m-6-6 6 6-6 6" />
    </>
  ),
  chevron: <path d="m9 5 7 7-7 7" />,
  "chevron-left": <path d="m15 5-7 7 7 7" />,
  phone: (
    <path d="m7 3 3 5-2 2a15 15 0 0 0 6 6l2-2 5 3-1 4c-9 1-18-8-17-17l4-1Z" />
  ),
  "phone-end": (
    <path d="M3 14v-4c5-5 13-5 18 0v4l-5 1v-4a13 13 0 0 0-8 0v4l-5-1Z" />
  ),
  "mic-off": (
    <>
      <path d="m3 3 18 18M9 9v3a3 3 0 0 0 5.3 1.9M15 9V5a3 3 0 0 0-5.5-1.7M5 10v2a7 7 0 0 0 11.5 5.3M19 12v-2M12 19v3m-4 0h8" />
    </>
  ),
  captions: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M7 9h10M7 14h5" />
    </>
  ),
  sound: (
    <>
      <path d="m11 4-6 5H2v6h3l6 5V4ZM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />
    </>
  ),
  check: <path d="m5 12 4 4L20 5" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  mic: (
    <>
      <rect x="9" y="2" width="6" height="13" rx="3" />
      <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8" />
    </>
  ),
  send: (
    <>
      <path d="m22 2-7 20-4-9-9-4L22 2ZM11 13 22 2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="7.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  back: <path d="M20 12H4m6-6-6 6 6 6" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V6a4 4 0 0 1 8 0v4" />
    </>
  ),
  spark: (
    <>
      <path d="M12 2c1 7 3 9 10 10-7 1-9 3-10 10C11 15 9 13 2 12c7-1 9-3 10-10Z" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 7v5h-5M4 17v-5h5" />
      <path d="M5 7a8 8 0 0 1 13-2l2 2M4 17l2 2a8 8 0 0 0 13-2" />
    </>
  ),
};
export function Icon({ name, size = 20, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name] || paths.spark}
    </svg>
  );
}
