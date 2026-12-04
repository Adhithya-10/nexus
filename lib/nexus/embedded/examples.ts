// Bundled embedded examples. Each Uno example ships two texts:
//   - `sketch`: the Arduino C++ an engineer would write. It is REFERENCE SOURCE ONLY: NEXUS has no compiler, and this
//     text is never compiled or executed here.
//   - `asm`: hand-written ATmega328P assembly doing the same job, assembled by lib/nexus/embedded/avr-asm.ts into the
//     firmware the emulator runs. Cycle counts in the comments are the documented intent; the tests measure them.
// Only examples whose firmware is checked by lib/nexus/__tests__/embedded-avr.test.ts carry status "executable".
// ESP32 and Pico examples are source only: there is no emulator for those chips in NEXUS.

import { assemble, type AsmLine } from "./avr-asm.ts";
import { toIntelHex } from "./hex.ts";
import type { EmbeddedBoardId, FirmwareBundle, FirmwareFile } from "./model.ts";
import type { VirtualPart } from "./avr-runtime.ts";

export type ExampleStatus = "executable" | "source-only";

export type EmbeddedExample = {
  readonly id: string;
  readonly title: string;
  readonly board: EmbeddedBoardId;
  readonly summary: string;
  readonly concepts: ReadonlyArray<string>;
  /** Bill of materials beyond the board. */
  readonly components: ReadonlyArray<string>;
  readonly wiring: ReadonlyArray<{ readonly pin: string; readonly to: string }>;
  /** Arduino-style source: human-readable reference, never compiled by NEXUS. */
  readonly sketch: string;
  /** Assembly the bundled firmware is built from (Uno only). */
  readonly asm?: string;
  /** Virtual parts the emulator wires up for this example. */
  readonly parts: ReadonlyArray<VirtualPart>;
  readonly expected: string;
  readonly explanation: ReadonlyArray<string>;
  readonly status: ExampleStatus;
  /** What the automated test checks (shown in the UI next to the status). */
  readonly verifiedBy?: string;
};

const STACK = `    ldi   r16, lo8(RAMEND)   ; stack pointer to the top of SRAM (the C runtime does this before main)
    out   SPL, r16
    ldi   r16, hi8(RAMEND)
    out   SPH, r16`;

// ---------- 1. Blink (busy-wait) ----------

const BLINK_ASM = `; Blink: toggles D13 (PB5, the Uno's on-board "L" LED) every 500 ms with a cycle-counted delay.
; ATmega328P at 16 MHz. One half period = 2 (sbi) + 3 (rcall) + 8 000 004 (delay) + 2 (rjmp)
;                                       = 8 000 011 cycles = 500.0007 ms.
.equ PINB   = 0x03        ; I/O addresses (datasheet §36, register summary)
.equ DDRB   = 0x04
.equ SPL    = 0x3D
.equ SPH    = 0x3E
.equ RAMEND = 0x08FF

.org 0x0000
reset:
${STACK}
    sbi   DDRB, 5           ; pinMode(13, OUTPUT)
loop:
    sbi   PINB, 5           ; writing 1 to PINB5 toggles PORTB5 (§14.2.2)   2 cycles
    rcall delay_500ms       ;                                              3 cycles
    rjmp  loop              ;                                              2 cycles

; 1 (ldi) + 40 × 200 000 − 1 (last brne falls through) + 4 (ret) = 8 000 004 cycles
delay_500ms:
    ldi   r18, 40
outer:                      ; one pass = 2 + (4 × 49 999 − 1) + 1 + 2 = 200 000 cycles
    ldi   r24, lo8(49999)
    ldi   r25, hi8(49999)
inner:
    sbiw  r24, 1            ; 2 cycles
    brne  inner             ; 2 cycles taken, 1 on exit
    dec   r18               ; 1
    brne  outer             ; 2 taken, 1 on exit
    ret                     ; 4
`;

const BLINK_INO = `// Blink — reference source (Arduino C++). NEXUS does not compile this file;
// the bundled firmware is the hand-assembled equivalent in blink.asm.

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);       // D13, the on-board "L" LED
}

void loop() {
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
  delay(500);                         // 500 ms high, 500 ms low → 1 Hz
}
`;

// ---------- 2. Blink with a Timer1 interrupt ----------

const TIMER_ASM = `; Timer blink: Timer1 in CTC mode raises COMPA every 500 ms; the interrupt toggles D13.
; 16 MHz / 256 (prescaler) / (31 249 + 1) = 2 Hz compare rate → 8 000 000 cycles between toggles.
.equ PINB   = 0x03
.equ DDRB   = 0x04
.equ SPL    = 0x3D
.equ SPH    = 0x3E
.equ RAMEND = 0x08FF
.equ TIMSK1 = 0x6F        ; data-space addresses (reach them with sts)
.equ TCCR1A = 0x80
.equ TCCR1B = 0x81
.equ OCR1AL = 0x88
.equ OCR1AH = 0x89
.equ TOP    = 31249

.org 0x0000               ; reset vector
    rjmp  reset
.org 0x0016               ; TIMER1_COMPA vector (vector 12, word address 0x16)
    rjmp  timer1_compa
.org 0x0034               ; first word after the 26 interrupt vectors
reset:
${STACK}
    sbi   DDRB, 5           ; D13 output
    ldi   r16, hi8(TOP)     ; 16-bit register: write the high byte first (§15.3)
    sts   OCR1AH, r16
    ldi   r16, lo8(TOP)
    sts   OCR1AL, r16
    ldi   r16, 0
    sts   TCCR1A, r16
    ldi   r16, (1<<3) | (1<<2)  ; WGM12 = CTC (TOP = OCR1A), CS12 = clk/256
    sts   TCCR1B, r16
    ldi   r16, (1<<1)           ; OCIE1A: enable the compare-match A interrupt
    sts   TIMSK1, r16
    sei
idle:
    rjmp  idle              ; the CPU idles; the timer does the timing

timer1_compa:
    sbi   PINB, 5           ; toggle D13
    reti
`;

const TIMER_INO = `// Timer blink — reference source (Arduino C++). NEXUS does not compile this file;
// the bundled firmware is the hand-assembled equivalent in timer-blink.asm.

ISR(TIMER1_COMPA_vect) {
  PINB = _BV(PINB5);                   // toggle D13
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  noInterrupts();
  TCCR1A = 0;
  TCCR1B = _BV(WGM12) | _BV(CS12);     // CTC, clk/256
  OCR1A = 31249;                       // 16 MHz / 256 / 31 250 = 2 Hz
  TIMSK1 = _BV(OCIE1A);
  interrupts();
}

void loop() {}
`;

// ---------- 3. Button to LED ----------

const BUTTON_ASM = `; Button: D13 lights while the push button on D2 is pressed.
; D2 is an input with the internal pull-up (≈20–50 kΩ); the button connects D2 to GND, so pressed reads 0.
.equ PIND  = 0x09
.equ DDRD  = 0x0A
.equ PORTD = 0x0B
.equ DDRB  = 0x04
.equ PORTB = 0x05

.org 0x0000
reset:
    cbi   DDRD, 2           ; pinMode(2, INPUT_PULLUP): DDRD2 = 0 …
    sbi   PORTD, 2          ; … and PORTD2 = 1 enables the pull-up
    sbi   DDRB, 5           ; pinMode(13, OUTPUT)
loop:
    sbic  PIND, 2           ; skip the next instruction if D2 is low (pressed)
    rjmp  released
    sbi   PORTB, 5          ; pressed: LED on
    rjmp  loop
released:
    cbi   PORTB, 5          ; released: LED off
    rjmp  loop
`;

const BUTTON_INO = `// Button — reference source (Arduino C++). NEXUS does not compile this file;
// the bundled firmware is the hand-assembled equivalent in button.asm.

const int BUTTON = 2;   // push button between D2 and GND
const int LED = 13;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);   // released reads HIGH, pressed reads LOW
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, digitalRead(BUTTON) == LOW ? HIGH : LOW);
}
`;

// ---------- 4. Hardware PWM ----------

const PWM_ASM = `; PWM: Timer0 fast PWM drives D6 (OC0A) at 25 % and D5 (OC0B) at 75 % duty.
; Fast PWM, TOP = 0xFF, non-inverting: the pin is high for OCR0x + 1 of every 256 timer counts.
;   D6: (64 + 1) / 256 = 25.39 %     D5: (191 + 1) / 256 = 75.00 %
; clk/64 → 16 MHz / 64 / 256 = 976.56 Hz (the Arduino core's analogWrite frequency on D5/D6).
.equ DDRD   = 0x0A
.equ TCCR0A = 0x24
.equ TCCR0B = 0x25
.equ OCR0A  = 0x27
.equ OCR0B  = 0x28

.org 0x0000
reset:
    sbi   DDRD, 6           ; D6 (OC0A) output
    sbi   DDRD, 5           ; D5 (OC0B) output
    ldi   r16, 64
    out   OCR0A, r16
    ldi   r16, 191
    out   OCR0B, r16
    ldi   r16, (1<<7) | (1<<5) | (1<<1) | (1<<0)  ; COM0A1 | COM0B1 (non-inverting) | WGM01 | WGM00 (fast PWM)
    out   TCCR0A, r16
    ldi   r16, (1<<1) | (1<<0)                    ; CS01 | CS00: clk/64
    out   TCCR0B, r16
idle:
    rjmp  idle              ; the timer hardware generates both waveforms
`;

const PWM_INO = `// PWM — reference source (Arduino C++). NEXUS does not compile this file;
// the bundled firmware is the hand-assembled equivalent in pwm.asm.

void setup() {
  pinMode(6, OUTPUT);
  pinMode(5, OUTPUT);
  analogWrite(6, 64);    // ≈25 % duty at 976.56 Hz (Timer0, OC0A)
  analogWrite(5, 191);   // 75 % duty (Timer0, OC0B)
}

void loop() {}
`;

// ---------- 5. ADC to PWM ----------

const ADC_ASM = `; Dimmer: reads the potentiometer on A0 and sets the brightness of the LED on D6.
; ADC: AVcc (5 V) reference, left-adjusted so ADCH holds the top 8 of 10 bits; clk/128 = 125 kHz ADC clock.
; PWM: Timer0 fast PWM on OC0A (D6), clk/64. OCR0A = ADC >> 2, like analogWrite(6, analogRead(A0) / 4).
; As in the Arduino core's analogWrite(), 0 and 255 disconnect the timer and drive the pin LOW / HIGH, because fast
; PWM cannot produce a true 0 % (OCR0A = 0 still gives a 1/256 spike) and 255 → 100 % only by the same rule.
.equ PORTD  = 0x0B
.equ DDRD   = 0x0A
.equ TCCR0A = 0x24
.equ TCCR0B = 0x25
.equ OCR0A  = 0x27
.equ ADCL   = 0x78        ; data-space addresses
.equ ADCH   = 0x79
.equ ADCSRA = 0x7A
.equ ADMUX  = 0x7C
.equ DIDR0  = 0x7E
.equ PWM_ON  = (1<<7) | (1<<1) | (1<<0)   ; COM0A1 (OC0A non-inverting) | WGM01 | WGM00 (fast PWM)
.equ PWM_OFF = (1<<1) | (1<<0)            ; fast PWM, OC0A disconnected (the pin follows PORTD6)

.org 0x0000
reset:
    sbi   DDRD, 6
    ldi   r16, PWM_ON
    out   TCCR0A, r16
    ldi   r16, (1<<1) | (1<<0)            ; clk/64
    out   TCCR0B, r16
    ldi   r16, (1<<6) | (1<<5)            ; REFS0 (AVcc) | ADLAR | MUX = 0 (A0)
    sts   ADMUX, r16
    ldi   r16, 1
    sts   DIDR0, r16                      ; disable A0's digital input buffer
    ldi   r16, (1<<7) | 7                 ; ADEN | ADPS = 128
    sts   ADCSRA, r16
loop:
    lds   r16, ADCSRA
    ori   r16, (1<<6)                     ; ADSC: start a conversion
    sts   ADCSRA, r16
wait:
    lds   r16, ADCSRA
    sbrc  r16, 6                          ; ADSC reads 1 until the conversion is done
    rjmp  wait
    lds   r17, ADCL                       ; read ADCL first, then ADCH (§24.9.3)
    lds   r16, ADCH
    cpi   r16, 0
    breq  off
    cpi   r16, 255
    breq  full
    out   OCR0A, r16                      ; 1–254: hardware PWM
    ldi   r18, PWM_ON
    out   TCCR0A, r18
    rjmp  loop
off:                                      ; 0: digitalWrite(6, LOW)
    ldi   r18, PWM_OFF
    out   TCCR0A, r18
    cbi   PORTD, 6
    rjmp  loop
full:                                     ; 255: digitalWrite(6, HIGH)
    ldi   r18, PWM_OFF
    out   TCCR0A, r18
    sbi   PORTD, 6
    rjmp  loop
`;

const ADC_INO = `// Dimmer — reference source (Arduino C++). NEXUS does not compile this file;
// the bundled firmware is the hand-assembled equivalent in dimmer.asm.

void setup() {
  pinMode(6, OUTPUT);
}

void loop() {
  int raw = analogRead(A0);       // 0–1023 for 0–5 V
  analogWrite(6, raw / 4);        // 0–255 duty on D6
}
`;

// ---------- 6. Serial ----------

const SERIAL_ASM = `; Serial: prints "Hello, NEXUS" on USART0 at 9600 baud (8N1), then echoes every byte it receives.
; UBRR0 = 16 MHz / (16 × 9600) − 1 = 103 → 16 MHz / (16 × 104) = 9615 baud (+0.16 %).
; One 8N1 character = 10 bits = 104 × 16 × 10 = 16 640 cycles (1.04 ms).
.equ SPL    = 0x3D
.equ SPH    = 0x3E
.equ RAMEND = 0x08FF
.equ UCSR0A = 0xC0        ; data-space addresses
.equ UCSR0B = 0xC1
.equ UCSR0C = 0xC2
.equ UBRR0L = 0xC4
.equ UBRR0H = 0xC5
.equ UDR0   = 0xC6
.equ UBRR   = 103

.org 0x0000
reset:
${STACK}
    ldi   r16, hi8(UBRR)
    sts   UBRR0H, r16
    ldi   r16, lo8(UBRR)
    sts   UBRR0L, r16
    ldi   r16, (1<<4) | (1<<3)    ; RXEN0 | TXEN0
    sts   UCSR0B, r16
    ldi   r16, (1<<2) | (1<<1)    ; UCSZ01 | UCSZ00: 8 data bits, no parity, 1 stop bit
    sts   UCSR0C, r16
    ldi   ZL, lo8(message * 2)    ; Z = byte address of the string in flash
    ldi   ZH, hi8(message * 2)
print:
    lpm   r16, Z+
    tst   r16
    breq  echo                    ; stop at the terminating 0
    rcall tx
    rjmp  print
echo:
    lds   r17, UCSR0A
    sbrs  r17, 7                  ; RXC0: a received byte is waiting
    rjmp  echo
    lds   r16, UDR0
    rcall tx
    rjmp  echo

tx:                               ; send r16 when the transmit buffer is empty
    lds   r17, UCSR0A
    sbrs  r17, 5                  ; UDRE0
    rjmp  tx
    sts   UDR0, r16
    ret

message:
    .db "Hello, NEXUS", 13, 10, 0
`;

const SERIAL_INO = `// Serial — reference source (Arduino C++). NEXUS does not compile this file;
// the bundled firmware is the hand-assembled equivalent in serial.asm.

void setup() {
  Serial.begin(9600);
  Serial.print("Hello, NEXUS\\r\\n");
}

void loop() {
  if (Serial.available()) {
    Serial.write(Serial.read());   // echo
  }
}
`;

// ---------- Source-only examples (no emulator for these chips) ----------

const ESP32_INO = `// ESP32-DevKitC V4 — Wi-Fi status LED. Source only: NEXUS has no ESP32 emulator.
// Build and flash with the Arduino IDE (esp32 core) or PlatformIO.
#include <WiFi.h>

const int LED = 2;   // GPIO2: strapping pin, must be low or floating at reset (fine for an LED with a resistor)

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  WiFi.begin("your-ssid", "your-password");
}

void loop() {
  bool up = WiFi.status() == WL_CONNECTED;
  digitalWrite(LED, up ? HIGH : (millis() / 250) % 2);   // solid when connected, fast blink while joining
  delay(20);
}
`;

const PICO_C = `// Raspberry Pi Pico (RP2040) — blink the on-board LED on GP25. Source only: NEXUS has no RP2040 emulator.
// Build with the Pico SDK (CMake) or the Arduino-Pico core, then drag the .uf2 onto the RPI-RP2 drive.
#include "pico/stdlib.h"

int main() {
    const uint LED = 25;              // GP25 drives the on-board LED (original Pico, not Pico W)
    gpio_init(LED);
    gpio_set_dir(LED, GPIO_OUT);
    while (true) {
        gpio_put(LED, 1);
        sleep_ms(500);
        gpio_put(LED, 0);
        sleep_ms(500);
    }
}
`;

// ---------- The list ----------

const L13: VirtualPart = { kind: "led", id: "L", pin: "D13", label: "On-board LED L", colour: "#f5c451" };

export const EXAMPLES: ReadonlyArray<EmbeddedExample> = [
  {
    id: "uno-blink",
    title: "Blink",
    board: "arduino-uno-r3",
    summary: "Toggles the on-board LED every 500 ms with a cycle-counted delay loop.",
    concepts: ["Digital output", "Busy-wait timing", "Instruction cycles"],
    components: ["Arduino Uno R3 (on-board LED L on D13)"],
    wiring: [{ pin: "D13", to: "On-board LED L (through the board's buffer and resistor)" }],
    sketch: BLINK_INO,
    asm: BLINK_ASM,
    parts: [L13],
    expected: "D13 is high for 500 ms, then low for 500 ms: a 1 Hz square wave, 50 % duty.",
    explanation: [
      "Writing a 1 to a bit of PINB toggles the matching PORTB bit, so one instruction flips the LED.",
      "The delay is two nested loops whose cycle counts are known exactly: 8 000 004 cycles, plus 7 cycles of loop overhead, gives a half period of 8 000 011 cycles (500.0007 ms at 16 MHz).",
      "The CPU does nothing else while it waits. That is why real sketches move to timers and millis() once they do more than one thing.",
    ],
    status: "executable",
    verifiedBy: "D13 toggles every 8 000 011 cycles (±1 % allowed): measured over four edges in avr8js.",
  },
  {
    id: "uno-timer-blink",
    title: "Timer interrupt blink",
    board: "arduino-uno-r3",
    summary: "Timer1 in CTC mode interrupts every 500 ms; the interrupt routine toggles D13 while the CPU idles.",
    concepts: ["Timers", "CTC mode", "Interrupt vectors", "ISR"],
    components: ["Arduino Uno R3 (on-board LED L on D13)"],
    wiring: [{ pin: "D13", to: "On-board LED L" }],
    sketch: TIMER_INO,
    asm: TIMER_ASM,
    parts: [L13],
    expected: "The same 1 Hz blink, timed by hardware: exactly 8 000 000 cycles between toggles.",
    explanation: [
      "Timer1 counts clk/256 (62.5 kHz) and resets when it reaches OCR1A = 31 249, i.e. every 31 250 counts = 500 ms.",
      "Each match sets OCF1A; with OCIE1A and the global I flag set, the CPU jumps to the TIMER1_COMPA vector at word 0x16.",
      "The main loop is a single jump to itself; all timing comes from the timer, so it stays exact whatever the main loop does.",
    ],
    status: "executable",
    verifiedBy: "Toggle interval 8 000 000 cycles (±1 %): measured in avr8js.",
  },
  {
    id: "uno-button",
    title: "Button to LED",
    board: "arduino-uno-r3",
    summary: "A push button on D2 (with the internal pull-up) switches the LED on D13.",
    concepts: ["Digital input", "INPUT_PULLUP", "Active-low buttons"],
    components: ["Arduino Uno R3", "Push button (momentary, normally open)"],
    wiring: [
      { pin: "D2", to: "Push button, one side" },
      { pin: "GND", to: "Push button, other side" },
      { pin: "D13", to: "On-board LED L" },
    ],
    sketch: BUTTON_INO,
    asm: BUTTON_ASM,
    parts: [{ kind: "button", id: "btn", pin: "D2", label: "Button S1", pressed: false }, L13],
    expected: "LED off while the button is released (D2 reads HIGH through the pull-up); on while it is pressed (D2 pulled to GND).",
    explanation: [
      "With DDRD2 = 0 and PORTD2 = 1 the pin is an input with its internal pull-up, so an open button reads 1.",
      "Pressing the button connects D2 to GND and the pin reads 0: buttons wired this way are active low.",
      "Without the pull-up the open pin would float and read at random; the emulator flags that case in Diagnostics.",
    ],
    status: "executable",
    verifiedBy: "D2 reads 1 released / 0 pressed; D13 follows within a few cycles; pull-up state checked.",
  },
  {
    id: "uno-pwm",
    title: "Hardware PWM",
    board: "arduino-uno-r3",
    summary: "Timer0 fast PWM drives D6 at 25 % and D5 at 75 % duty, 976.56 Hz.",
    concepts: ["PWM", "Fast PWM mode", "Output compare", "Duty cycle"],
    components: ["Arduino Uno R3", "2 × LED", "2 × 220 Ω resistor"],
    wiring: [
      { pin: "D6", to: "220 Ω → LED1 anode; LED1 cathode → GND" },
      { pin: "D5", to: "220 Ω → LED2 anode; LED2 cathode → GND" },
    ],
    sketch: PWM_INO,
    asm: PWM_ASM,
    parts: [
      { kind: "led", id: "led1", pin: "D6", label: "LED1 (D6, 25 %)", colour: "#22d3ee" },
      { kind: "led", id: "led2", pin: "D5", label: "LED2 (D5, 75 %)", colour: "#6366f1" },
    ],
    expected: "On hardware D6 is high 25.39 % and D5 75.00 % of each 1.024 ms period. The emulator measures 25.00 % and 74.61 %: avr8js ends each pulse one timer count early (documented). LED2 looks about three times as bright.",
    explanation: [
      "In fast PWM the timer counts 0…255 and wraps. The output goes high at 0 and low after the count passes OCR0x, so it is high for OCR0x + 1 counts.",
      "clk/64 gives 250 kHz timer ticks, and 256 ticks per period gives 976.56 Hz: fast enough that the eye sees average brightness, not flicker.",
      "The CPU sits in an idle loop; the waveform comes entirely from the timer hardware.",
    ],
    status: "executable",
    verifiedBy: "Duty measured from pin edges within ±1 % of full scale of 65/256 (D6) and 192/256 (D5); frequency 976.56 Hz (±1 %).",
  },
  {
    id: "uno-dimmer",
    title: "Potentiometer dimmer (ADC → PWM)",
    board: "arduino-uno-r3",
    summary: "Reads a potentiometer on A0 with the 10-bit ADC and sets the PWM duty of the LED on D6.",
    concepts: ["ADC", "Voltage divider", "analogRead → analogWrite"],
    components: ["Arduino Uno R3", "10 kΩ potentiometer", "LED", "220 Ω resistor"],
    wiring: [
      { pin: "5V", to: "Potentiometer end 1" },
      { pin: "GND", to: "Potentiometer end 2" },
      { pin: "A0", to: "Potentiometer wiper" },
      { pin: "D6", to: "220 Ω → LED anode; cathode → GND" },
    ],
    sketch: ADC_INO,
    asm: ADC_ASM,
    parts: [
      { kind: "pot", id: "pot", pin: "A0", label: "Potentiometer R1", volts: 2.5 },
      { kind: "led", id: "led", pin: "D6", label: "LED (D6)", colour: "#d4a64a" },
    ],
    expected: "ADC = ⌊V × 1024 / 5⌋ (2.50 V → 512). D6 duty = (ADC/4 + 1) / 256 on hardware (2.50 V → 50.4 %); the emulator measures ADC/4 / 256 (50.0 %), one timer count lower. 0 V → off, 5 V → fully on.",
    explanation: [
      "The ADC compares the pin voltage with the 5 V AVcc reference and returns 0–1023. With ADLAR set, ADCH holds the top 8 bits, which is ADC / 4.",
      "Writing ADCH into OCR0A sets the PWM compare level, so the duty follows the knob.",
      "Each conversion takes 13 ADC clocks (25 for the first) at 125 kHz: about 104 µs.",
      "Readings of 0 and 255 switch the timer off the pin and drive it fully low or high, exactly as the Arduino core's analogWrite() does.",
    ],
    status: "executable",
    verifiedBy: "1.00 V → ADC 204, 2.50 V → ADC 512 (exact); duty within ±1 % of full scale of (OCR0A + 1)/256; 0 V → 0 %, 5 V → 100 %.",
  },
  {
    id: "uno-serial",
    title: "Serial hello and echo",
    board: "arduino-uno-r3",
    summary: "Prints “Hello, NEXUS” at 9600 baud, then echoes everything you send from the serial monitor.",
    concepts: ["USART", "Baud rate", "Polling flags", "Strings in flash"],
    components: ["Arduino Uno R3 (USB serial through the 16U2)"],
    wiring: [
      { pin: "D1 / TX", to: "USB-serial bridge RX (on the board)" },
      { pin: "D0 / RX", to: "USB-serial bridge TX (on the board)" },
    ],
    sketch: SERIAL_INO,
    asm: SERIAL_ASM,
    parts: [],
    expected: "The serial monitor shows “Hello, NEXUS” followed by a new line; anything you send comes back unchanged.",
    explanation: [
      "UBRR0 = 103 divides 16 MHz down to 9615 baud, 0.16 % from 9600: well inside the ±2 % a UART tolerates.",
      "The program waits for UDRE0 (transmit buffer empty) before writing each byte, so bytes leave exactly one character time (1.04 ms) apart.",
      "The string lives in flash and is read with LPM, the way PROGMEM / F() strings work in Arduino code.",
    ],
    status: "executable",
    verifiedBy: "Exact bytes “Hello, NEXUS\\r\\n”, 16 640 cycles apart (9615 baud); echo of received bytes.",
  },
  {
    id: "esp32-wifi-led",
    title: "Wi-Fi status LED",
    board: "esp32-devkitc-v4",
    summary: "Blinks GPIO2 while joining Wi-Fi and holds it on once connected.",
    concepts: ["Wi-Fi", "Strapping pins", "3.3 V GPIO"],
    components: ["ESP32-DevKitC V4", "LED", "330 Ω resistor"],
    wiring: [{ pin: "GPIO2", to: "330 Ω → LED anode; cathode → GND" }],
    sketch: ESP32_INO,
    parts: [],
    expected: "On hardware: fast blink while connecting, solid when connected. Not executable in NEXUS.",
    explanation: [
      "There is no practical in-browser ESP32 emulator (Xtensa LX6 core, Wi-Fi radio and ROM). NEXUS keeps the design and source; build and test on the board.",
      "GPIO2 is a strapping pin: an LED to GND with a resistor is fine, but don't pull it high at reset.",
    ],
    status: "source-only",
  },
  {
    id: "pico-blink",
    title: "Blink (Pico SDK)",
    board: "rpi-pico",
    summary: "Blinks the on-board LED on GP25 with the Pico C/C++ SDK.",
    concepts: ["Pico SDK", "GPIO", "UF2 flashing"],
    components: ["Raspberry Pi Pico (on-board LED on GP25)"],
    wiring: [{ pin: "GP25", to: "On-board LED (internal)" }],
    sketch: PICO_C,
    parts: [],
    expected: "On hardware: 1 Hz blink. Not executable in NEXUS.",
    explanation: [
      "rp2040js (MIT) can emulate the RP2040, but it needs a built UF2/ELF and NEXUS has no ARM toolchain in the browser; it is not integrated in this release.",
      "On the Pico W the LED is wired to the wireless chip instead, so this program does not light it there.",
    ],
    status: "source-only",
  },
];

export function getExample(id: string): EmbeddedExample | undefined {
  return EXAMPLES.find((e) => e.id === id);
}

// ---------- Firmware builds ----------

export type BuiltFirmware = { readonly bytes: Uint8Array; readonly hex: string; readonly sourceMap: ReadonlyArray<AsmLine> };

const built = new Map<string, BuiltFirmware>();

/** Assembles an Uno example's firmware (cached). Throws if the bundled source doesn't assemble (a test guards this). */
export function exampleFirmware(id: string): BuiltFirmware {
  const hit = built.get(id);
  if (hit) return hit;
  const ex = getExample(id);
  if (!ex?.asm) throw new Error(`Example "${id}" has no firmware (source only).`);
  const r = assemble(ex.asm);
  if (!r.ok) throw new Error(`Example "${id}" does not assemble: ${r.errors.map((e) => `line ${e.line}: ${e.message}`).join("; ")}`);
  const fw = { bytes: r.bytes, hex: toIntelHex(r.bytes), sourceMap: r.lines };
  built.set(id, fw);
  return fw;
}

/** File names used in the workspace for an example. */
export function exampleFileNames(ex: EmbeddedExample): { sketch: string; asm?: string } {
  const base = ex.id.replace(/^(uno|esp32|pico)-/, "");
  return { sketch: ex.board === "rpi-pico" ? "main.c" : "sketch.ino", asm: ex.asm ? `${base}.asm` : undefined };
}

/** The workspace files for an example: reference sketch, assembly (Uno), assembled firmware.hex (Uno) and notes. */
export function exampleBundle(id: string): FirmwareBundle {
  const ex = getExample(id);
  if (!ex) throw new Error(`Unknown example "${id}"`);
  const names = exampleFileNames(ex);
  const files: FirmwareFile[] = [{ path: names.sketch, content: ex.sketch, kind: "source" }];
  if (ex.asm && names.asm) {
    files.push({ path: names.asm, content: ex.asm, kind: "source" });
    files.push({ path: "firmware.hex", content: exampleFirmware(id).hex, kind: "hex" });
  }
  const notes = [
    `# ${ex.title}`,
    "",
    ex.summary,
    "",
    "## Expected behaviour",
    ex.expected,
    "",
    "## Wiring",
    ...ex.wiring.map((w) => `- ${w.pin} → ${w.to}`),
    "",
    "## How it works",
    ...ex.explanation.map((x) => `- ${x}`),
    "",
    "## About these files",
    ex.asm
      ? `${names.sketch} is reference source only: NEXUS cannot compile C++. firmware.hex is the bundled, hand-assembled equivalent built from ${names.asm} by NEXUS's AVR assembler, and is what the emulator runs.`
      : `${names.sketch} is source only: NEXUS has no emulator for this board. Build and flash it with the vendor toolchain.`,
  ].join("\n");
  files.push({ path: "notes.md", content: notes, kind: "note" });
  return { board: ex.board, files, activeFile: names.sketch };
}
