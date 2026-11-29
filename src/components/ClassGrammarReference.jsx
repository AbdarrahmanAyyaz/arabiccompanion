import React, { useEffect, useState } from "react";
import { apiFetch } from "../api.js";

function ReferenceBlock({ block, title }) {
  switch (block.type) {
    case "heading":
      return <h3 dir="auto">{block.text}</h3>;
    case "list":
      return (
        <ul>
          {block.items.map((item, index) => (
            <li key={index} dir="auto">
              {item}
            </li>
          ))}
        </ul>
      );
    case "table":
      return (
        <div
          className="class-reference-table"
          role="region"
          tabIndex={0}
          aria-label={`${title} table`}
        >
          <table>
            <thead>
              <tr>
                {block.header.map((cell, index) => (
                  <th key={index} scope="col" dir="auto">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, columnIndex) => (
                    <td key={columnIndex} dir="auto">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return <p dir="auto">{block.text}</p>;
  }
}

export function ClassGrammarReference() {
  const [sections, setSections] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiFetch("/api/grammar/class-reference", { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404)
          throw new Error(
            "The class grammar reference is unavailable on this device.",
          );
        if (!response.ok) throw new Error("Couldn’t load the class reference.");
        const reference = await response.json();
        if (!Array.isArray(reference.sections))
          throw new Error("Couldn’t read the class reference.");
        if (!controller.signal.aborted) setSections(reference.sections);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="class-reference" aria-label="Class grammar reference">
      <h2>Class grammar reference</h2>
      <p>Silsilat al-Lisān Books 1 and 2 · class and tutoring notes</p>
      {error ? (
        <p role="alert">{error}</p>
      ) : sections ? (
        <div className="book2-guides">
          {sections.map(({ title, blocks }) => (
            <details key={title} className="book2-guide" name="class-grammar">
              <summary dir="auto">{title}</summary>
              {blocks.map((block, index) => (
                <ReferenceBlock key={index} block={block} title={title} />
              ))}
            </details>
          ))}
        </div>
      ) : (
        <p role="status">Opening your class notes…</p>
      )}
    </section>
  );
}
