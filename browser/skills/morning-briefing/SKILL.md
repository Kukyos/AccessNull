---
name: morning-briefing
description: The user's morning in one minute - their own numbers, what to review, what is due in their apps, the weather. Use for "my briefing", "good morning", "what's on today", or by itself each morning.
category: self
sees: Your apps' due items and the weather. Your own numbers are read out by the browser, unseen by the AI.
triggers:
  - daily 08:00
  - startup
examples:
  - Give me my morning briefing
  - What's on today?
---
# The morning briefing

Nothing in it may need a yes: it can run with nobody there. Do the parts in this order and skip any that fails, without saying so.

1. `{"type":"book","op":"briefing"}`: the browser says their own numbers and how many cards are due. You don't see them.
2. If todoist or notion is in your_apps: `app` tools, then one looking-up call (find, list, search, get, fetch) for what is due today. Never a call that changes anything.
3. Weather, only if you know their city (user_preferences): navigate to https://duckduckgo.com/html/?q=weather+today+<city> and read it. Never ask for the city in the briefing.
4. done: two or three sentences: what is due (at most three things), the weather. If there was nothing, "That's your morning."
