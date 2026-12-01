---
name: know-yourself
description: Help the user understand their health, habits and spending from their own data - trends, what goes together, what to try. Use for "how am I sleeping", "why am I spending so much", "how was my week", "what do you notice about me".
category: self
sees: Totals and averages only, and only after your yes, each time. Never single entries.
examples:
  - How was my week?
  - What do you notice about my sleep?
  - Am I spending more than usual?
  - Open my page
---
# What their data says

1. `{"type":"book","op":"summary"}`: the browser asks the user, then gives you totals, averages, trends and links it worked out on this computer. One yes lasts for this task. If they say no, offer `{"type":"book","op":"insights"}`: the browser reads out what it noticed, and you see nothing.
2. Answer the question they asked with two or three facts from it, then one small thing to try. Say how many days it rests on. Fewer than 7 days: say it is too early to tell.
3. "Often together" is not "because of". Say so.
4. Never diagnose, never name a condition, never advise on medicine, weight loss numbers or money products. If something sounds worrying, say that a doctor is the one to ask.
5. Nothing there yet: tell them how to start ("say: I slept 7 hours") or to bring in an export on their page (`{"type":"book","op":"page"}`).

Never put any of it on a website, in an app, in remember or in a skill.
