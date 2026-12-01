# Armaan's todo (Round 2, 1 Dec 2026)

**Rule: only Armaan marks an item done.** Claude may write "ready for your check" next to an item, but never ticks a box. Armaan can add to, remove from or reword this list any time.

## The hard todo
- [ ] **1. A site and app design with its own style.** It should be recognisable the way Duolingo's green and its art style are. Decide together, from 3 directions Claude mocks up.
- [ ] **2. A working subscription flow.** Free → Pro → paid (test mode) → Pro features unlock → cancel → back to Free.
- [ ] **3. Every feature mapped correctly.** Each feature works by voice, by click and by keyboard, and does what its name says.
- [ ] **4. As compatible as Chrome.** Google sign-in, DRM video and music (Netflix, Spotify), PDFs, printing, extensions and site permissions.
- [ ] **5. As customisable as Opera GX.** Themes, accent colours, wallpapers, sounds, a sidebar, layout and shortcuts.
- [ ] **6. Everything customisable is reachable through Nova.** "Make the browser purple", "turn on the sidebar" and so on. *Ready for your check (1 Dec, branch `feature/voices`): every feature and how Nova reaches it is in `docs/team/NOVA_MAP.md`.*
- [ ] **7. A chibi Nova you can customise, visualised as the assistant.** She reacts to listening, thinking, speaking and asking, and the user picks her outfit, hair and colours. *Ready for your check (30 Nov): she has a full body, climbs up behind the tab strip, waves, lip-syncs and sleeps on the bar. Restart AccessNull to see it.*
- [ ] **8. With all of the above done: no bugs.** No edge case where it fails, nothing to complain about.

## Accounts and approvals that take days (start now)
These are the things that, like OAuth verification, sit on someone else's queue. All of them have a test mode or workaround, so none of them blocks the demo. Each line gives the workaround first, then what the real thing needs.

| # | What | Why we need it | Workaround for the hackathon | The real thing |
|---|---|---|---|---|
| 1 | **Razorpay account** | Subscription (item 2), Nova paying on checkouts | **Test mode works the moment you sign up**: test keys, test cards, test UPI | Going live needs KYC (PAN, bank account, GST optional) plus a website with Terms, Privacy, Refund and Contact pages. **Takes 2–7 days**; the website must be up first (see 3) |
| 2 | **Stripe** (international payments) | Pro for users outside India | Test mode is instant | Stripe India accounts are invite-only or restricted; live may never come. Razorpay alone is fine |
| 3 | **A domain + website** (e.g. accessnull.app) | Razorpay needs it, Google OAuth needs it, the privacy policy lives there, and it is item 1's landing site | Vercel's free `*.vercel.app` address works for test mode | Buying a domain takes minutes; DNS takes a few hours |
| 4 | **Google OAuth verification** (only if Nova uses Gmail through Google's API) | "Check my mail" without scraping the page | **Testing mode**: up to 100 named test users, no review | Sensitive scopes like Gmail need verification, plus a security assessment (CASA) for restricted scopes. **Weeks**, and a CASA assessment costs money. Workaround: Nova reads Gmail in the page, as she does now, with no API |
| 5 | **Google sign-in blocking embedded browsers** | Not an account: Google refuses "unsafe browsers", and Electron can look like one | No queue to wait on. Claude fixes this technically (spike). **Ready for your check (29 Nov):** sign in to Google inside AccessNull | Can't be applied for; if the spike fails, sign-in opens in the system browser and comes back |
| 6 | **castLabs EVS account** (Widevine DRM: Netflix, Spotify, Prime) | Item 4 | Free account; development signing works at once | Production VMP signing for streaming services needs a castLabs agreement. **Days to weeks**. Spotify often plays with development signing; Netflix usually doesn't |
| 7 | **Code-signing certificate** (Windows installer) | Without it, Windows SmartScreen says "unknown publisher" | Unsigned is fine for judges ("More info → Run anyway") | OV certificate: ₹15–30k, **3–10 days** of identity checks. Azure Trusted Signing is cheaper but has eligibility limits |
| 8 | **Chibi Nova artwork** | Item 7 | Claude can build a placeholder rig | If we want an artist (Live2D or a VRoid model), commissioning takes **days**. Decide in the design session |
| 9 | **Google Safe Browsing / Web Risk key** | Phishing and malware warnings (Chrome has them; item 4) | The free Safe Browsing API key, non-commercial | Commercial use needs Web Risk with billing turned on |
| 10 | **Speko and ElevenLabs credit** | Ears, brain and voice | You have both now | Top them up before 1 Dec; the demo dies if either runs dry |

**Your actions now (in this order):**
1. Sign up for Razorpay and get the **test** keys.
2. Make a Vercel project.
3. Make a castLabs EVS account.
4. Decide whether we need an artist for Nova.

Paste the keys into `extension/keys.local.json` yourself. Claude never sees or handles live keys.

## Decisions waiting on Armaan
- **Design session** (items 1, 5 and 7): Claude prepares 3 style directions as a page; we pick one together.
- **Should the public "AccessNull-core" repo be created now?** It's public, so it's your call.
