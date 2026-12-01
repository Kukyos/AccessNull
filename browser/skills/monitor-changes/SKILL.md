---
name: monitor-changes
description: Watch a web page and act the moment something changes (tickets opening, a price dropping, a result posted). Use for "watch", "monitor", "keep checking", "tell me when", "book it the moment it opens".
category: browser
sees: The one page you ask her to watch, once every 30 minutes.
examples:
  - Tell me the moment Avengers Doomsday tickets open at PVR Phoenix Marketcity for the 18th
  - Watch this page and tell me when the price drops below ₹40,000
  - Keep checking the results page and message me when my result is up
---
# Watching a page (a monitor)

A monitor is a check that runs by itself on a schedule, like a cron job: it opens one page, looks for one thing, and stays quiet until that thing happens. You set it up now, with the user; later runs happen without them.

## Setting one up (now, with the user)
1. **What to watch and what counts as "changed".** Make it exact and checkable on the page, e.g. "the Avengers: Doomsday page shows a Book tickets button, and PVR Phoenix Marketcity Whitefield has a show on 18 Dec". "Coming soon", "Releasing on…" or "Mark interested" is not changed. Ask one question if the user didn't say the date, place or limit.
2. **What to do when it changes.** Just tell them (WhatsApp, a call), or go further (hold seats and send the payment QR). Ask if it's not clear. You never pay: the user pays.
3. **Find the page now, by clicking through** from the site's home page or its search. Never make up an address. Note the exact address you ended on: later runs open that address directly, once.
4. **Look now.** If it has already changed, say so and do the action straight away instead of setting up a monitor.
5. **Save a skill for this watch** (`skill` op "save"), named `watch-<short-name>`, with: the exact address, the exact changed condition, what to do when it changes (step by step), and these rules for every run:
   - Open the address once. One page load, a little scrolling and reading; no refresh loops and no other addresses on that site.
   - Not changed: answer only "nothing new".
   - The site says you are blocked, or asks you to prove you're human: don't retry. If WhatsApp is linked, send the user a screenshot (`whatsapp` with screenshot true) saying which site needs them, then answer "nothing new". You never solve a human check yourself; the user does it on the computer.
   - Changed: do the action, then remove this automation (`trigger` op "remove" with its id from your_triggers), so it never runs again.
6. **Add the automation** (`trigger` op "add", `when` "every 30m", goal "Use your watch-<short-name> skill"). Every 30 minutes is the default: never more often than every 15 minutes, since sites block browsers that hit them too often. The user confirms it.
7. Tell the user: what you're watching, how often, what you'll do, and that Novella stays in the tray while a monitor runs (closing the window keeps it going; the computer must stay on and awake).

## When it changes and the user wants it booked or bought
- Go as far as the payment page: pick what they asked for (date, place, show, seats, quantity). Anything that holds, books or pays asks first, as always: they may get the question as a phone call, so make it say what, where, when and how much.
- On the payment page choose UPI and the QR code option if there is one. Send the page to the user on WhatsApp with screenshot true, saying what it's for, the amount, and how long the site holds it ("Pay within 15 minutes, or reply 'another' for a new QR").
- Then `call` the user: "Look at your WhatsApp: I've sent you the QR to pay. Do it within 15 minutes, or ask me for another in the same chat."
- If they reply "another" on WhatsApp: open the site's payment page again (from its booking summary), choose the UPI QR again and send the new screenshot.
- If there's no QR option, send the screenshot anyway and tell them to finish on the computer.

## Running it
- Each run has a time budget (5 minutes). Be quick: open, read, decide.
- A run that finds nothing says only "nothing new": nobody hears anything.
