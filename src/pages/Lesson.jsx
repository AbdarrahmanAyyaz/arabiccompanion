import React, { useState } from "react";
import { chapter, lessonSteps, displayArabic } from "../data.js";
import { Arabic, PageTitle, Button, Completion } from "../components/ui.jsx";
import { WordTile } from "../components/WordTile.jsx";
import { Icon } from "../icons.jsx";
import { studentBuild } from "../app-config.js";

export function Lesson(props) {
  if (props.data.selectedSetId !== "feelings")
    return (
      <>
        <PageTitle
          title="Make these words your own."
          description={
            studentBuild
              ? "Review the flashcards in this collection."
              : "This collection is ready for word practice and conversation. A structured lesson has not been authored for it yet."
          }
        />
        <Button onClick={() => props.navigate("review")}>
          Practice this collection
        </Button>
      </>
    );
  return <FeelingsLesson {...props} />;
}
function FeelingsLesson({ data, update, navigate, speak }) {
  const [step, setStep] = useState(data.lessonStep),
    [answer, setAnswer] = useState(""),
    [complete, setComplete] = useState(false);
  const next = () => {
    setAnswer("");
    if (step === 2) {
      setComplete(true);
      update({ lessonComplete: true, lessonStep: 2 });
    } else {
      setStep(step + 1);
      update({ lessonStep: step + 1 });
    }
  };
  if (complete)
    return (
      <Completion
        title="A little more Arabic is yours."
        text="You practiced feelings, built a sentence, and recalled a useful expression."
        primary={studentBuild ? "Back to practice" : "Try it with Noor"}
        onPrimary={() => navigate(studentBuild ? "practice" : "talk")}
        secondary={studentBuild ? "Review words" : "Back to Home"}
        onSecondary={() => navigate(studentBuild ? "review" : "home")}
      />
    );
  const correct = step === 1 ? "بِالْفَرَحِ" : "أَتَمَنَّى لَكَ التَّوْفِيقَ.";
  return (
    <>
      <button
        className="back-link"
        onClick={() => navigate(studentBuild ? "practice" : "home")}
      >
        <Icon name="back" size={17} />
        {studentBuild ? "Practice" : "Home"}
      </button>
      <PageTitle title="Make room for a little joy." description={chapter} />
      <div className="lesson-stepper">
        {lessonSteps.map((s, i) => (
          <div
            key={s.title}
            className={i === step ? "current" : i < step ? "done" : ""}
            aria-current={i === step ? "step" : undefined}
          >
            <span>{i < step ? <Icon name="check" size={14} /> : i + 1}</span>
            {s.title}
          </div>
        ))}
      </div>
      <section className="learning-panel">
        <span className="small-label">{step + 1} OF 3</span>
        <h2>{lessonSteps[step].title}</h2>
        <p>{lessonSteps[step].description}</p>
        {step === 0 ? (
          <>
            <div className="lesson-words">
              {data.words.slice(0, 4).map((w) => (
                <WordTile
                  key={w.id}
                  word={w}
                  data={data}
                  speak={speak}
                  expanded
                />
              ))}
            </div>
            <Button onClick={next}>
              Let’s build a sentence
              <Icon name="arrow" />
            </Button>
          </>
        ) : (
          <>
            <div className="sentence-question">
              {step === 1 ? (
                <>
                  <span>Complete “I feel joy.”</span>
                  <Arabic>
                    أَشْعُرُ <span className="blank">{answer || "…"}</span>
                  </Arabic>
                </>
              ) : (
                <>
                  <span>How do you say “I wish you success”?</span>
                  <div className="question-leaf">
                    <Icon name="leaf" size={32} />
                  </div>
                </>
              )}
            </div>
            <div className="answer-options">
              {(step === 1
                ? ["الْفَرَحُ", "بِالْفَرَحِ", "الْفَرَحَ"]
                : [
                    "أَشْعُرُ بِالتَّعَبِ.",
                    "أَتَمَنَّى لَكَ التَّوْفِيقَ.",
                    "أَنَا قَلِقٌ.",
                  ]
              ).map((a) => (
                <button
                  className={`${answer === a ? "chosen" : ""} ${answer === correct && a === correct ? "correct" : ""}`}
                  key={a}
                  onClick={() => setAnswer(a)}
                  disabled={answer === correct}
                >
                  <Arabic>{displayArabic(a, data.preferences.vowels)}</Arabic>
                </button>
              ))}
            </div>
            {answer && (
              <div
                className={`feedback ${answer === correct ? "success" : ""}`}
                role="status"
              >
                {answer === correct ? (
                  <>
                    <Icon name="check" />
                    Exactly.{" "}
                    {step === 1
                      ? "The preposition بِـ makes the following noun genitive: بِالْفَرَحِ."
                      : "A thoughtful expression to use with someone."}
                  </>
                ) : (
                  <>
                    A little adjustment:{" "}
                    {step === 1
                      ? "use بِـ before the feeling noun. Try again."
                      : "look for the expression beginning with أَتَمَنَّى. Try again."}
                  </>
                )}
              </div>
            )}
            <Button onClick={next} disabled={answer !== correct}>
              {step === 2 ? "Finish lesson" : "Continue"}
              <Icon name="arrow" />
            </Button>
          </>
        )}
      </section>
      <p className="source-note">
        Original practice based on your class notes · Not a reproduction of the
        textbook lesson.
      </p>
    </>
  );
}
