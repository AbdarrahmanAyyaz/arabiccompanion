const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;

// Keep the current learner turn intact. Only history and supplementary context
// are reduced; the full notes and conversation remain in local learner state.
export function buildChatPayload(input, byteLimit = 45000) {
  const payload = {
    ...input,
    messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
    words: [...input.words],
    notes: input.notes.slice(0, 6000),
  };
  let limited =
    input.contextLimited === true ||
    payload.notes.length !== input.notes.length;
  while (bytes(payload) > byteLimit && payload.messages.length > 1) {
    payload.messages.shift();
    limited = true;
  }
  if (bytes(payload) > byteLimit && payload.notes.length > 1000) {
    payload.notes = payload.notes.slice(0, 1000);
    limited = true;
  }
  while (bytes(payload) > byteLimit && payload.words.length) {
    payload.words.pop();
    limited = true;
  }
  payload.contextLimited = limited;
  if (bytes(payload) > byteLimit)
    throw new Error(
      "This message is too large. Please shorten it and try again.",
    );
  return payload;
}
