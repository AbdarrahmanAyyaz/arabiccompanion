import React, { useEffect, useId, useRef, useState } from "react";
import { Arabic, Button } from "./ui.jsx";
import { Icon } from "../icons.jsx";
import {
  validDailyPractice,
  startDailyPractice,
  resolveDailyTask,
  gradeDailyPractice,
  advanceDailyPractice,
  buildDailySpeakingPrompt,
  markDailySpeakingOpened,
} from "../daily-practice.js";
import "../daily-practice.css";

const forms = ["Pronoun", "Past", "Present", "Command"];
const speakingSteps = [...forms, "Speak with Noor"];
const tenseNames = {
  past: "Past · الْمَاضِي",
  present: "Present · الْمُضَارِع",
  imperative: "Command · الْأَمْر",
};
export function DailyPractice({ data, update, speak, onTalk }) {
  const heading = useRef(null);
  const moveFocus = useRef(false);
  const recapId = useId();
  const steps = onTalk ? speakingSteps : forms;
  const saved = data.dailyPractice;
  const session = saved && validDailyPractice(saved) ? saved : null;
  const [confirmNew, setConfirmNew] = useState(false);
  const task = resolveDailyTask(session);
  const result = session?.results[session.index];
  const complete = session?.index === forms.length;
  const recalled = session?.results.filter((item) => item.correct).length ?? 0;

  useEffect(() => {
    if (!moveFocus.current || !heading.current) return;
    moveFocus.current = false;
    heading.current.focus();
  }, [session]);

  function updateRound(change) {
    moveFocus.current = true;
    update(change);
  }

  function start() {
    const identity = { id: crypto.randomUUID(), now: Date.now() };
    updateRound((state) => startDailyPractice(state, identity));
    setConfirmNew(false);
  }
  function handoff() {
    const prompt = buildDailySpeakingPrompt(session);
    if (!prompt) return;
    const now = Date.now();
    update((state) => markDailySpeakingOpened(state, session.id, now));
    onTalk(prompt);
  }
  return (
    <section className="daily-practice" aria-label="Guided daily practice">
      <div className="daily-heading">
        <div className="daily-heading-icon">
          <Icon name="leaf" size={23} />
        </div>
        <div>
          <h2>
            {onTalk ? "A few forms, then your voice." : "Daily grammar warm-up"}
          </h2>
          <p>
            {onTalk
              ? "About five minutes · Pronouns, verbs, and a little conversation."
              : "Four short checks on pronouns and verb forms."}
          </p>
        </div>
      </div>
      <ol className="daily-steps" aria-label="Your practice plan">
        {steps.map((label, index) => (
          <li
            key={label}
            className={
              session && index < session.index
                ? "done"
                : session && index === session.index
                  ? "current"
                  : ""
            }
            aria-current={
              session && index === session.index ? "step" : undefined
            }
          >
            <span>
              {session && index < session.index ? (
                <Icon name="check" size={12} />
              ) : (
                index + 1
              )}
            </span>
            {label}
          </li>
        ))}
      </ol>
      {!session ? (
        <div className="daily-intro">
          <p>
            {onTalk
              ? "A small plan built from your practice: revisit missed forms, rotate new ones, then use them aloud with Noor."
              : "Revisit missed forms and try new ones as you practice."}
          </p>
          <Button onClick={start}>
            Start today’s practice
            <Icon name="arrow" size={17} />
          </Button>
          <span className="daily-small-note">
            Your round resumes here after a reload.
          </span>
        </div>
      ) : complete ? (
        <div className="daily-speaking">
          {onTalk && (
            <span className="small-label">READY TO USE IT OUT LOUD</span>
          )}
          <h3 ref={heading} tabIndex={-1} aria-describedby={recapId}>
            {onTalk
              ? "Your words have somewhere to go."
              : "Daily practice complete"}
          </h3>
          <p id={recapId}>
            You got {recalled} of {forms.length} checks correct.
            {onTalk && " Now use these forms in a short conversation."}
          </p>
          <div className="daily-recap">
            {session.taskIds.map((id, index) => {
              const item = resolveDailyTask(session, index),
                checked = session.results[index];
              return (
                <div key={id}>
                  <div>
                    <span>
                      {item.kind === "pronoun"
                        ? "Pronoun"
                        : `${item.verb.meaning} · ${steps[index]}`}
                    </span>
                    <small>
                      {checked.correct
                        ? "Correct"
                        : checked.skipped
                          ? "Skipped · revisit"
                          : "Missed · revisit"}
                    </small>
                  </div>
                  <Arabic>{item.answer}</Arabic>
                  <button
                    className="sound-button"
                    aria-label={`Hear ${item.kind === "pronoun" ? item.pronoun.english : item.verb.meaning}`}
                    onClick={() => speak(item.answer)}
                  >
                    <Icon name="sound" size={16} />
                  </button>
                </div>
              );
            })}
          </div>
          {onTalk && (
            <>
              <Button onClick={handoff}>
                Practice speaking with Noor
                <Icon name="chat" size={17} />
              </Button>
              <p className="daily-small-note">
                A speaking prompt will open for you to review and send. Noor
                will ask one short question at a time. Voice transcripts are not
                pronunciation scores.
              </p>
              {session.speakingOpenedAt !== null && (
                <p className="daily-opened" role="status">
                  Your speaking draft has been opened. You can open it again.
                </p>
              )}
            </>
          )}
        </div>
      ) : (
        <>
          <div className="daily-round-meta">
            <span>
              Step {session.index + 1} of {steps.length}
            </span>
            <span>Saved round · Resume at your own pace</span>
          </div>
          <DailyTask
            key={`${session.id}:${task.id}`}
            task={task}
            result={result}
            sessionId={session.id}
            update={updateRound}
            heading={heading}
            speak={speak}
            advanceLabel={
              task.mode === "imperative"
                ? onTalk
                  ? "Use it in conversation"
                  : "See practice recap"
                : "Continue"
            }
          />
        </>
      )}
      {session && (
        <div className="daily-footer">
          {confirmNew ? (
            <div className="daily-new-confirm">
              <p>
                Start a new round? Your recorded practice counts stay saved.
              </p>
              <button
                className="text-link"
                onClick={() => setConfirmNew(false)}
              >
                Keep this round
              </button>
              <button className="text-link" onClick={start}>
                Start a new round
              </button>
            </div>
          ) : (
            <button className="text-link" onClick={() => setConfirmNew(true)}>
              Start a new round
            </button>
          )}
          <span>Practice evidence, at your pace.</span>
        </div>
      )}
    </section>
  );
}
function DailyTask({
  task,
  result,
  sessionId,
  update,
  heading,
  speak,
  advanceLabel,
}) {
  const [input, setInput] = useState("");
  const inputId = useId();
  const cueId = inputId + "-cue";
  const answerId = inputId + "-answer";
  const explanationId = inputId + "-explanation";
  function check(event) {
    event?.preventDefault();
    update((state) =>
      gradeDailyPractice(state, { sessionId, taskId: task.id, input }),
    );
  }
  function skip() {
    update((state) =>
      gradeDailyPractice(state, { sessionId, taskId: task.id, skipped: true }),
    );
  }
  return (
    <form className="daily-task" onSubmit={check}>
      <span className="small-label">
        {task.kind === "pronoun" ? "FIND THE PERSON" : tenseNames[task.mode]}
      </span>
      <h3
        ref={result ? undefined : heading}
        tabIndex={-1}
        aria-describedby={task.kind === "verb" ? cueId : undefined}
      >
        {task.kind === "pronoun" ? (
          `How do you say “${task.pronoun.english}”?`
        ) : (
          <>
            Say “{task.verb.meaning}” for <Arabic>{task.pronoun.arabic}</Arabic>
            .
          </>
        )}
      </h3>
      {task.kind === "verb" && (
        <p className="daily-task-cue" id={cueId}>
          {task.pronoun.english} · Say the form aloud, then type it.
        </p>
      )}
      {task.kind === "pronoun" ? (
        <div
          className="daily-pronoun-options"
          role="group"
          aria-label="Arabic pronoun choices"
        >
          {task.options.map((option) => (
            <button
              type="button"
              key={option.id}
              aria-pressed={input === option.id}
              disabled={!!result}
              className={`${input === option.id ? "chosen" : ""} ${result && option.arabic === task.answer ? "correct" : ""}`}
              onClick={() => setInput(option.id)}
            >
              <Arabic>{option.arabic}</Arabic>
            </button>
          ))}
        </div>
      ) : (
        <label className="daily-answer-label" htmlFor={inputId}>
          Your Arabic form
          <input
            id={inputId}
            className="arabic"
            lang="ar"
            dir="rtl"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            readOnly={!!result}
            maxLength={100}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="اكتب هنا"
          />
          <span>
            Vowel marks are optional; any marks you include must be correct.
          </span>
        </label>
      )}
      {!result ? (
        <div className="daily-task-actions">
          <Button type="submit" disabled={!input.trim()}>
            Check answer
            <Icon name="check" size={17} />
          </Button>
          <button type="button" className="text-link" onClick={skip}>
            Skip and see the answer
          </button>
        </div>
      ) : (
        <div
          className={`daily-feedback ${result.correct ? "correct" : "revisit"}`}
        >
          <h4
            ref={heading}
            tabIndex={-1}
            aria-describedby={`${answerId} ${explanationId}`}
          >
            {result.correct
              ? task.kind === "pronoun"
                ? "That’s the pronoun."
                : "The spelling matches."
              : result.skipped
                ? "A form to revisit."
                : "A little adjustment."}
          </h4>
          <div>
            <Arabic id={answerId}>{task.answer}</Arabic>
            <button
              className="sound-button"
              type="button"
              aria-label="Hear the reviewed answer"
              onClick={() => speak(task.answer)}
            >
              <Icon name="sound" size={17} />
            </button>
          </div>
          <p id={explanationId}>
            {task.kind === "pronoun"
              ? task.pronoun.english
              : result.correct
                ? "Omitted vowel marks are accepted. This is spelling practice, not a full vowel or pronunciation assessment."
                : "Say the reviewed form aloud once before continuing."}
          </p>
          <Button
            type="button"
            onClick={() =>
              update((state) => advanceDailyPractice(state, sessionId, task.id))
            }
          >
            {advanceLabel}
            <Icon name="arrow" size={17} />
          </Button>
        </div>
      )}
    </form>
  );
}
