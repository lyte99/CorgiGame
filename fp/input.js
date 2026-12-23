// InputState turns raw presses into what sim.step() wants and has no DOM
// dependency. bindDesktop() feeds it from keyboard and mouse events.

const MOVE_KEYS = {
  KeyW: [0, 1],
  KeyS: [0, -1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
};
const MAX_PITCH = 1.3;
const START_PITCH = 0.16; // slightly up, so the rail is in view

export class InputState {
  constructor({ sensitivity = 0.0022 } = {}) {
    this.sensitivity = sensitivity;
    this.held = new Set();
    this.reset();
  }

  // Full reset for a new round, including where Murphy is looking.
  reset() {
    this.clear();
    this.yaw = 0;
    this.pitch = START_PITCH;
  }

  // Drop everything held or queued. Called on pause and on losing focus.
  clear() {
    this.held.clear();
    this.jumpQueued = false;
    this.snapQueued = false;
  }

  keyDown(code) {
    // Auto-repeat re-sends keydown for a held key, so only the first counts.
    if (this.held.has(code)) return;
    this.held.add(code);
    if (code === "Space") this.jumpQueued = true;
  }

  keyUp(code) {
    this.held.delete(code);
  }

  snap() {
    this.snapQueued = true;
  }

  look(dx, dy) {
    this.yaw -= dx * this.sensitivity;
    this.pitch = Math.min(
      MAX_PITCH,
      Math.max(-MAX_PITCH, this.pitch - dy * this.sensitivity),
    );
  }

  // Input for one simulation tick. Presses are handed over exactly once.
  take() {
    let moveX = 0;
    let moveZ = 0;
    for (const code of this.held) {
      const move = MOVE_KEYS[code];
      if (move) {
        moveX += move[0];
        moveZ += move[1];
      }
    }
    const input = {
      moveX,
      moveZ,
      yaw: this.yaw,
      jump: this.jumpQueued,
      snap: this.snapQueued,
    };
    this.jumpQueued = false;
    this.snapQueued = false;
    return input;
  }
}

export function bindDesktop(state, { isPlaying, onEnter, onFocusLost }) {
  window.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === "Space") event.preventDefault();
    if (event.repeat) return;
    if (event.code === "Enter" && !isPlaying()) {
      event.preventDefault();
      onEnter();
    } else if (isPlaying()) {
      state.keyDown(event.code);
    }
  });
  window.addEventListener("keyup", (event) => state.keyUp(event.code));

  window.addEventListener("mousedown", (event) => {
    if (event.button === 0 && isPlaying()) state.snap();
  });
  window.addEventListener("mousemove", (event) => {
    if (isPlaying()) state.look(event.movementX, event.movementY);
  });

  const loseFocus = () => {
    state.clear();
    onFocusLost();
  };
  window.addEventListener("blur", loseFocus);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) loseFocus();
  });
}
