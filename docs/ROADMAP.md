# Roadmap

## Ideathon MVP (submitted 24 Nov 2026), done
- [x] Glass pill UI (no panel), agent loop in the service worker, voice from an offscreen document
- [x] Batch form `fill`, same-tab links, proven-done rule, echo guard, password handover
- [x] Any OpenAI-compatible provider; keys from a git-ignored file
- [x] Read aloud with follow-along highlight; numbers only on demand; reversible buttons never gated
- [x] Numbered marks, "click N"
- [x] Spoken confirmation gate + secret-field refusal (code-enforced)
- [x] Offline instant commands (synonyms, typo tolerance)
- [x] ElevenLabs narration with browser fallback
- [x] Vision fallback (`look`) on Groq Llama 4 Scout
- [x] 5 languages for listening and replies
- [x] React-safe typing, scroll-aware snapshot, compact prompt

## Browser milestone: background tasks (26 Nov 2026, branch `background-tasks`), done
- [x] Errands in hidden tabs while the user watches or listens; routing rules unit-tested
- [x] "switch to it" / "switch back" / "what are you doing"; pills open the errand's tab
- [x] Background questions take turns and name their task; the gate is unchanged
- [x] Ducking under Nova's voice; native notification when an errand finishes
- [x] Repeating checks ("every 15 minutes, …"), timers, reminders
- [x] Find on page by voice, reopen closed tab, private tabs, tab sound and mute, site notifications read out, history search, session restore, sleeping tabs
- [ ] Real Gmail/Outlook run in the signed-in profile (needs the user's login)

## Marketplace skills (2 Dec 2026, branch `skills`)
- [x] Marketplace shelves, spending on the tab strip, Novella demo, teacher, know yourself, connected apps (MCP), job ready, morning briefing
- [x] The user's own skills: taught by voice and read out before saving, or written, changed and deleted by hand; weekday and weekend automations
- [ ] Sign in to Notion, Todoist, Swiggy, Zomato; real statement and health files; spoken nudges; Fitbit and Samsung files

## Accounts in Novella (2 Dec 2026, branch `users`)
- [x] Sign in with the product site's account (email or Google), on `nova://account`, in the walkthrough, or by voice
- [x] Nova and look settings, bookmarks and the profile follow the account; optional accessibility needs pick defaults
- [x] Migration pushed to the hosted project
- [ ] Google redirect URL added in the dashboard; Google sign-in tried live; Windows and macOS

## Hack day (24 h)
1. **AWS backend**: API Gateway + Lambda proxy (keys off the client) → **Bedrock (Claude)** as planner and vision model. DynamoDB for user profile and macros. *(Best Use of AWS)*
2. **ElevenLabs Scribe** for speech-to-text (better on Indian accents and languages, no Google cloud), plus voice choice per user. *(Best Use of ElevenLabs)*
3. **Head pointer inside the extension**: port AccessPoint's MediaPipe forehead cursor + dwell/blink click into an offscreen document, so motor-impaired users can drive any site.
4. **Repair mode**: vision fills in missing aria-labels and alt text on the live page so the user's own screen reader works better too.
5. **Macros**: "do my usual" replays a recorded goal sequence (recharge, bill pay up to the confirmation gate).
6. **Simplify overlay**: big text, high contrast, decluttered reader view on demand.
7. iframes + shadow DOM in the snapshot.

## Later
- Single-switch scanning input
- On-device planner (Chrome built-in Gemini Nano) for offline, private use
- Caregiver mode: a family member gets a summary of what was done
