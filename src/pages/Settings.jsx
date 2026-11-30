import React, { useState } from "react";
import { levels } from "../data.js";
import { PageTitle, Button } from "../components/ui.jsx";
import { studentBuild } from "../app-config.js";
import { SonnetConnection } from "../components/SonnetConnection.jsx";
import { GeminiVoiceConnection } from "../components/GeminiVoiceConnection.jsx";
import { AnamConnection } from "../components/AnamConnection.jsx";
import { AccountSyncPanel } from "../components/AccountSyncPanel.jsx";

export function Settings({
  data,
  update,
  notify,
  exportData,
  resetData,
  health,
  checkConnection,
  voiceHealth,
  checkVoiceConnection,
  speak,
  speech,
  accountSync,
}) {
  const [confirm, setConfirm] = useState(false);
  const prefs = data.preferences;
  const toggle = (key) =>
    update((s) => ({
      preferences: { ...s.preferences, [key]: !s.preferences[key] },
    }));
  return (
    <>
      <PageTitle
        title="Make yourself comfortable."
        description="A few small preferences to make Arabic feel more like you."
      />
      <AccountSyncPanel sync={accountSync} exportData={exportData} />
      <section className="settings-section appearance-settings">
        <h2>Appearance</h2>
        <div className="setting-row">
          <div>
            <h3>Dark mode</h3>
            <p>Use a soft, low-light palette for evening study.</p>
          </div>
          <button
            role="switch"
            aria-checked={prefs.darkMode}
            aria-label="Dark mode"
            className={`switch ${prefs.darkMode ? "on" : ""}`}
            onClick={() => toggle("darkMode")}
          >
            <span />
          </button>
        </div>
      </section>
      {!studentBuild &&
        (accountSync.account.mode === "hosted" ? (
          <section className="settings-section">
            <h2>Noor’s connected services</h2>
            <p>
              Text tutor:{" "}
              {health.mode === "live" ? health.model : "checking connection"}.
              Voice:{" "}
              {voiceHealth.mode === "live"
                ? "Gemini connected"
                : "checking connection"}
              .
            </p>
            <p>
              Service keys stay private on the hosted server, separate from your
              learning data.
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                checkConnection();
                checkVoiceConnection();
              }}
            >
              Check connections
            </Button>
          </section>
        ) : (
          <>
            <SonnetConnection
              health={health}
              checkConnection={checkConnection}
            />
            <GeminiVoiceConnection
              health={voiceHealth}
              checkConnection={checkVoiceConnection}
            />
          </>
        ))}
      <div className="voice-preview-action">
        <Button
          variant="secondary"
          disabled={
            speech.preparing ||
            voiceHealth.mode === "loading" ||
            voiceHealth.mode === "unavailable"
          }
          onClick={() =>
            speak(
              "أَهْلًا وَسَهْلًا! هَيَّا نَتَدَرَّبْ عَلَى الْعَرَبِيَّةِ الْفُصْحَى.",
            )
          }
        >
          Test read-aloud voice
        </Button>
        {speech.error && (
          <div className="voice-preview-error">
            <p className="voice-connection-error" role="alert">
              {speech.error}
            </p>
            {voiceHealth.provider === "gemini" &&
              /billing|credits/i.test(speech.error) && (
                <p className="voice-connection-help">
                  <a
                    href="https://aistudio.google.com/billing"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open Gemini billing
                  </a>{" "}
                  for the project that owns this key, then retry the voice test.
                </p>
              )}
          </div>
        )}
      </div>
      {!studentBuild && accountSync.account.mode !== "hosted" && (
        <AnamConnection notify={notify} />
      )}
      <section className="settings-section">
        <h2>Your learning experience</h2>
        {[
          [
            "vowels",
            "Show vowel marks",
            "Keep short vowel marks visible while you read.",
          ],
          [
            "translations",
            "English support",
            "Show translations and short explanations alongside Arabic.",
          ],
          ...(!studentBuild
            ? [
                [
                  "audio",
                  "Read Noor’s replies aloud",
                  "Play replies using your selected voice service.",
                ],
              ]
            : []),
        ].map(([key, title, description]) => (
          <div className="setting-row" key={key}>
            <div>
              <h3>{title}</h3>
              <p>{description}</p>
            </div>
            <button
              role="switch"
              aria-checked={prefs[key]}
              aria-label={title}
              className={`switch ${prefs[key] ? "on" : ""}`}
              onClick={() => toggle(key)}
            >
              <span />
            </button>
          </div>
        ))}
      </section>
      <section className="settings-section">
        <h2>Your practice level</h2>
        <p className="muted">
          Choose the support level that feels right. This is not a proficiency
          assessment.
        </p>
        <div className="level-buttons">
          {levels.map((l) => (
            <button
              key={l.level}
              aria-pressed={data.level === l.level}
              onClick={() => update({ level: l.level })}
            >
              {l.level}
            </button>
          ))}
        </div>
      </section>
      <section className="settings-section">
        <h2>Your space, your data</h2>
        <p className="muted">
          {studentBuild
            ? "Your words and progress are saved in this browser. Read-aloud uses an Arabic voice installed on your device."
            : accountSync.account.mode === "hosted"
              ? "Words, notes, conversations and progress sync to your signed-in account. This browser keeps a private account-specific cache. "
              : "Words, notes, conversations and progress are saved in this browser. Export and import a learning backup to move them between browsers. "}
          {!studentBuild &&
            (voiceHealth.provider === "gemini"
              ? "When you use voice, recordings and spoken replies are processed by Google Gemini."
              : "Voice recognition uses your browser’s speech service.")}
        </p>
        <div className="local-data-summary">
          <span>{data.entries.length} saved entries</span>
          <span>{data.reviews} review answers</span>
          {!studentBuild && (
            <span>
              {data.chat.length +
                data.chatArchive.reduce(
                  (count, item) => count + item.messages.length,
                  0,
                )}{" "}
              conversation messages
            </span>
          )}
        </div>
        <button className="text-link" onClick={exportData}>
          Export my learning data
        </button>
        {accountSync.account.mode !== "hosted" &&
          (confirm ? (
            <div className="reset-confirm">
              <p>
                {studentBuild
                  ? "Clear all saved words and progress on this browser?"
                  : "Clear all saved progress, words, notes, and conversations on this browser?"}
              </p>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Keep my progress
              </Button>
              <Button
                onClick={() => {
                  window.speechSynthesis?.cancel();
                  if (resetData()) setConfirm(false);
                }}
              >
                Clear local data
              </Button>
            </div>
          ) : (
            <button className="text-link" onClick={() => setConfirm(true)}>
              {studentBuild ? "Reset local data" : "Reset this prototype"}
            </button>
          ))}
      </section>
    </>
  );
}
