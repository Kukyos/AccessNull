# Problems noted (come back to these)

Raised 29 Nov 2026 about the transcript ticker drawer. Armaan heard them and parked them; none block the layout work.

| # | Problem | Why it matters | Fix to try |
|---|---|---|---|
| 1 | Scrolling text is hard to read | Low-vision and dyslexic readers lose moving words. WCAG 2.2.2 requires that motion lasting over 5 s can be paused. | Scroll at her speaking speed, using ElevenLabs word timestamps, so text never runs ahead of the voice. Freeze when a sentence ends, pause on hover, and wrap instead of scrolling when Windows "reduce motion" is on. |
| 2 | You and Nova are told apart by colour only | Colour-blind users can't separate the speakers (WCAG 1.4.1). Armaan chose colour-only for the combined transcript. | Keep colour as the main cue, and add a quiet second cue: a thin divider glyph or a weight change at each switch of speaker. Pick colours that differ in lightness, not just hue. |
| 3 | Condensed display fonts are hard to read | The users are low-vision. | Atkinson Hyperlegible bold for the words; the condensed font only for labels. |
| 4 | A drawer that pushes the page down shifts it | Layout shift means misclicks, especially for motor-impaired users. | The drawer slides over the top of the page instead of resizing it. |
| 5 | A question can scroll away | "Pay ₹640?" must not move or disappear. | When she asks, the ticker freezes and the question shows with Yes/No until answered. |
| 6 | When the drawer hides, there's no mic indicator | Privacy: the user must always know the mic is on. | An always-visible mic or listening chip in the toolbar. |
| 7 | Screen readers and the moving text | Reading every frame would be noise. | The ticker is `aria-hidden`; the finished sentence goes to the live region once, as now. |
| 8 | Blinking task pills | Blinking above 3 flashes a second risks seizures (WCAG 2.3.1), and constant blinking distracts. | A slow pulse (about 1 per second) at low contrast; still under reduce motion; never fast. |

Also parked:
- The chibi is hidden by default until the Rive art exists (`da19d81`).
- The dashboard, tasks pane and start page don't follow the themes yet.
