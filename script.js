(() => {
  "use strict";

  const STORAGE_KEY = "cadenceLockProfile_v1";
  const $ = (selector) => document.querySelector(selector);

  const enrollForm = $("#enroll-form");
  const passphraseInput = $("#passphrase");
  const verifyForm = $("#verify-form");
  const verifyInput = $("#verify-input");
  const toleranceInput = $("#tolerance");
  const modeToggle = $("#mode-toggle");

  let samples = [];
  let enrollmentPhrase = "";
  let profile = loadProfile();
  let enrollCapture = createCapture();
  let verifyCapture = createCapture();
  let history = [];

  function createCapture() {
    return { timestamps: [], text: "", lastKeyTime: null };
  }

  function loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && typeof saved.passphrase === "string" &&
          Array.isArray(saved.intervals) && saved.intervals.length > 0 &&
          saved.intervals.every(Number.isFinite)) return saved;
    } catch (error) {
      console.warn("Could not read saved CadenceLock profile:", error);
    }
    return null;
  }

  function saveProfile(nextProfile) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextProfile));
      profile = nextProfile;
      return true;
    } catch (error) {
      showEnrollmentFeedback("Could not save the profile. Check browser storage settings.", true);
      console.error("Profile save failed:", error);
      return false;
    }
  }

  function getIntervals(timestamps) {
    const deltas = [];
    for (let i = 1; i < timestamps.length; i++) {
      deltas.push(timestamps[i] - timestamps[i - 1]);
    }
    return deltas;
  }

  function averageProfiles(profiles) {
    const length = profiles[0].length;
    return Array.from({ length }, (_, index) => {
      const total = profiles.reduce((sum, row) => sum + row[index], 0);
      return total / profiles.length;
    });
  }

  function resetCapture(capture) {
    capture.timestamps = [];
    capture.text = "";
    capture.lastKeyTime = null;
  }

  function showEnrollmentFeedback(message, error = false) {
    const feedback = $("#enroll-feedback");
    feedback.textContent = message;
    feedback.style.color = error ? "var(--red)" : "var(--muted)";
  }

  function updateEnrollmentUI() {
    $("#enrollment-count").textContent = `${samples.length} / 3`;
    $("#progress-label").textContent = `${samples.length} of 3 samples`;
    $("#progress-fill").style.width = `${(samples.length / 3) * 100}%`;
    document.querySelectorAll(".sample-dots span").forEach((dot, index) => {
      dot.classList.toggle("done", index < samples.length);
    });
    $("#profile-status").textContent = profile ? "ENROLLED" : "NOT ENROLLED";
    verifyInput.disabled = !profile;
    $("#verify-button").disabled = !profile;
    $("#clear-verify").disabled = !profile;
  }

  function updateLength(input, output) {
    $(output).textContent = `${input.value.length} chars`;
  }

  // Captures actual printable characters only. Modifier keys do not add timestamps.
  function attachTypingCapture(input, capture, onUpdate) {
    input.addEventListener("keydown", (event) => {
      // Ignore auto-repeat so holding a key cannot create artificial intervals.
      if (event.repeat) {
        event.preventDefault();
        return;
      }

      if ((event.ctrlKey || event.metaKey) &&
          ["a", "c", "v", "x"].includes(event.key.toLowerCase())) {
        if (event.key.toLowerCase() !== "a") event.preventDefault();
        return;
      }

      if (event.key === "Backspace") {
        // Remove one character and its matching timestamp; then reset the clock
        // so the next interval cannot include the time spent correcting text.
        event.preventDefault();
        if (capture.text.length > 0) {
          capture.text = capture.text.slice(0, -1);
          capture.timestamps.pop();
        }
        capture.lastKeyTime = null;
        input.value = capture.text;
        onUpdate();
        return;
      }

      if (event.key === "Delete") {
        event.preventDefault();
        capture.text = "";
        capture.timestamps = [];
        capture.lastKeyTime = null;
        input.value = "";
        onUpdate();
        return;
      }

      // Shift, Alt, Control, arrows, Tab, Enter, etc. are not characters.
      if (event.key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey) return;

      const now = performance.now();
      capture.text += event.key;
      capture.timestamps.push(now);
      capture.lastKeyTime = now;
      input.value = capture.text;
      event.preventDefault();
      onUpdate();
    });

    input.addEventListener("paste", (event) => event.preventDefault());
    input.addEventListener("drop", (event) => event.preventDefault());
    input.addEventListener("beforeinput", (event) => {
      // Reject text insertion paths other than the keydown handler.
      if (event.inputType === "insertFromPaste" || event.inputType === "insertFromDrop") {
        event.preventDefault();
      }
    });
    input.addEventListener("input", () => {
      // Defensive sync: prevent browser/autofill changes from desynchronizing data.
      if (input.value !== capture.text) input.value = capture.text;
    });
  }

  function renderCadence(expected, actual) {
    const chart = $("#cadence-chart");
    chart.replaceChildren();
    const count = Math.max(expected.length, actual.length);
    $("#interval-count").textContent = `${actual.length} interval${actual.length === 1 ? "" : "s"}`;
    if (!count) {
      const empty = document.createElement("p");
      empty.className = "chart-empty";
      empty.textContent = "Your interval bars will appear here as you type.";
      chart.append(empty);
      return;
    }
    const maxValue = Math.max(100, ...expected, ...actual) * 1.15;
    for (let i = 0; i < count; i++) {
      const group = document.createElement("div");
      group.className = "bar-group";
      const expectedBar = document.createElement("div");
      expectedBar.className = "bar expected";
      const actualBar = document.createElement("div");
      actualBar.className = "bar actual";
      expectedBar.style.height = `${Math.max(2, ((expected[i] || 0) / maxValue) * 88)}px`;
      actualBar.style.height = `${Math.max(2, ((actual[i] || 0) / maxValue) * 88)}px`;
      expectedBar.title = expected[i] == null ? "Expected: unavailable" : `Expected: ${Math.round(expected[i])} ms`;
      actualBar.title = actual[i] == null ? "Actual: unavailable" : `Actual: ${Math.round(actual[i])} ms`;
      const index = document.createElement("span");
      index.className = "bar-index";
      index.textContent = String(i + 1);
      group.append(expectedBar, actualBar, index);
      chart.append(group);
    }
  }

  function normalize(values) {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return values.map((value) => value / (mean || 1));
  }

  function calculateSimilarity(expectedRaw, actualRaw, normalized) {
    if (!expectedRaw.length || expectedRaw.length !== actualRaw.length) {
      return { score: 0, averageDeviation: Infinity, comparable: false };
    }

    const expected = normalized ? normalize(expectedRaw) : expectedRaw;
    const actual = normalized ? normalize(actualRaw) : actualRaw;
    const deviations = expected.map((value, index) =>
      Math.abs(actual[index] - value) / Math.max(Math.abs(value), 1)
    );
    const averageDeviation = deviations.reduce((sum, value) => sum + value, 0) / deviations.length;

    // Score is 100 minus average percentage deviation, clamped to 0–100.
    const score = Math.max(0, Math.min(100, 100 * (1 - averageDeviation)));
    return { score, averageDeviation, comparable: true };
  }

  function updateLiveVerification() {
    const actual = getIntervals(verifyCapture.timestamps);
    const expected = profile ? profile.intervals : [];
    renderCadence(expected.slice(0, Math.max(actual.length, 1)), actual);
    $("#verify-length").textContent = `${verifyCapture.text.length} chars`;
  }

  function setResult(type, score, title, detail) {
    const card = $("#result-card");
    card.classList.remove("success", "denied");
    if (type) card.classList.add(type);
    $("#result-label").textContent = type === "success" ? "ACCESS GRANTED" : type === "denied" ? "ACCESS DENIED" : "AWAITING INPUT";
    $("#result-title").textContent = title;
    $("#result-detail").textContent = detail;
    $("#result-icon").textContent = type === "success" ? "✓" : type === "denied" ? "×" : "⌁";
    $("#score-value").textContent = score == null ? "—" : `${Math.round(score)}%`;
  }

  function addHistory(success, score) {
    history.unshift({ success, score, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
    history = history.slice(0, 5);
    const list = $("#history-list");
    list.replaceChildren();
    history.forEach((item) => {
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = `${item.success ? "UNLOCKED" : "DENIED"} · ${item.time}`;
      const scoreEl = document.createElement("span");
      scoreEl.className = `history-score${item.success ? "" : " fail"}`;
      scoreEl.textContent = `${Math.round(item.score)}%`;
      li.append(label, scoreEl);
      list.append(li);
    });
    $("#history-count").textContent = `${history.length} / 5`;
  }

  attachTypingCapture(passphraseInput, enrollCapture, () => {
    updateLength(passphraseInput, "#enroll-length");
    if (enrollmentPhrase && enrollCapture.text !== enrollmentPhrase) {
      samples = [];
      enrollmentPhrase = "";
      updateEnrollmentUI();
      showEnrollmentFeedback("Passphrase changed. Enrollment samples were reset.");
    }
  });

  attachTypingCapture(verifyInput, verifyCapture, updateLiveVerification);

  enrollForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const phrase = enrollCapture.text;
    const intervals = getIntervals(enrollCapture.timestamps);
    if (phrase.length < 4 || phrase.length > 48) {
      showEnrollmentFeedback("Passphrase must contain between 4 and 48 characters.", true);
      return;
    }
    if (intervals.length !== phrase.length - 1 || intervals.some((gap) => !Number.isFinite(gap))) {
      showEnrollmentFeedback("Timing data is incomplete. Type the passphrase again.", true);
      return;
    }

    if (enrollmentPhrase && phrase !== enrollmentPhrase) {
      samples = [];
    }
    enrollmentPhrase = phrase;
    samples.push(intervals);
    if (samples.length > 3) samples = [intervals];

    if (samples.length === 3) {
      const averageIntervals = averageProfiles(samples);
      const saved = saveProfile({
        passphrase: phrase,
        intervals: averageIntervals,
        enrolledAt: new Date().toISOString(),
        sampleCount: 3
      });
      if (saved) {
        showEnrollmentFeedback("Profile saved. Verification is now enabled.");
        $("#enroll-button").textContent = "Record another sample ↗";
      }
    } else {
      showEnrollmentFeedback(`Sample ${samples.length} of 3 recorded. Type the same passphrase again.`);
    }
    updateEnrollmentUI();
    resetCapture(enrollCapture);
    passphraseInput.value = "";
    updateLength(passphraseInput, "#enroll-length");
    passphraseInput.focus();
  });

  verifyForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!profile) return;
    const actual = getIntervals(verifyCapture.timestamps);
    const correctPhrase = verifyCapture.text === profile.passphrase;
    const normalized = modeToggle.checked;
    const comparison = calculateSimilarity(profile.intervals, actual, normalized);
    const tolerance = Number(toleranceInput.value) / 100;
    const success = correctPhrase && comparison.comparable &&
      comparison.averageDeviation <= tolerance;

    if (!correctPhrase) {
      setResult("denied", comparison.score, "Passphrase mismatch", "The characters do not match the enrolled phrase.");
    } else if (!comparison.comparable) {
      setResult("denied", 0, "Not enough timing data", "Type the complete passphrase to compare its rhythm.");
    } else if (success) {
      setResult("success", comparison.score, "Identity rhythm matched", "Your passphrase and typing cadence are within tolerance.");
    } else {
      setResult("denied", comparison.score, "Rhythm outside tolerance", "The phrase matched, but the timing pattern differed too much.");
    }
    addHistory(success, comparison.score);
    renderCadence(profile.intervals, actual);
    resetCapture(verifyCapture);
    verifyInput.value = "";
    $("#verify-length").textContent = "0 chars";
    verifyInput.focus();
  });

  $("#reset-enrollment").addEventListener("click", () => {
    samples = [];
    enrollmentPhrase = "";
    resetCapture(enrollCapture);
    passphraseInput.value = "";
    try { localStorage.removeItem(STORAGE_KEY); } catch (error) { console.warn(error); }
    profile = null;
    $("#enroll-button").textContent = "Record rhythm ↗";
    showEnrollmentFeedback("Enrollment reset. Enter a new passphrase.");
    updateEnrollmentUI();
    renderCadence([], []);
    setResult(null, null, "Ready when you are", "Complete enrollment to enable verification.");
  });

  $("#clear-verify").addEventListener("click", () => {
    resetCapture(verifyCapture);
    verifyInput.value = "";
    updateLiveVerification();
    setResult(null, null, "Ready when you are", "Type your enrolled phrase to test your rhythm.");
    verifyInput.focus();
  });

  toleranceInput.addEventListener("input", () => {
    $("#tolerance-value").value = `${toleranceInput.value}%`;
    $("#tolerance-value").textContent = `${toleranceInput.value}%`;
  });

  modeToggle.addEventListener("change", () => {
    const normalized = modeToggle.checked;
    $("#mode-status").textContent = normalized ? "STRICT MS" : "NORMALIZED";
    $("#mode-note").textContent = normalized
      ? "Strict millisecond mode is ON. Absolute timing differences matter."
      : "Normalized mode is ON. Relative rhythm matters more than overall speed.";
  });

  $("#mode-status").textContent = "NORMALIZED";
  $("#tolerance-value").value = `${toleranceInput.value}%`;
  updateEnrollmentUI();
  renderCadence(profile ? profile.intervals : [], []);
  if (profile) showEnrollmentFeedback("Saved profile found in this browser. You can verify your rhythm.");
})(); 
