const pianoRoll = document.getElementById("pianoRoll");
const pctx = pianoRoll.getContext("2d");
const spectrumCanvas = document.getElementById("spectrum");
const sctx = spectrumCanvas.getContext("2d");

const playBtn = document.getElementById("playBtn");
const stopBtn = document.getElementById("stopBtn");
const randomBtn = document.getElementById("randomBtn");
const clearBtn = document.getElementById("clearBtn");

const bpmRange = document.getElementById("bpmRange");
const decayRange = document.getElementById("decayRange");
const brightRange = document.getElementById("brightRange");

const bpmValue = document.getElementById("bpmValue");
const decayValue = document.getElementById("decayValue");
const brightValue = document.getElementById("brightValue");

const statusStat = document.getElementById("statusStat");
const stepStat = document.getElementById("stepStat");
const noteStat = document.getElementById("noteStat");
const peakStat = document.getElementById("peakStat");

const ROWS = 14;
const COLS = 16;

const state = {
  grid: Array.from({ length: ROWS }, () => Array(COLS).fill(false)),
  paintValue: true,
  painting: false,

  audioCtx: null,
  analyser: null,
  master: null,
  timer: null,
  playing: false,
  step: 0,

  bpm: Number(bpmRange.value),
  decay: Number(decayRange.value),
  brightness: Number(brightRange.value),
  activeOscs: [],

  spectrumData: null
};

function cellW() {
  return pianoRoll.width / COLS;
}

function cellH() {
  return pianoRoll.height / ROWS;
}

function toGrid(event) {
  const rect = pianoRoll.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * pianoRoll.width;
  const y = ((event.clientY - rect.top) / rect.height) * pianoRoll.height;

  return {
    c: Math.max(0, Math.min(COLS - 1, Math.floor(x / cellW()))),
    r: Math.max(0, Math.min(ROWS - 1, Math.floor(y / cellH())))
  };
}

function midiForRow(row) {
  const low = 48;
  return low + (ROWS - 1 - row);
}

function freqForMidi(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function ensureAudio() {
  if (!state.audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    state.audioCtx = new AC();
    state.master = state.audioCtx.createGain();
    state.master.gain.value = 0.2;

    state.analyser = state.audioCtx.createAnalyser();
    state.analyser.fftSize = 1024;
    state.spectrumData = new Uint8Array(state.analyser.frequencyBinCount);

    state.master.connect(state.analyser);
    state.analyser.connect(state.audioCtx.destination);
  }

  if (state.audioCtx.state === "suspended") {
    state.audioCtx.resume();
  }
}

function clearOscs() {
  state.activeOscs.forEach((entry) => {
    try {
      entry.osc.stop();
    } catch {
      // ignore already stopped oscillators
    }
  });
  state.activeOscs = [];
}

function triggerNote(row) {
  ensureAudio();

  const midi = midiForRow(row);
  const freq = freqForMidi(midi);

  const now = state.audioCtx.currentTime;
  const stepDur = (60 / state.bpm) / 4;
  const release = Math.max(0.03, stepDur * state.decay);

  const osc = state.audioCtx.createOscillator();
  const gain = state.audioCtx.createGain();
  const filter = state.audioCtx.createBiquadFilter();

  osc.type = "sawtooth";
  osc.frequency.value = freq;

  filter.type = "lowpass";
  filter.frequency.value = 450 + state.brightness * 2800 + (ROWS - row) * 45;
  filter.Q.value = 0.65;

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.18, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + release);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(state.master);

  osc.start(now);
  osc.stop(now + release + 0.03);

  state.activeOscs.push({ osc, stopAt: now + release + 0.03 });
}

function tickStep() {
  const col = state.step % COLS;
  let active = 0;

  for (let r = 0; r < ROWS; r += 1) {
    if (state.grid[r][col]) {
      active += 1;
      triggerNote(r);
    }
  }

  state.step += 1;
  noteStat.textContent = String(active);
  stepStat.textContent = String((col + 1));

  renderRoll();
}

function start() {
  if (state.playing) return;

  ensureAudio();
  state.playing = true;
  statusStat.textContent = "playing";

  const interval = (60 / state.bpm) / 4 * 1000;
  state.timer = setInterval(tickStep, interval);
}

function stop() {
  state.playing = false;
  statusStat.textContent = "idle";
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  clearOscs();
  stepStat.textContent = "-";
}

function renderRoll() {
  pctx.clearRect(0, 0, pianoRoll.width, pianoRoll.height);
  pctx.fillStyle = "#140d18";
  pctx.fillRect(0, 0, pianoRoll.width, pianoRoll.height);

  const w = cellW();
  const h = cellH();

  const currentCol = state.playing ? (state.step % COLS) : -1;

  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const x = c * w;
      const y = r * h;
      const on = state.grid[r][c];
      const playhead = c === currentCol;

      if (on) {
        pctx.fillStyle = playhead ? "#ffd480" : "#c677e6";
      } else {
        pctx.fillStyle = playhead ? "rgba(120,214,255,0.24)" : "rgba(70,44,81,0.36)";
      }

      pctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    }
  }

  pctx.strokeStyle = "rgba(218,168,239,0.22)";
  for (let c = 0; c <= COLS; c += 1) {
    const x = c * w;
    pctx.beginPath();
    pctx.moveTo(x, 0);
    pctx.lineTo(x, pianoRoll.height);
    pctx.stroke();
  }
  for (let r = 0; r <= ROWS; r += 1) {
    const y = r * h;
    pctx.beginPath();
    pctx.moveTo(0, y);
    pctx.lineTo(pianoRoll.width, y);
    pctx.stroke();
  }
}

function renderSpectrum() {
  const w = spectrumCanvas.width;
  const h = spectrumCanvas.height;

  sctx.fillStyle = "rgba(20,13,24,0.35)";
  sctx.fillRect(0, 0, w, h);

  if (!state.analyser || !state.spectrumData) {
    requestAnimationFrame(renderSpectrum);
    return;
  }

  state.analyser.getByteFrequencyData(state.spectrumData);

  const binW = w / state.spectrumData.length;
  let peakI = 0;
  for (let i = 1; i < state.spectrumData.length; i += 1) {
    if (state.spectrumData[i] > state.spectrumData[peakI]) peakI = i;
  }

  for (let i = 0; i < state.spectrumData.length; i += 1) {
    const v = state.spectrumData[i] / 255;
    const barH = v * h;

    const hue = 190 + i * 0.11;
    sctx.fillStyle = `hsla(${hue}, 88%, ${48 + v * 24}%, 0.9)`;
    sctx.fillRect(i * binW, h - barH, Math.max(1, binW), barH);
  }

  const hz = state.audioCtx ? (peakI * state.audioCtx.sampleRate / state.analyser.fftSize) : 0;
  peakStat.textContent = `${peakI} (${hz.toFixed(0)}Hz)`;

  requestAnimationFrame(renderSpectrum);
}

function randomPattern() {
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const base = r % 3 === 0 ? 0.23 : 0.14;
      state.grid[r][c] = Math.random() < base;
    }
  }
  renderRoll();
}

function clearPattern() {
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      state.grid[r][c] = false;
    }
  }
  renderRoll();
}

pianoRoll.addEventListener("pointerdown", (event) => {
  const p = toGrid(event);
  state.painting = true;
  state.paintValue = !state.grid[p.r][p.c];
  state.grid[p.r][p.c] = state.paintValue;
  renderRoll();
});

pianoRoll.addEventListener("pointermove", (event) => {
  if (!state.painting) return;
  const p = toGrid(event);
  state.grid[p.r][p.c] = state.paintValue;
  renderRoll();
});

window.addEventListener("pointerup", () => {
  state.painting = false;
});

playBtn.addEventListener("click", start);
stopBtn.addEventListener("click", stop);
randomBtn.addEventListener("click", randomPattern);
clearBtn.addEventListener("click", clearPattern);

bpmRange.addEventListener("input", () => {
  state.bpm = Number(bpmRange.value);
  bpmValue.textContent = String(state.bpm);

  if (state.playing) {
    clearInterval(state.timer);
    const interval = (60 / state.bpm) / 4 * 1000;
    state.timer = setInterval(tickStep, interval);
  }
});

decayRange.addEventListener("input", () => {
  state.decay = Number(decayRange.value);
  decayValue.textContent = state.decay.toFixed(2);
});

brightRange.addEventListener("input", () => {
  state.brightness = Number(brightRange.value);
  brightValue.textContent = state.brightness.toFixed(2);
});

window.addEventListener("beforeunload", stop);

bpmValue.textContent = String(state.bpm);
decayValue.textContent = state.decay.toFixed(2);
brightValue.textContent = state.brightness.toFixed(2);
renderRoll();
requestAnimationFrame(renderSpectrum);
