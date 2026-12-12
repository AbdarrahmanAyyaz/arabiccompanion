const text = (value) => typeof value === "string" && value.trim() !== "";
const list = (value, check) =>
  Array.isArray(value) && value.length > 0 && value.every(check);

function validReading(item) {
  if (
    !item ||
    !text(item.id) ||
    !text(item.title) ||
    !text(item.titleArabic) ||
    (item.locator !== undefined && !text(item.locator)) ||
    !list(
      item.questions,
      (question) => question && text(question.arabic) && text(question.answer),
    )
  )
    return false;

  if (item.kind === "dialogue")
    return (
      list(
        item.turns,
        (turn) =>
          turn &&
          text(turn.speaker) &&
          text(turn.speakerEnglish) &&
          text(turn.arabic) &&
          text(turn.english),
      ) &&
      list(item.grammar, text) &&
      text(item.personalTitleArabic) &&
      list(item.personal, text)
    );

  return (
    item.kind === "reading" &&
    text(item.arabic) &&
    text(item.english) &&
    text(item.grammarTitle) &&
    list(item.grammarExamples, text)
  );
}

export function validBook3Dialogues(payload) {
  return (
    payload?.version === 1 &&
    text(payload.source) &&
    list(payload.items, validReading) &&
    new Set(payload.items.map(({ id }) => id)).size === payload.items.length
  );
}
