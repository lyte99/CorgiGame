const $ = (id) => document.getElementById(id);

const MISS_TEXT = {
  ground: "Too low. Jump, then snap.",
  facing: "Close! Face the squirrel.",
  far: "Out of reach.",
};

export function createHud() {
  let messageUntil = 0;
  const setText = (el, text) => {
    if (el.textContent !== text) el.textContent = text;
  };

  return {
    primary: $("primary"),
    restart: $("restart"),

    say(text, seconds) {
      setText($("message"), text);
      messageUntil = performance.now() + seconds * 1000;
    },

    handleEvent(event, sim) {
      const goal = sim.config.goalCatches;
      if (event.type === "miss") this.say(MISS_TEXT[event.reason], 0.9);
      if (event.type === "bump") this.say("Einstein: \"Snap, snap!\"", 1);
      if (event.type === "catch" && event.catches < goal) {
        this.say(`Got it! ${goal - event.catches} to go, and faster now.`, 1.5);
      }
    },

    update(sim, canCatch) {
      setText($("catches"), `${sim.catches} / ${sim.config.goalCatches}`);
      // Round up, so the clock never reads 0.0 while there is time left.
      setText($("time"), (Math.ceil(sim.timeLeft * 10) / 10).toFixed(1));
      $("time").parentElement.classList.toggle("low", sim.timeLeft < 10);
      $("reticle").classList.toggle("ready", canCatch);
      if (performance.now() > messageUntil) setText($("message"), "");
    },

    showGame() {
      $("menu").hidden = true;
      $("hud").hidden = false;
      setText($("menuNote"), "");
    },

    showMenu({ title, text, primary, canRestart = false }) {
      setText($("menuTitle"), title);
      setText($("menuText"), text);
      setText(this.primary, primary);
      this.restart.hidden = !canRestart;
      setText($("message"), "");
      $("menu").hidden = false;
    },

    note(text) {
      setText($("menuNote"), text);
    },
  };
}
