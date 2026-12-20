# CadenceLock Lite — Keystroke Rhythm Authenticator

A responsive, dependency-free keystroke dynamics demo built with HTML5, CSS3 and Vanilla JavaScript.

## Features

- Enroll a custom passphrase over **three successful repetitions**.
- Record high-resolution key timestamps with `performance.now()`.
- Average the three inter-key interval profiles and persist the result in `localStorage`.
- Verify the passphrase and its timing pattern.
- Adjustable tolerance slider (5%–80%).
- Live expected-vs-actual cadence bars.
- Paste and drag/drop blocking, held-key repeat filtering, Backspace and Delete handling.
- Normalized rhythm mode (default) and strict millisecond mode.
- Last-five-attempt history, accessible status messages, responsive layout and keyboard focus styles.
- No frameworks, libraries, build tools or external assets.

## Run locally

1. Download and unzip the project.
2. Open `index.html` in a modern browser.
3. Enroll by typing the same passphrase and pressing **Record rhythm** three times.
4. Type it in the verification field and press **Verify identity**.

A local static server is also fine (for example, VS Code Live Server). No backend is required.

## How the timing works

`attachTypingCapture()` listens for `keydown`. For each printable character it records `performance.now()` and appends the character to the capture text. `getIntervals()` subtracts each timestamp from the next one, producing the inter-key gaps. During enrollment, three interval arrays are averaged position by position by `averageProfiles()`.

### Similarity and tolerance

`calculateSimilarity(expectedRaw, actualRaw, normalized)` first checks that both attempts contain the same number of intervals.

- In **Normalized rhythm** mode, each interval array is divided by its own mean. This compares the relative shape of the rhythm, making the comparison less sensitive to overall typing speed.
- In **Strict millisecond** mode, raw milliseconds are compared directly.
- For each interval, relative deviation is `abs(actual - expected) / max(abs(expected), 1)`.
- The displayed score is `max(0, 100 × (1 − average deviation))`, capped at 100%.

For example, if an expected interval is 200 ms and the actual interval is 300 ms in strict mode, that interval's relative deviation is `100 / 200 = 0.5`, so its single-interval similarity score is **50%**. With multiple intervals, the score uses the average deviation across all intervals.

The tolerance slider controls the **unlock decision**: unlock requires the average deviation to be less than or equal to the selected tolerance, as well as an exact passphrase match. It does not change the displayed similarity score. At 30% tolerance, a 50% deviation fails; at 60%, it passes. In normalized mode, the same 200 ms vs 300 ms example may score differently because both full arrays are normalized by their own means.

## Keyboard edge cases

`attachTypingCapture()` contains the input state handling:

- `event.repeat` is ignored so holding a key does not add repeated timestamps.
- Modifier keys such as Shift are not characters and do not add timestamps. Shift + a printable key records the resulting character once.
- Backspace removes one character and calls `timestamps.pop()` to remove the corresponding timestamp. It resets `lastKeyTime` so the next measured interval does not include correction time.
- Delete clears both text and timestamps.
- Paste, drop and paste/drop `beforeinput` paths are prevented.
- A defensive `input` handler restores the value from the internal capture state if the browser changes the field unexpectedly.

### README question 1

If five letters are typed and Backspace is pressed twice, `capture.text` is shortened twice and `capture.timestamps.pop()` removes the last two timestamps. Shift itself is ignored because `event.key.length !== 1`; the subsequent shifted printable character is recorded normally with one timestamp. The keydown logic is in `attachTypingCapture()` in `script.js`.

### README question 2

For a single 200 ms expected interval and a 300 ms actual interval in strict millisecond mode, `calculateSimilarity()` returns **50%**. The tolerance slider changes the pass/fail threshold, not the percentage. For instance, 30% tolerance denies that attempt, while 60% tolerance accepts it (assuming the passphrase is correct). In a multi-interval phrase, the score is based on average relative deviation across all intervals.




![alt text](image.png)
![alt text](image-1.png)
![alt text](image-2.png)