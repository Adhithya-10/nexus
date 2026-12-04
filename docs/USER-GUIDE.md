# NEXUS user guide

This guide is organised by task. Beginners can follow sections 1 to 6 in order. Engineers can go straight to the analysis, PCB, firmware and project sections. Button and menu names are written as they appear on screen.

Everything you do is stored in this browser only. Read "Save, export and import projects" before you rely on NEXUS for real work.

## 1. First steps: the workspace

Open `/workspace`. On a first visit, a **Getting started** guide titled "How NEXUS works" appears at the top. It shows the workflow (Learn → Build → Simulate → Make) and six entry points. Each entry point opens a real, editable example:

| Entry | Opens |
|---|---|
| Learn electronics | The first lesson, `/learn/voltage-current-resistance` |
| Explore components | The Component Explorer, `/components` |
| Build a first circuit | The LED-and-resistor circuit in Build, `/build?example=led-resistor` |
| Run a simulation | An RC low-pass in the AC sweep, `/simulate?lab=ac&example=ac-rc-lowpass` |
| Try embedded | Blink on the emulated Arduino Uno, `/embedded?example=uno-blink` |
| Create a PCB | The LED circuit's PCB tab, `/build?example=led-resistor&tab=pcb` |

**Hide this guide** folds it to a single link, **Show the getting-started guide**, which brings it back. NEXUS remembers the choice in this browser.

These controls work on every workspace page:

- **⌘K / Ctrl+K** or **/** searches pages, lessons, parts, calculators and labs.
- **[** collapses the sidebar, and **]** collapses the properties panel.
- **Settings** has grid, reduced motion, density and precision options, plus **Clear progress**, which clears learning progress and recent items.

## 2. Take a lesson

1. Open `/learn` and pick one of the 10 available lessons. Lessons marked planned have no content yet.
2. Each lesson has:
   - an explanation and equations with units;
   - an interactive lab: change a value and the numbers follow;
   - applications and a worked example;
   - a knowledge check (quiz).
3. Progress is tracked as parts reached and best quiz score. A lesson completes by itself when you have reached every part and scored at least 80 % on the quiz. You can also press **Mark lesson complete**.
4. Each lesson's side panel (Practise) opens a matching example in Build, for example Ohm's law → the LED and series resistor, Capacitors → RC charging, Transistors → the NPN LED switch (Logic gates has none: its circuits are in Simulate's Digital mode). From Build, File → **AC sweep in Simulate** or **Transient in Simulate** continues with your own circuit ("My Build circuit"). The panel also links to the circuit assistant.

## 3. Build the LED circuit on the breadboard

The fastest start is the example. Open `/build?example=led-resistor`, or choose File → Examples · DC → **LED with series resistor**. It is a red LED and a 330 Ω resistor across 5 V, already wired. The example's own steps describe the wiring:

1. The bench supply's + goes to the red top rail and − to the blue rail. The ground symbol marks the blue rail as 0 V.
2. A jumper takes + from the rail to column 10. R1 bridges column 10 to column 14.
3. The LED's long lead (anode) sits in column 14 and its cathode in column 15, which returns to the blue rail.

To build it yourself:

1. Start from **Start blank** on the empty canvas, or from File → **New circuit**.
2. Find parts in the palette (**Search parts…**): Resistor, LED, DC voltage source, Ground. Click or drag a part onto the board, and its leads seat in the holes.
3. Press **W** (the Wire tool) and click from hole to hole to draw jumper wires. While the Wire tool is active, pick a wire colour in the toolbar. Press **Esc** or **V** to return to Select.
4. Select a part to edit its values in the properties panel. Try 1 kΩ, then 100 Ω, and watch the current and the warnings.
5. Hover over a hole or lead to see its net in the status bar.

Use **Beginner** or **Pro** in the toolbar to choose how much detail is shown.

## 4. Read DC results and the rule check

- **Run** (⌘↵ / Ctrl+Enter) solves the DC operating point. With **Auto** ticked, it re-runs after every change.
- The status bar shows the solver state:
  - "Solved · … unknowns · … it" when the solve succeeded;
  - "No solution · <code>" when it failed;
  - "Results out of date" after a change.
- Turn **Show node voltages (V)** and **Show branch currents (I)** on or off to show or hide the values on the canvas.
- The **Results** tab (key 4) has three sections:
  - **DC operating point**: each part's voltage, current and power;
  - **Node voltages (to ground)**;
  - **Transistor operating points**: region, V_BE/V_GS, V_CE/V_DS and currents, for circuits that have transistors.
- When the solver cannot give an answer (missing ground, floating parts, contradictory sources, non-convergence), it shows the diagnostic and no numbers.
- **ERC** in the status bar shows the counts of errors, warnings and info items. Click it for the list. The **Netlist** tab (key 3) shows the nets, the full **Electrical rule check** and the SPICE netlist.
- The **Multimeter probe** tool measures DC volts and amps by net or by clicking the canvas. **10 MΩ input** models a real meter's loading and re-solves the changed circuit.
- For the LED example, expect about 9 mA, with a little under 2 V across the LED.

## 5. Switch to the schematic

Click the **Schematic** tab, or press **2**. It shows the same circuit: both views share one netlist.

- Moving a part in the schematic never changes its connections.
- Connections made only on the breadboard appear as dashed lines, with the note "connections not drawn in this view". There is no auto-router: draw them with the Wire tool if you want them routed.
- **R** rotates the selection in the current view. Crossing wires are not joined; a tap onto a wire makes a junction.
- File → Export → **Schematic SVG** or **Schematic PNG** saves a drawing.

## 6. AC (Bode) and transient analysis

AC and transient run in Simulate. To get there from Build, use File → Analyse → **AC sweep in Simulate** or **Transient in Simulate**. Examples from the AC and transient groups also show an **Analyse in Simulate →** button.

In Simulate, the **Circuit** picker offers built-in examples ("Example · …") and **My Build circuit**, which is the circuit currently open in Build. Examples are read-only here. To change one, open it in Build, then choose My Build circuit.

**AC sweep** (`/simulate?lab=ac`)

1. Choose the circuit, for example **RC low-pass filter**.
2. Set **Sweep** (log per decade, or linear), **Start**, **Stop**, the points, the **Stimulus source**, the **Output net** and the **Reference net**. The plot follows the settings.
3. Read magnitude and phase from the Bode plot. The −3 dB and resonance markers are found on the solved curve. Your Build circuit's default sweep starts at 1 Hz.
4. **Export CSV** downloads the Bode data.

**Transient** (`/simulate?lab=tran`)

1. Choose a circuit, for example **RC charging**.
2. Set the **Stop time** and **Time step**. The point count is shown under the time step.
3. Set the **Integration** method (backward Euler or trapezoidal), the **Initial conditions** and each source's waveform.
4. Press **Run**. The run happens in a background worker with a progress bar, and **Cancel** stops it. A cancelled run is discarded.
5. The circuit-driven oscilloscope has two channels from any nets, time and voltage cursors, and measurements. **CSV (displayed)** and **CSV (all traces)** download the data.

Limits are checked before a run starts: 200,000 steps in the worker, 100,000 if it falls back to the page, and about 64 MB of trace memory. A run that reaches its compute budget returns a partial trace marked at its stop time.

## 7. Advanced analysis

Open `/simulate?lab=analysis`, or choose **Advanced analysis** in the Simulate sidebar. Pick a circuit: any DC, AC or transient example, or My Build circuit. Then pick the **Analysis type** and tick the **Outputs to measure**. Every result re-solves the circuit with the real DC, AC or transient solver.

The analysis types are:

- **Parameter sweep:** **Vary** one part value, **Linear** or **Logarithmic**, from **Start** to **Stop** over a number of **Samples**. Tick "Keep each run's Bode curve (overlay)" to overlay AC curves.
- **Tolerance:** set each part's band (± % or absolute) and distribution (**Uniform**, or **Normal (±3σ, truncated)**). "Enumerate all corners" works for up to 10 parameters, and you can add random samples with a seed.
- **Monte Carlo:** **Samples (≤ 10 000)** and a **Seed**. The same seed and settings reproduce the same numbers exactly. Optional lower and upper limits give an estimated yield. Results include statistics with percentiles, a histogram and scatter plots, and the min and max are labelled as observed, not guaranteed.
- **Sensitivity:** central differences checked at two step sizes. Unstable estimates are flagged, and results are shown as ranked bars.
- **Optimise:** search one part over an E-series range to **Hit a target**, **Minimise** or **Maximise** an output. The answer is the best value within the searched set only. On My Build circuit, **Apply in Build…** sends the value to Build, which asks you to confirm before changing the circuit. The change can be undone.
- **Power & thermal:** per-part power, the supply/consumption balance, use of ratings, and a ΔT = P·θ estimate from a θ you enter. This is not a thermal simulation.

Press **Run analysis**. Multi-run jobs run in a background worker with progress and **Cancel**. Limits are checked before running: 10,000 samples, 20,000 solver calls, 20,000 points per transient run and 2,000,000 transient points per job. A job over a limit is refused before it starts, with the reason. Each result panel has a **Download CSV** button. **Save configuration** keeps the set-up in this browser, and **Download configuration** saves it as a file.

## 8. Lay out a PCB and export Gerbers

1. In Build, open the **PCB** tab (key **6**), or go to `/build?example=led-resistor&tab=pcb`.
2. Press **Create board from this circuit**. Each part gets a footprint with an explicit pin-to-pad map. Parts without a verified footprint are listed as unassigned, never guessed. Alternatively, open one of the **Verified example boards** (LED, divider, RC low-pass, NPN switch).
3. Tools:
   - **Select** (S) moves parts, and **R** rotates.
   - **Route** (T) draws 45° traces. Click to add points, press **Enter** to finish and **Esc** to cancel.
   - **X** switches between the top and bottom copper layers. While routing, it adds a via and continues on the other layer.
   - **Via** (V) places a via, and **F** fits the board to the view.
   - ⌘Z / ⇧⌘Z undo and redo board edits.
4. The **DRC** panel lists the problems it finds: unrouted connections, shorts, clearance, hole clearance and board-edge issues. Click an issue to go to it. A trace that would end on another net's copper is refused, and NEXUS names the net it would short.
5. After you change the circuit, **Sync from circuit** updates the board and reports what changed. Copper whose net changed is kept, marked for review.
6. **Save board to project** stores the board with the project in the Project Hub. Save the circuit first (⌘S).
7. The **Export** panel lets you **Download** each file or **Download all**: Gerber copper, mask, silkscreen and edge layers, Excellon drill files, the netlist, a BOM and a placement file. The board is also saved as JSON.

The Gerber and Excellon files are marked **experimental**. They were checked by NEXUS's own reader and by the tracespace parser (see `docs/VALIDATION.md`), not by a fabricator. Inspect them in a CAM viewer and get the fabricator's DFM report before ordering boards.

## 9. Arduino Uno firmware in Embedded

1. Open `/embedded?example=uno-blink`, or choose a board under **Board** and an example under **Examples**. The executable Uno examples are:
   - Blink;
   - Timer interrupt blink;
   - Button to LED;
   - Hardware PWM;
   - Potentiometer dimmer (ADC → PWM);
   - Serial hello and echo.
2. Press **Run** (⌘↵ / Ctrl+Enter). **Pause**, **Step** and **Reset** control execution. **1× real time** runs at 16 MHz when the device keeps up, and **Max speed** runs as fast as it can.
3. The virtual board shows the LEDs, a button, a potentiometer and live pin states, including PWM duty and frequency. The **Serial monitor** sends and receives text at a chosen baud rate and line ending. The **CPU** and **Diagnostics** tabs show the processor state.
4. There is no C++ compiler in the browser, so **Compile** is unavailable and explains why. Build your sketch elsewhere instead:
   1. In the Arduino IDE, choose Tools → Board → Arduino Uno.
   2. Choose Sketch → Export Compiled Binary.
   3. In NEXUS, press **Import .hex** and pick the `.ino.hex` file, not the `with_bootloader` one.

   HEX files must be at most 512 KB, and their checksums are validated.
5. The bundled firmware is written in assembly (the `.asm` files). Edit an `.asm` file and press **Assemble** to rebuild `firmware.hex`. The `.ino` files are reference source only.
6. ESP32 and Pico examples are source only: Run is disabled.
7. Opened from a Project Hub project (**Open in Embedded**, which uses `?project=<id>`), firmware edits are saved back to that project.

## 10. Save, export and import projects (Project Hub)

**In Build**

- **Save** (⌘S) stores the circuit in this browser and mirrors it into the Project Hub. Your work is also autosaved for recovery. After an unexpected reload, Build restores unsaved work and tells you so.
- File → **Open…** lists saved circuits.
- File → Export saves the circuit as a **Project (NEXUS JSON)** (`.nexus.json`), a **Bill of materials** (`.csv`), a **SPICE netlist** (`.cir`) or a **Schematic SVG** or **PNG**.
- File → **Import project…** opens a project file.

**In the Project Hub** (`/projects`)

- **New project** starts from a template, a blank circuit or one of Build's examples. The templates are: LED, voltage divider, Wheatstone bridge, NPN LED switch, RC charging, RC low-pass, series RLC, full adder and Arduino blink.
- **Import…** opens a project file.
- Search by name, tags, notes or part reference, and filter by category, difficulty or favourite.
- A project's details have **Open in Build** and, for projects with firmware, **Open in Embedded**.
- **Versions:** **Save version** makes a named snapshot. **Restore…** brings one back, and saves the current state as "Before restore" first. Versions exist in this browser only.
- **Export:**
  - **Project file**: everything in one `.nexus.json` (format v3);
  - the schematic, the bill of materials, notes, simulation settings and firmware files;
  - **Engineering report**: **Open printable report**, or download it as Markdown or HTML.
- Deleted projects go to **Trash**, where you can restore them. They are removed for good 30 days after deletion.

**Limits**

- A project file is at most 8 MB, in both Build and the Project Hub.
- A circuit has at most 400 parts, 2000 wires and 2000 nodes. Files over these limits are refused, with the reason.
- A firmware HEX file is at most 512 KB.

Importing a project whose id already exists creates a separate copy and tells you so. Older project files (v1 and v2) are migrated automatically.

**Backing up:** export each project's **Project file** and keep the files somewhere safe. Clearing the browser's site data deletes everything NEXUS stored.

## 11. Toolkit calculators

Open `/toolkit`, or link straight to one calculator with `/toolkit?tool=<id>` (for example `/toolkit?tool=led-resistor`). The 27 calculators are grouped as Circuit, AC & analog, and Communications. Each one has:

- **Inputs** with units and validation;
- live results;
- the **Formula** and the working **Step by step**;
- a live schematic;
- **Presets**, **Reset** and **Copy result**.

Changing a unit keeps the number you typed (4.7 kΩ becomes 4.7 Ω); it does not convert the value.

## 12. Keyboard shortcuts

In Build, press **?** or choose File → **Keyboard shortcuts** to see the list.

**Build editor**

| Keys | Action |
|---|---|
| V / Esc | Select tool (Esc also cancels a wire or placement, then clears the selection) |
| W | Wire tool |
| R | Rotate the selection (in the current view) |
| Space | Toggle a selected switch |
| Delete / Backspace | Delete the selection |
| ⌘D / Ctrl+D | Duplicate |
| Arrow keys | Nudge selected parts |
| ⌘Z / Ctrl+Z | Undo |
| ⇧⌘Z / Ctrl+Y | Redo |
| F | Fit to view |
| + / − | Zoom in / out |
| ⌘↵ / Ctrl+Enter | Run DC analysis |
| ⌘S / Ctrl+S | Save to this browser |
| 1 2 3 4 5 6 | Breadboard · Schematic · Netlist · Results · Assistant · PCB |
| ? | Show the shortcuts list |

The shortcuts dialog lists all six tab keys.

**On a focused part or wire** (keyboard access to the canvas)

| Keys | Action |
|---|---|
| Tab / ⇧Tab | Move focus between parts and wires on the canvas |
| Enter / Space | Select the focused item (⇧ adds or removes it); Space on a selected switch toggles it |
| Arrow keys | Move one grid step (schematic) or one hole (breadboard) |
| ⇧ + Arrow keys | Move 5 steps |
| R | Rotate 90° |
| Delete / Backspace | Delete it |

**Wiring without a mouse.** Select a part (Tab to it, then Enter), open **Connections** in the properties panel, choose one of its pins under **Connect pin** and another part's pin under **To**, then press **Connect with a wire**. The wire is an ordinary one: it appears straight in the schematic, joins the two nets, is announced ("Wire added: R1.Lead 2 to R2.Lead 1."), and Undo removes it. The same section lists each pin and the net it is on.

**Dialogs and menus.** Focus moves into a dialog when it opens, Tab stays inside it, Escape closes it, and focus returns to the button that opened it. Menus open with Enter, move with the arrow keys, and Escape returns to the menu button.

**Code editor (Embedded).** Tab indents. To leave the editor with the keyboard, press Escape, then Tab.

**PCB canvas.** Footprints are selected, moved and routed with a pointer; there is no keyboard path on the board yet (see Known limitations).

**PCB tab:** S (select), T (route), V (via), X (switch layer, or add a via while routing), R (rotate), F (fit), Enter (finish a trace), Esc (cancel), Delete, and ⌘Z / ⇧⌘Z.

**Everywhere in the workspace:** ⌘K or / (search), [ (sidebar), ] (properties panel).

**Embedded:** ⌘↵ / Ctrl+Enter runs or pauses the firmware.

## 13. Troubleshooting

**"Browser storage is full"**

The browser has run out of space for this site.

- In the Project Hub, empty the Trash and delete projects or saved versions you no longer need, then try again.
- If an Advanced analysis set-up cannot be saved, use **Download configuration** instead.
- Export important projects as files first.

**"This project was saved by a newer NEXUS"**

The file's format version is newer than this copy of NEXUS can read, so it is refused and nothing is changed. Open it with an up-to-date NEXUS. Stored data written by a newer version is also left unloaded rather than misread. The PCB tab, for example, says "The saved board was written by a newer or unknown version and was not loaded."

**Results marked stale or out of date**

NEXUS never shows numbers for a circuit that has changed since they were computed:

- **Build:** the status bar says "Results out of date", and the Results tab says **Out of date.** and hides the numbers. Press **Run again**, or tick **Auto**.
- **Transient:** "Settings changed: Run again" means the trace on screen came from different settings. Press **Run**.
- **Project Hub:** a saved analysis result marked **Stale** means the circuit changed electrically after it was saved. Run the analysis again. The engineering report flags stale results without their values.
- **Assistant:** a proposed change made against an older circuit is refused, not applied. Ask again.

**A project link opens the wrong circuit**

If `/build?project=<id>` names a project that was deleted or moved to Trash, Build says so and shows your last circuit. Restore the project from Trash in the Project Hub first.

**"Build's saved-projects store was unreadable" in the Project Hub**

A stored item could not be read (for example after a browser extension or a manual edit damaged it). NEXUS never overwrites such data silently: when something new is saved over it, the old bytes are first kept under the same key with `.damaged` added. The Project Hub lists it under "stored items could not be read" with **Download raw copy** and **Delete the old copy…**. Projects already in the Hub are not moved to Trash because of it; they are written back to Build's Open… list. If Build's recovery copy is unreadable, Build says so when it opens.

**A link opens the example gallery instead of an example**

`/build?example=<id>` with an id NEXUS doesn't know shows a warning and your last circuit. File → Examples lists the real ones. After an example opens, the address loses `?example=`, so a reload shows what you were working on rather than a fresh example.

**A file can't be imported**

The import dialog lists the reasons, such as a file over 8 MB, an unreadable file, invalid JSON or a circuit over the size limits. A HEX file in Embedded is rejected if it is over 512 KB or has a bad checksum.
