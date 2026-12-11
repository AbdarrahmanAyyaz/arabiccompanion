import React, { useEffect, useId, useRef } from "react";
import { Icon } from "../icons.jsx";

export function Arabic({ children, className = "", ...props }) {
  return (
    <span lang="ar" dir="rtl" className={`arabic ${className}`} {...props}>
      {children}
    </span>
  );
}

export function Button({ children, onClick, variant = "", ...props }) {
  return (
    <button className={`button ${variant}`} onClick={onClick} {...props}>
      {children}
    </button>
  );
}

export function PageTitle({ title, description, children }) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <Icon name="spark" size={30} />
      <span>Arabic Companion</span>
    </div>
  );
}

export function Completion({
  title,
  text,
  primary,
  onPrimary,
  secondary,
  onSecondary,
}) {
  const heading = useRef(null);
  const summaryId = useId();
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <section className="completion">
      <div className="completion-icon">
        <Icon name="spark" size={40} />
      </div>
      <h1 ref={heading} tabIndex={-1} aria-describedby={summaryId}>
        {title}
      </h1>
      <p id={summaryId}>{text}</p>
      <Button onClick={onPrimary}>
        {primary}
        <Icon name="arrow" />
      </Button>
      <button className="text-link" onClick={onSecondary}>
        {secondary}
      </button>
    </section>
  );
}
