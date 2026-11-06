import React from "react";
import { Arabic, Button } from "../components/ui.jsx";
import { Icon } from "../icons.jsx";

export function Home({ data, navigate, requestMaterial }) {
  return (
    <>
      <section className="welcome">
        <h1>A little Arabic, every day.</h1>
        <Arabic className="welcome-arabic">خُطْوَةٌ بِخُطْوَةٍ</Arabic>
        <p>
          Pick up where you left off, or see where a conversation takes you.
        </p>
      </section>
      <section className="hero">
        <div className="hero-copy">
          <h2>A little practice. More words of your own.</h2>
          <p>
            Warm up with pronouns and verbs, then use them in a real
            conversation with Noor.
          </p>
          <div className="hero-source">
            <span /> About five minutes · Shaped by your practice
          </div>
          <Button onClick={() => navigate("practice")}>
            {data.dailyPractice ? "Resume daily practice" : "Practice today"}
            <Icon name="arrow" />
          </Button>
        </div>
        <div className="hero-sparkle sparkle-one">✦</div>
        <div className="hero-sparkle sparkle-two">✦</div>
      </section>
      <div className="action-row">
        <section className="action-panel">
          <div className="action-icon sage">
            <Icon name="chat" size={32} />
          </div>
          <div>
            <h2>A conversation, just for you.</h2>
            <p>
              Speak naturally with Noor, or take your time with a written
              conversation.
            </p>
            <div className="action-bottom">
              <Button onClick={() => navigate("live")}>
                Talk live
                <Icon name="arrow" />
              </Button>
              <button className="text-link" onClick={() => navigate("talk")}>
                Open text chat
              </button>
            </div>
          </div>
        </section>
        <section className="action-panel peach">
          <div className="action-icon apricot">
            <Icon name="book" size={32} />
          </div>
          <div>
            <h2>Bring your class with you.</h2>
            <p>Add a photo, paste your notes, or bring in words from Notion.</p>
            <Button onClick={requestMaterial}>
              Add learning material
              <Icon name="arrow" />
            </Button>
          </div>
        </section>
      </div>
    </>
  );
}
