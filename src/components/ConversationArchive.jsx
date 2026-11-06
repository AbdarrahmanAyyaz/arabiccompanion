import React from "react";
import { conversationLabel } from "../conversations.js";

export function ConversationArchive({ conversations }) {
  if (!conversations.length) return null;
  return (
    <details className="conversation-archive">
      <summary>Earlier conversations ({conversations.length})</summary>
      <p>
        Saved for reference. These messages are kept out of Noor’s active
        conversation context.
      </p>
      {[...conversations].reverse().map((conversation) => (
        <details className="archived-conversation" key={conversation.id}>
          <summary>{conversationLabel(conversation.session)}</summary>
          {!conversation.session && (
            <p className="archive-warning">
              These older replies may contain incorrect Arabic. Their model was
              not recorded, so they are not treated as checked learning
              material.
            </p>
          )}
          <div className="archive-messages" aria-label="Archived messages">
            {conversation.messages.map((message, index) => (
              <article className={`message ${message.role}`} key={index}>
                <span className="message-byline">
                  {message.role === "assistant"
                    ? "NOOR · EARLIER REPLY"
                    : "YOU"}
                </span>
                <div className="message-content" dir="auto">
                  {message.content}
                </div>
                {message.translation && (
                  <p className="message-translation">{message.translation}</p>
                )}
              </article>
            ))}
          </div>
        </details>
      ))}
    </details>
  );
}
