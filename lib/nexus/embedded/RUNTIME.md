# Embedded runtime: evaluation and decision (Phase 9)

Last checked 2026-12-04, Node 24.22.2, pnpm 10.34.5. Licence and version figures come from `npm view <pkg>`.

## Decision

**Arduino Uno R3 runs on avr8js 0.21.1 (MIT).** It installs with no dependencies, imports under Node 24 (its CommonJS
build) and in Next (its ES module build), and runs every bundled example in the tests at about 100–150× real time.
**ESP32-DevKitC and Raspberry Pi Pico are design and source only.** The UI says so wherever they appear.

## Candidates

| | avr8js (Wokwi) | rp2040js (Wokwi) | ESP32 |
|---|---|---|---|
| npm version / licence | 0.21.1 / MIT, no dependencies | 1.4.3 / MIT, Node ≥ 18 | No maintained npm emulator |
| Target | ATmega328P and other AVR8 (ATmega2560, ATtiny85…) | RP2040: 2 × Cortex-M0+ (ARMv6-M) | Xtensa LX6 dual core (ESP32), RISC-V (C3/C6) |
| Firmware format | Raw flash words. NEXUS feeds Intel HEX through its own parser | UF2 / HEX, plus the RP2040 boot ROM | ESP-IDF image with ROM, bootloader and partition table |
| GPIO | Ports with listeners, `setPin`, pin-change and external interrupts | GPIO/SIO, PIO state machines | — |
| Timers | Timer0/1/2: normal, CTC, fast and phase-correct PWM, compare outputs on pins | Timer, alarms, PWM slices | — |
| Interrupts | Vectored, priority by address, global I flag | NVIC | — |
| Serial | USART with TX callback, RX with `writeByte`, UBRR/U2X baud | UART0/1, USB CDC | — |
| ADC | Yes: channel voltages, AVcc/AREF/1.1 V references, conversion timing | Partial | — |
| Browser support | Plain JS, no WASM or workers needed | Plain JS | QEMU-based (Espressif's fork) needs a native or WASM build of tens of MB plus ROM images. Wokwi's ESP32 simulation is a closed hosted service |
| Toolchain to produce firmware | avr-gcc (not in the browser; none on this machine) | arm-none-eabi-gcc / Pico SDK (not in the browser) | xtensa-esp32-elf-gcc / ESP-IDF |
| Integration effort | Low: about 400 lines of glue (this folder) | Medium: needs a boot ROM image, UF2 loading and peripheral glue, and is useless without user-built UF2 files | Not practical in-browser |
| Performance (measured) | 16 M cycles in 110–150 ms on an Apple M4 under Node 24 (one emulated second) | Not measured (not installed) | — |

**Why not rp2040js now.** It is a credible emulator (MIT, it runs MicroPython in Wokwi), but nothing can produce
RP2040 firmware inside NEXUS. A Pico runtime would need users to import UF2 files built elsewhere, plus integration of the
boot ROM. This is left as a documented next step; the Pico stays source-only rather than being half-wired.

**Why no ESP32.** No open-source, in-browser ESP32 emulator is practical: QEMU-ESP32 is a heavy native/WASM build
with ROM blobs, and the only polished browser experience (Wokwi) is a hosted, closed service.

## Compilation

`which avr-gcc arduino-cli avra` finds none on this machine, and there is no free in-browser avr-gcc. So:

- **Source editing is separate from execution.** `sketch.ino` is reference source. The Compile button is shown,
  disabled, with the reason and the workaround (Arduino IDE: Sketch → Export Compiled Binary, then import the `.hex`).
- **Execution runs Intel HEX firmware.** `hex.ts` validates every record's checksum and rejects the whole file, with
  line-numbered reasons, on any error. It also rejects addresses beyond 32 KB, a missing EOF record and data after EOF.
- **Bundled example firmware is real machine code from documented source.** Each Uno example has a `.asm` file
  (hand-written ATmega328P assembly, with cycle counts in its comments). `avr-asm.ts` assembles it into `firmware.hex`.
  The Arduino C++ beside it is labelled "reference source; the bundled firmware is the hand-assembled equivalent".
- **The assembler is checked.** Every mnemonic's encoding is compared with avr8js's own test assembler
  (`avr8js/dist/cjs/utils/assembler.js`, used only in tests), and every example runs on the emulator in the tests.
  Users can edit an `.asm` file and press Assemble (the subset is listed in `avr-asm.ts`).

## Runtime wrapper (`avr-runtime.ts`)

- ATmega328P at 16 MHz, 32 KB flash, 2 KB SRAM. Ports B/C/D, Timer0/1/2, USART0 (TX and RX) and the ADC (AVcc = 5 V).
- `runCycles(n)`, `step()`, `reset()` and `runForBudget(ms, maxCycles)` are independent of animation frames. The page
  drives them from `requestAnimationFrame`, only while the tab is visible, in real time (`frameCycles`) or as fast as
  possible within a per-frame budget.
- Pins use Arduino names (D0–D13, A0–A5), mapped to port bits from the board data (`components/boards.ts`, e.g. `PB5`).
  Each pin snapshot gives its mode, level and driver (MCU, button, analog, pull-up, floating), and whether a timer
  drives it.
- **PWM duty and frequency** are measured from cycle-stamped pin edges over the whole periods of each 20 ms window.
- Virtual parts:
  - LED: brightness is the measured duty.
  - Push button to GND: honours the pull-up; a released button on a pin without a pull-up is reported as floating.
  - Potentiometer: sets the ADC channel voltage.
- Diagnostics:
  - the program counter leaving the loaded program;
  - an output driving HIGH into a pressed button (a short);
  - a floating input;
  - serial input waiting while RXEN0 is off;
  - an LED on a pin that is not an output.

## Verified behaviour (`__tests__/embedded-avr.test.ts`)

| Example | Check | Result |
|---|---|---|
| Blink | D13 half period | exactly 8 000 011 cycles (500.0007 ms) |
| Timer interrupt blink | toggle interval | 8 000 000 cycles (Timer1 CTC, clk/256, OCR1A 31249) |
| Button | D2 pull-up, press/release | D2 1/0; D13 follows within 100 cycles |
| Hardware PWM | D6 / D5 duty, frequency | 0.2500 / 0.7461 (datasheet 0.2539 / 0.7500, ±0.01 full scale); 976.56 Hz |
| Dimmer | ADC codes, duty | 1.00 V → 204, 2.50 V → 512, 4.00 V → 819 (exact); duty ±0.01 of (OCR0A+1)/256; 0 V → 0, 5 V → 1 |
| Serial | bytes, baud | exactly `Hello, NEXUS\r\n`, 8N1 at 9615 baud (UBRR0 103), bytes 16 645 cycles apart (one character is 16 640); echo works |

## Known limitations of the emulation

- **Fast PWM is one count short in avr8js 0.21.1.** Measured duty is OCR0x/256 where the datasheet gives (OCR0x+1)/256.
  With OCR0x = 0 the emulated pin stays high instead of producing a 1/256 spike. The dimmer handles 0 and 255 as the
  Arduino core's `analogWrite()` does (it disconnects the timer), so it behaves correctly at both ends. A test pins
  this deviation so any change in avr8js is noticed.
- **Not emulated:** SPI, I²C (TWI), EEPROM, watchdog, sleep modes and the analog comparator. Their registers read and
  write as plain memory.
- **Not modelled electrically:**
  - digital reads of analog pins use a 2.5 V threshold (the real VIL/VIH band is undefined between 1.5 V and 3 V);
  - DIDR0 is ignored;
  - output pins are ideal (no current limit or droop).
- **No bootloader.** The Uno's Optiboot isn't loaded, so firmware runs from address 0, as with ISP programming.
- **Timing is cycle-based.** Emulated time is exact in CPU cycles. Wall-clock pacing follows the host and shows how
  fast emulation is running compared with real time.
