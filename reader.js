"use strict";

// Only the user's explicit review/play actions enter the phone reader.
const byId = (id) => document.getElementById(id);
const draft = byId("draft");
const sample = byId("sample");
const review = byId("review");
const speak = byId("speak");
const stop = byId("stop");
const clear = byId("clear");
const synth = window.speechSynthesis;
const sampleReply = "The reactor is on standby. The mobile console is ready for your next reply.";
let playbackText = "";
let selectedVoice = null;
let session = null;

// A conservative preflight for manually entered text. Hold the whole entry so a
// period inside an address or formatted number cannot split a match in two.
const holdPatterns = [
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /(?:\+?\d{1,3}[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/,
  /\b\d{8,}\b/,
  /\b(?:\d[ -]?){12,18}\d\b/,
  /\b(?:sk|pk|rk|xi)[-_][\w-]{8,}|\b(?:ghp|gho|ghs|ghu|github_pat)_[\w]{8,}|\bxox[abpr]-[\w-]{8,}|\bAKIA[0-9A-Z]{12,}|\bAIza[\w-]{20,}/,
  /\b(?=[\w-]*\d)(?=[\w-]*[a-zA-Z])[\w-]{24,}\b/,
  /\b(?:password|passcode|passphrase|pin|one[- ]time code|verification code|security code|login code|otp|cvv|cvc|api key|secret|token|routing number|account number|iban|sort code)\b[^.!?\n]{0,20}?(?:\bis\b|:|=)\s*\S{3,}/i
];

function cleanForSpeech(text) {
  return text.replace(/https?:\/\/\S+/gi, "a link")
    .replace(/\[/g, "(").replace(/\]/g, ")")
    .replace(/[*#\u0060•▪●◦]/g, " ").replace(/\s+/g, " ").trim();
}

function setPhase(title, detail) {
  byId("phase").textContent = title;
  byId("phase-detail").textContent = detail;
}

function syncControls() {
  const hasDraft = Boolean(draft.value.trim());
  sample.disabled = Boolean(draft.value);
  review.disabled = !hasDraft || Boolean(playbackText);
  clear.hidden = !draft.value;
  byId("review-panel").hidden = !playbackText;
  speak.disabled = !playbackText || !selectedVoice || Boolean(session);
  stop.disabled = !session;
  byId("length").textContent = draft.value.length.toLocaleString("en-US") + " / 3,000";
}

function refreshVoice() {
  const voices = synth && typeof window.SpeechSynthesisUtterance === "function"
    ? synth.getVoices().filter((voice) => voice.localService === true) : [];
  selectedVoice = voices.find((voice) => voice.default) ||
    voices.find((voice) => voice.lang.split("-")[0] === navigator.language.split("-")[0]) ||
    voices[0] || null;
  byId("voice-status").textContent = selectedVoice ? "On-device voice available" : "Text only";
  byId("voice-hint").textContent = selectedVoice
    ? "Phone voice · " + selectedVoice.name
    : "Text review is available. This browser has not reported an on-device voice.";
  syncControls();
}

function cancelPlayback() {
  // Invalidate event handlers before cancellation can deliver a late end/error.
  const previous = session;
  session = null;
  document.body.dataset.speaking = "false";
  if (previous) synth.cancel();
}

function editDraft() {
  cancelPlayback();
  playbackText = "";
  byId("playback-text").textContent = "";
  byId("notice").textContent = "";
  setPhase(draft.value.trim() ? "Editing" : "Standby",
    draft.value.trim() ? "Review the text before playing it." : "Ready for a reply you type or paste.");
  syncControls();
}

function clearSession() {
  draft.value = "";
  editDraft();
}

function reviewDraft() {
  const input = draft.value.trim();
  if (!input) return;
  if (holdPatterns.some((pattern) => pattern.test(input))) {
    setPhase("Held", "Playback is blocked for this entry.");
    byId("notice").textContent = "This looks like private information. Remove it from the draft, then review again.";
    return;
  }
  playbackText = cleanForSpeech(input);
  if (!playbackText) {
    byId("notice").textContent = "Add some words to review.";
    return;
  }
  byId("notice").textContent = "";
  byId("playback-text").textContent = playbackText;
  setPhase("Reviewed", "Your playback text is ready.");
  refreshVoice();
  byId("review-title").setAttribute("tabindex", "-1");
  byId("review-title").focus();
}

function speechChunks(text) {
  const chunks = [];
  let rest = text;
  while (rest.length > 160) {
    const head = rest.slice(0, 160);
    const punctuation = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
    const space = head.lastIndexOf(" ");
    let cut = punctuation >= 0 ? punctuation + 1 : space > 0 ? space : head.length;
    if (/[\uD800-\uDBFF]/.test(head.charAt(cut - 1))) cut -= 1;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

function finishPlayback(title, detail) {
  const returnToPlay = document.activeElement === stop;
  cancelPlayback();
  setPhase(title, detail);
  byId("notice").textContent = detail;
  refreshVoice();
  if (returnToPlay) (speak.disabled ? draft : speak).focus();
}

function readAloud() {
  refreshVoice();
  if (session || !selectedVoice || !playbackText) return;
  const run = { chunks: speechChunks(playbackText), next: 0, voice: selectedVoice, utterance: null };
  session = run;
  byId("notice").textContent = "";
  setPhase("Starting", "Waiting for your phone voice.");
  const moveToStop = document.activeElement === speak;
  syncControls();
  if (moveToStop) stop.focus();
  function playNext() {
    if (session !== run) return;
    if (run.next >= run.chunks.length) {
      finishPlayback("Complete", "Playback finished on this phone.");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(run.chunks[run.next++]);
    run.utterance = utterance;
    utterance.voice = run.voice;
    utterance.lang = run.voice.lang;
    utterance.onstart = () => {
      if (session !== run) return;
      document.body.dataset.speaking = "true";
      setPhase("Speaking", "Playing the reviewed text on this phone.");
    };
    utterance.onend = playNext;
    utterance.onerror = () => {
      if (session === run) finishPlayback("Interrupted", "The phone voice stopped. Tap Read aloud to retry.");
    };
    try {
      synth.speak(utterance);
    } catch {
      finishPlayback("Unavailable", "The phone could not play audio. Your reviewed text is still here.");
    }
  }
  playNext();
}

draft.addEventListener("input", editDraft);
sample.addEventListener("click", () => {
  draft.value = sampleReply;
  editDraft();
  review.focus();
});
review.addEventListener("click", reviewDraft);
speak.addEventListener("click", readAloud);
stop.addEventListener("click", () => finishPlayback("Stopped", "Phone playback stopped."));
clear.addEventListener("click", () => {
  clearSession();
  draft.focus();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && session) finishPlayback("Stopped", "Playback stopped when the console left the foreground.");
});
window.addEventListener("pagehide", clearSession);
if (synth) synth.addEventListener("voiceschanged", refreshVoice);
editDraft();
refreshVoice();

async function prepareOfflineFiles() {
  const status = byId("offline-status");
  if (!window.isSecureContext || !("serviceWorker" in navigator)) {
    status.textContent = "Unavailable in this browser";
    return;
  }
  try {
    status.textContent = "Preparing…";
    const script = new URL("./sw.js", document.baseURI);
    const expectedScope = new URL("./", document.baseURI);
    const registration = await navigator.serviceWorker.register(script.href, { scope: expectedScope.href });
    const observed = new WeakSet();
    const observe = () => {
      const workers = [registration.installing, registration.waiting, registration.active]
        .filter((worker) => worker && worker.scriptURL === script.href);
      for (const worker of workers) {
        if (!observed.has(worker)) {
          observed.add(worker);
          worker.addEventListener("statechange", observe);
        }
      }
      if (registration.scope === expectedScope.href &&
          registration.active?.scriptURL === script.href && registration.active.state === "activated") {
        status.textContent = "Ready on this device";
      } else if (workers.every((worker) => worker.state === "redundant")) {
        status.textContent = "Unavailable · reopen online";
      } else {
        status.textContent = "Preparing…";
      }
    };
    registration.addEventListener("updatefound", observe);
    observe();
  } catch {
    status.textContent = "Unavailable · reopen online";
  }
}
prepareOfflineFiles();
