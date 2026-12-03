export const steps = [
  { n: "01", title: "Describe the symptom", body: "Tell it what you see, in your own words." },
  { n: "02", title: "Take a reading", body: "It asks for one measurement before guessing." },
  { n: "03", title: "Fix it, and know why", body: "The answer comes with the reason behind it." },
];

export type Message = { step: number; from: "you" | "ai"; text: string; code?: string };

export const transcript: Message[] = [
  { step: 0, from: "you", text: "My LED won't light on pin 13." },
  {
    step: 1,
    from: "ai",
    text: "Measure the voltage between pin 13 and GND while the sketch runs. What do you read?",
  },
  { step: 2, from: "you", text: "0.0 V, even when it should be HIGH." },
  {
    step: 2,
    from: "ai",
    text: "Then pin 13 isn't driving. Add the line below to setup(). Without it the pin stays an input, so it is high-impedance and no current reaches the LED.",
    code: "pinMode(13, OUTPUT);",
  },
];
