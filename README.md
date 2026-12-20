# FPGA Pong Lab V5 — Digital Circuit Design

An original two-paddle browser game for experimenting with UART hardware controllers. No server, Python runtime, or game engine dependencies are needed after deployment.

## 1. Play immediately on your Mac

Unzip the archive. In Terminal, enter the extracted folder containing `index.html` and run:

```bash
python3 -m http.server 8000
```

Open **http://localhost:8000/** in desktop Chrome or Edge. Stop the server with Ctrl+C. Do not double-click the HTML file: the modular JavaScript should be served over HTTP(S).

1. Select **Human / keyboard**, click **Start game**.
2. Player 1 (left) is always a rule-based computer opponent. Player 2 (right): Up / Down arrow keys or W / S. The right-side on-screen buttons also work.
3. Select **Browser baseline** to see the computer play another simple rule-based controller on the right.
4. Adjust **Ball speed** from 0.5× to 3.0× (default 1.0×) while playing. The ball speeds up immediately; paddle speeds and the 50 Hz control loop remain unchanged. The slider setting persists across serves and score resets.
5. **Random serve** randomizes starting x, y and launch direction; **Reset score** clears scores. Mode changes pause the game so you can switch safely.

Each control/physics tick is 20 ms (50 Hz target), independent of rendering. Browser timers are not hard real-time; a busy or background tab can slow updates. The game pauses when the tab is hidden.

## 2. Publish on GitHub Pages (no publication has been performed)

1. On GitHub, create a repository named `fpga-rl-pong`, with a `main` branch.
2. Extract the ZIP and upload the contents, including `index.html`, `style.css`, `app.js`, `engine.js`, and `README.md`, to the **repository root**, not a nested archive directory. Also upload `rl.js` and `rl-ui.js`; these are required for the training tab. Tests, sample policy and Arduino sketch are optional for hosting.
3. Commit the files. In repository Settings > Pages, choose **Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
4. When deployment completes, open `https://YOUR-USERNAME.github.io/fpga-rl-pong/` (replace YOUR-USERNAME with your actual GitHub username).
5. Human and browser modes work without a serial device. To use Web Serial, open the HTTPS page in a supported desktop Chromium browser, click **Connect serial**, select the device, and grant permission.

## 3. Connect a controller

### Arduino

The optional `arduino/SerialPaddle/SerialPaddle.ino` implements a basic ball-following rule (not RL), useful for testing serial. Open it in Arduino IDE, select your board and port, compile/upload, then **close Arduino Serial Monitor**. On a USB-serial-capable Arduino such as Uno R4, connect directly by USB. USB serial availability and device drivers depend on the board.

In the game choose Arduino / USB serial, click Connect serial, select the Arduino port, then Start game. If the board resets on opening serial, wait briefly before starting.

### DE10-Lite

Use a **3.3 V logic-level USB-to-UART adapter**; not genuine RS-232 and not 5 V signaling. Power the DE10-Lite normally and leave adapter VCC disconnected.

| USB-UART adapter | FPGA (chosen GPIO pins) |
|---|---|
| TXD | UART RX input |
| RXD | UART TX output |
| GND | GND |

Use the official DE10-Lite board pinout and Quartus pin assignments to choose compatible GPIO pins and the correct 3.3 V I/O standard. Verify adapter logic levels before connecting. The USB programming connector is not automatically an application UART.

Choose DE10-Lite / USB-UART in the web game. Connect serial, select the adapter, and start once the programmed FPGA is ready. FPGA RTL is deliberately not supplied: it is the next course assignment. Sample trained weights are supplied in the samples folder, and new weights can be exported from the RL Training tab.

## 4. UART protocol (identical for either controller)

- 115200 baud, 8 data bits, no parity, 1 stop bit, no flow control.
- Start bit LOW, 8 data bits LSB first, stop bit HIGH; idle HIGH.
- At each 20 ms tick, if no request is in flight, JavaScript sends 5 **ASCII decimal values** separated by commas and terminated with LF (0x0A). The numbers are not raw binary bytes.
- Controller returns exactly one ASCII digit and LF (CRLF replies also accepted).
- Reply as soon as possible; ideally comfortably within 20 ms.
- One in-flight request at a time prevents backlog. The game continues at 50 Hz using the most recent valid reply, beginning with STAY. If no valid response arrives within 200 ms, the game pauses and requires disconnect/reconnect. Invalid replies are counted and ignored. Extra unsolicited replies are logged but do not control the game unless a request is pending; controllers must send exactly one reply per request.
- No sequence number or checksum in this simple classroom protocol. Do not pipeline or duplicate replies; after a timeout reconnect before resuming.
- Serial traffic is sent only while an external mode is running. A missing or canceled port does not prevent human play.

Example request (literal newline after final field):

```text
128,64,221,103,128
```

That example is 19 ASCII characters including LF. Maximum request is 20 bytes; at 115200 baud, 8-N-1, wire time is about 1.74 ms. A two-byte reply takes about 0.17 ms, leaving time for hardware inference and host scheduling; USB/browser latency will vary.

| Index | Observation | Raw range mapped to 0–255 |
|---:|---|---|
| 0 | Ball x | 0–640 pixels |
| 1 | Ball y | 0–360 pixels |
| 2 | Ball velocity x | −300 to +300 px/s |
| 3 | Ball velocity y | −300 to +300 px/s |
| 4 | Right paddle y (top edge) | 0–290 pixels |

Origin top-left: x increases right, y increases down. Each value is rounded and clipped using `q = round(255 * clamp((v-min)/(max-min), 0, 1))`. The raw ball can briefly exceed bounds on a miss. With the V5 speed slider, the raw velocity values are actual scaled velocities; the fixed UART velocity range remains ±300 px/s for backward compatibility. At higher ball speeds, velocity bytes may saturate at 0 or 255. The pretrained RL policy and validation retain the original 1.0× environment; performance is not guaranteed at other speeds.

| Response | Action | Right paddle displacement per tick |
|---|---|---|
| `0\n` | UP | −4.8 px |
| `1\n` | STAY | 0 px |
| `2\n` | DOWN | +4.8 px |

The right paddle is clamped to 0–290 px. The computer-controlled left paddle uses 3.6 px per tick (180 px/s), tracks the ball while it moves toward the left, and recenters when it moves away. Its speed is deliberately below the right paddle’s 240 px/s. Screen is 640×360, paddles 10×70, ball radius 6 px. Physics is defined in `engine.js`.

## 5. Teaching milestones

1. UART RX FSM: IDLE → START → DATA (8 bits) → STOP → BYTE_READY; validate stop bit.
2. UART TX FSM: return one action digit followed by LF.
3. Write a parser for five decimal integers. Accumulate a digit as `value = 10*value + digit`; use commas and newline as delimiters, check bounds, and reject malformed packets. Respond once per valid packet.
4. Implement a conventional ball-following controller. Verify the browser serial monitor and compare against the Arduino reference.
5. Future actor implementation: 5 inputs → 4 ReLU neurons → 4 ReLU neurons → 3 logits. 48 weights and 11 biases = 59 trainable parameters. Choose argmax with a defined tie rule. Train first and test fixed-point behavior; do not assume the tiny architecture will win reliably. The FPGA must reproduce the training normalization exactly.

## Reinforcement learning tab (introduced in V3)

1. Open **RL Training**. The preview shows the current best policy attempting incoming shots, using exactly the same observation encoding and 50 Hz physics as the game.
2. Press **Start training** (default seed 42, 80 generations). The chart displays mean reward across candidates and the best reward on a 100-shot selection set. Pause and resume training if desired. Reset discards the current model.
3. Press **Validate (3 × 500)**. Three fresh sets of incoming shots are evaluated without weight updates. Both floating-point and quantized policies must achieve at least 450/500 returns in each set. This is a return-rate criterion, not a match-winning criterion. Validation is independent of the training and selection sets. The validation seed is shown for reproducibility; repeated user validation creates a fresh set.
4. Click **Play trained policy vs computer**, then **Start game**. Watch the trained right paddle compete against the computer-controlled left paddle. In the right-paddle controller dropdown, choose either Trained RL policy (floating point) or Trained RL policy (Q8.8).
5. Export the policy JSON or signed 16-bit Q8.8 weights as a four-hex-digit word per line. Import a saved JSON policy to play or validate; Reset begins a new training run. The included sample policy is generated from seed 42 and 80 generations for convenience.

### Learning algorithm

This version uses **evolutionary episodic reinforcement learning**, a derivative-free policy search, rather than PPO or supervised learning. A population of 32 neural controllers experiences 24 randomized shots per generation. Each successful return earns +1, each miss earns -1 to -2 depending on the miss distance, and a timeout earns -2. The strongest candidates are retained and mutated; the best policy is also tracked on a separate 100-shot selection set. No human-labeled actions, hand-coded target trajectory or programmed return rule is used by the learned controller. A simple baseline remains available for comparison. Training uses incoming shots, including broad starting positions, ball vertical velocities and randomized starting paddle positions; it is not optimizing full-match victory.

### FPGA arithmetic contract

The architecture is 5→4→4→3 (59 parameters incl. 48 weights and 11 biases). Inputs are the five UART bytes normalized as q/127.5−1. In Q8.8 encode input as round(256*(q/127.5−1)), export weights as round(256*w), clamped to signed 16 bits. For each layer, weights are stored neuron-major (all incoming weights for neuron 0, then neuron 1, etc.), followed by the layer's biases. Thus 20+4, then 16+4, then 12+3 words. For each neuron, accumulate signed products and add bias*256 in a wide signed accumulator (e.g. 40 bits), arithmetic shift right by 8, apply ReLU for hidden layers, and saturate to −32768…32767. Output layer has no activation. Argmax selects the action; ties favor the lowest action index. These conventions exactly match the included fixed-point simulator. A single time-shared multiplier is sufficient for the arithmetic workload in this small design. Verilog synthesis and real FPGA deployment remain student assignments.

### Reproducible simulation benchmark

Seed 42, 80 generations; evaluation seed 20261220, three non-training sets of 500 shots each:

| Set | Float | Q8.8 |
|---|---|---|
| 1 | 484/500 (96.8%) | 484/500 (96.8%) |
| 2 | 485/500 (97.0%) | 485/500 (97.0%) |
| 3 | 476/500 (95.2%) | 475/500 (95.0%) |

The initial untrained policy returned 98/500 on set 1. The table is a reproducible simulated return benchmark, not a guarantee of match win rate, a different random seed, or physical FPGA behavior.

## 6. Test and troubleshooting

Node 20 or later: run `npm test` in the project directory. No package install needed for these eleven automated tests. They cover autonomous left computer behavior, live ball speed scaling, physics, packet framing, simulated serial exchanges, 50 fixed control ticks, timeout, disconnect, canceled connection, reset, invalid messages, tab navigation, policy training, fixed-point conversion, and three 500-shot independent validation sets. The integration test uses a mocked DOM and Web Serial streams.

Optional real-browser test: install Playwright locally (`npm install --no-save playwright` and `npx playwright install chromium`), run the HTTP server from section 1, and in a separate terminal run `node tests/browser.test.cjs`. It uses a mock serial controller, not physical hardware. A full browser run was attempted during development but the sandbox Chromium executable was unavailable, so the browser test has not been verified end to end here. Actual Arduino/FPGA hardware and GitHub Pages deployment have not been tested.

If there is no port available, check cable, driver, browser permissions and whether another app owns the device. If TX increments but RX does not, verify baud, signal voltage, common ground, crossed TX/RX and the newline terminator. For RX errors check that replies are ASCII digits, not binary integers. Keep the game in the foreground and close other serial terminals.

Files: `rl.js` (training and policy arithmetic), `rl-ui.js` (training tab), `index.html` (layout), `style.css` (responsive styling), `engine.js` (physics and protocol), `app.js` (UI and serial), `arduino/` (optional demo sketch), `tests/` (verification).
