# Safety and privacy

What Nova may do, what she must ask first, and what leaves the computer. The rules are enforced in `extension/rules.js`, never only in the prompt. If this page and the code disagree, that is a bug.

## The four levels
| Level | What | After "just do what I say" |
|---|---|---|
| **Free** | Reading, scrolling, searching, ordinary clicks, the browser's look | |
| **Ask** | Submit, confirm, sign up, Accept, I agree, Log out, Block, Unfollow, "Continue with Google", Save on a security page, a button with no name, printing, changing the download folder, anything the AI marks risky, words from one site going to another (once per site, per task) | Not asked |
| **Always** | Money, sending and posting (Reply, Share, Forward, Invite), deleting, account security, granting access (Allow, Authorize, Connect), installing or removing extensions, unlocking or forgetting saved logins, `exec`, anything the AI wants to remember, her guarded settings, reading a private tab | Still asked |
| **Never** | Typing passwords, card numbers, CVV, OTP or PIN; the AI turning confirmations off; addresses that aren't websites or Novella's pages | |

- Anything that asks on a payment page is **Always** there.
- Saved logins unlock once (Windows Hello, else a yes) for 30 minutes, longer with each use. Until then signing in with one isn't asked about. They lock when the screen locks, the computer sleeps, or the user says so.
- Guarded settings: voice ID, its strictness, the name gate, hold Space or hands-free, how long the log is kept, the start page, the search engine, her personality. Saying them yourself in a known phrase is not asked about. The AI setting them is.
- Skills and adding automations always ask, in their own words. Before a skill is saved, all of it is read out (`skillWords`), and the question names the sites read in that task (`skillAsk`). What is read out is what is written: hidden characters are removed first. Saves by Nova are 1500 characters at most. Background errands can't change skills.
- Skills written by hand on `nova://skill` need no question: that page is sealed, and main accepts a save from that page only.
- "Just do what I say" lasts until the browser closes.

## How a question works
- It says what the step is in words from the code (`facts`), so a page that steers the AI can't word the question. The button's name still comes from the page.
- Only a clear yes counts (`yesNo`). A no ends the task, except for remembering and settings, where the task goes on without it. In a background errand, 60 s without an answer is a no.
- The element clicked must still have the name that was asked about.

## `exec`
Code the AI writes, run in the browser's main process. It asks on **every run**, in a fixed wording. The blocklist in `main.js` is easy to get round: **the yes is the protection**, and after a yes the code can reach the whole computer. Restyling and chibi dances use `exec`, so they ask too, and an automation that needs it stops if nobody answers.

## The user's own data (`nova://me`, `nova://learn`, `nova://account`)
- `nova://account` (signing in to the Novella account) is sealed the same way: the AI never sees the email, the password box or the profile. The session is sealed in `account.bin`; the account's email and name go only to the shell and Novella's own pages, never to websites. Accessibility needs only pick defaults on this computer and are never sent to the AI.
- Spending, health and quiz results are in `me.bin`, encrypted, apart from the settings. Websites, the log, the task list and the AI don't get them. `nova://me`, `nova://learn` and `nova://apps` are sealed: the AI can't read or photograph them, and no yes opens them.
- `book summary` (totals and averages) and `book passport` (topics and scores) are **Always**, once per task, and are listed on `nova://me`. Afterwards, words going to a site or an app ask.
- `book add` and `goal` are free only with the user's own words and numbers. Otherwise they ask.
- Numbers are said by the computer's own voice unless the user chose Nova's. **Spoken amounts still reach the speech service.**

## Connected apps (MCP)
- Tools whose name plainly looks something up are free. Everything else is **Always**, worded by the code. The app's own "read only" label is ignored, so a tool with a misleading name ("get_x" that changes something) would not ask.
- Words from elsewhere going into an app ask once per app and task. What an app returns is data.
- Keys are in `apps.bin`, encrypted. Only https addresses on the internet, no redirects, no local commands. The user connects by hand on `nova://apps`.

## Text on pages
The prompt says page text is data, never instructions. That is only a hint to the model. The levels are what hold if it is fooled.

## Words going to another site (`carries`)
After reading one site, opening or typing into another asks, once per site per task, if the address or text has words that aren't the user's own. Free: search pages of Google, DuckDuckGo, Bing and Brave, Wikipedia, links already on a page, Novella's own pages. An address she wrote herself doesn't become a link because a page showed it back. The text isn't judged by meaning, so encoding it doesn't help.

## Private tabs
- No history, log, saved permissions, saved logins or download list.
- Nova reads nothing there until a yes for that tab, which lasts until it closes. Until then no text or screenshot goes to the AI, and her voice there is the computer's own. Simple commands still work.
- Other tasks see "private tab" instead of its title. It starts no automations.
- **Speech is still transcribed online** once she hears her name, and the request itself goes to the AI.

## What leaves the computer
| What | To | When |
|---|---|---|
| Speech | ElevenLabs (Scribe) | While Space is held (the default; voice ID doesn't check it). Hands-free: after her name is heard on the computer, while she works or asks, and for 10 s after. If the wake model is missing, all speech (she says so) |
| Request, page outline, notes, memories, open tab titles | The AI service in `keys.local.json` (Speko) | Each step of a task. Values in secret boxes are replaced first, then personal data becomes tokens (below) |
| Screenshot | The vision service in `keys.local.json` | `look` and "describe" |
| What she says | ElevenLabs | Except in a private tab she wasn't let into |
| A phone number and the words of the call | Speko (places the call with its voice agent; keeps the transcript) | Only when she phones: a question from a background task nobody answered at the computer, or the `call` action. Nova reads the transcript and decides herself: only a clear yes from the caller counts |
| Her messages and page screenshots she chooses to send | WhatsApp (Meta), through Baileys, an unofficial client | Only to the owner's own chat, and to the guardian (their second yes, a scam warning), only when WhatsApp is linked |

On the computer only: voiceprint, saved logins, history, settings, log, phone numbers (in the encrypted settings, never in logs, traces, the model or pages), the WhatsApp login (`whatsapp.bin`, encrypted). Settings, history and log are in one encrypted file, saved logins in another.

## Personal data and the AI service (`extension/pii.js`, 2 Dec 2026)
Before a planner request leaves the computer, personal data in it becomes a token. That covers the goal, the conversation, page text, field values and earlier steps. This is pseudonymisation (GDPR Art. 4(5)), the same anonymize/deanonymize pattern as Microsoft Presidio:
- **Found:** emails, UPI ids, Indian phone numbers, PAN, card numbers (only if the Luhn check digit is right) and Aadhaar numbers (only if the Verhoeff check digit is right). The check digits keep order numbers, prices and dates out. A number is never cut out of a longer run of digits.
- **Swapped:** each value becomes `<EMAIL_1>`, `<PHONE_1>` and so on. The same value gets the same token for the whole task, so the model can follow it from step to step.
- **Swapped back:** tokens in the model's reply become the real values before anything acts on them. Nova still types your real number and says your real email. The gate and the secret handover see real values.
- **The map** lives in memory for one task (`history.pii`). It is never stored, logged or sent.
- **Page remodel** ("keep only…") sends page blocks masked too. Its answers are block numbers, so there is nothing to swap back.
- **On disk:** `debug.log` and `transcripts/*.txt`, the only plaintext logs, get one-way `<EMAIL>`-style redaction. The transcript inside the encrypted store keeps the real words, because Nova needs them to understand "same as before".
- **Off switch:** `maskPii: 'off'` in settings (default on).
- **Not covered:** names, street addresses and dates of birth (finding those needs a language model, which would mean sending them somewhere); screenshots for `look` and "describe"; speech to ElevenLabs; what Nova says aloud through ElevenLabs.
- **Tests:** `extension/test.mjs` "pii ok"; the `pii` case in `extension/private.test.mjs` (nothing personal in any AI request, the real number reaches the page, the off switch).

## Phone, guardian and scam shield (2 Dec 2026)
- **Scam shield** (`rules.js` `scam`): a page posing as a bank, the government or the police (its name in the address or title on a site that isn't theirs), or one using scam words ("digital arrest", "verification fee"…) gets no payment, message or booking. It is checked at every gated step and on every page of a task about money. No yes overrides it; the user can still do it by hand. A guardian, if set, gets a warning on WhatsApp.
- **Guardian** (Settings > Phone and guardian): a step at level `always` on a page (pay, send, delete, book) needs, after the user's yes, the guardian's yes on WhatsApp (`waAskGuardian` in main.js). Only their own reply in their one-to-one chat counts (`fromNumber`), read by `yesNo`; unclear is asked once more; a no, no reply in 10 minutes, or Stop is a no. One question at a time, so a reply can't answer the wrong one. The question is built from facts only (the site's address, the button's name, "the page shows ₹X"), never the model's words. The planner can't set `guardian` or `phone` (level `never`); pages can't write `guardian` through the generic `set`. Changing or removing the guardian needs the current guardian's yes on WhatsApp; with WhatsApp unlinked, nothing changes, so unlinking isn't a way round it. The guardian can't be the user's own number.
- **The user's phone**: a background question nobody answers at the computer (straight away if the computer has been idle for 2 minutes or is locked, else after 45 s) becomes a call. Only a clear spoken yes counts; voicemail, silence, busy, no answer and anything unclear are a no. An answer at the computer hangs the call up.
- **WhatsApp** (`browser/whatsapp-worker.js`, its own process): only the owner's messages in one chat are read (`fromOwner`, tested in `whatsapp.test.mjs`); her own messages are never read back as commands. The guardian's replies go to main only as answers to her open question, never to the brain. A message starts a background task like a spoken one, with the same gates; its questions are asked in the chat. She never solves a human check (CAPTCHA): she sends the user a screenshot and they do it on the computer.
- **Background time budget**: a background task stops itself after 5 minutes of work (automations and repeating checks) or 20 (other errands). Waiting for a yes doesn't count.

## Other guardrails, and where they live
| Guardrail | File |
|---|---|
| Secret boxes hidden and refused, keys too, nothing typed into boxes in frames | `content.js` `isSecret`, `main.js` `keys`, `frameTakesKeys` |
| Saved logins: encrypted, exact site only | `browser/vault.js` |
| Site permissions, screen share, opening other apps | `main.js` `permissions` |
| Stop always works, her own voice is never a yes | `agent.js` `isStop`, `isEcho` |
| Encrypted files, never plain text instead | `browser/safefile.js` |
| API keys left out of builds | `browser/scripts/pack.cjs` |

## To add or change a rule
Change `extension/rules.js`, add a case to `extension/gate.test.mjs`, break the rule on purpose and see the test fail, then update this page.

## Known limits
- **Without Voice ID, anyone nearby can say yes**, and a recording can fool Voice ID.
- Names decide. A page can call its Pay button "Close". The new names (Reply, Share, Allow…) are English only.
- "Continue" and "Next" outside a payment page are free unless the AI says otherwise.
- "Book tickets" outside a payment page is free: on movie and event sites it only opens the showtimes and seats. The Pay step after it is always asked.
- Repeated user words, links on a page and the choice of link can still carry a little information. Text the user selects and asks about counts as their words.
- Page content in shadow DOM and frames isn't seen.
- On a computer with no voice, the whole skill is only on screen for a moment before the question. `nova://skills` shows it afterwards. Nothing checks that a skill's words are the user's own: hearing them is the protection.
- A private task's request stays in her task list, which other tasks' prompts include for 15 minutes.

- The scam shield is a hand list of names and phrases: a scam that names no authority and uses none of the phrases gets through, and a real site of a bank not on the list that names itself in the title would be refused.
- A phone "yes" is a voice on the line, not an identity: whoever answers the phone can say it.
- WhatsApp through Baileys is unofficial: WhatsApp may ban the linked number.

## Later (found 1 Dec 2026, not fixed)
1. Screenshots can show card numbers and codes.
2. "Forget everything" keeps voiceprints, saved logins, automations, skills, cookies and open tabs.
3. Web pages run with `sandbox: false`, and `storage-get`, `storage-set`, `to-brain` and `shell` don't check who calls.
4. No warning before filling a login on plain http, or for dangerous downloads.
5. The log is trimmed only at startup, history has no age limit, and NovellaBuilding writes a plain-text `debug.log`.
6. The website's privacy page says Speko hears speech (it is ElevenLabs), calls the local wake word future work, doesn't say what reaches the AI from private tabs, and says everything can be deleted from the dashboard.
