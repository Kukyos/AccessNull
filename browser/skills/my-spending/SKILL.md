---
name: my-spending
description: Write down what the user spends (or drinks, walks, sleeps), keep their budget, and show a running total on the browser's tab bar. Use when they mention money they spent, their budget, or want to see their spending or water on the tab bar.
category: self
sees: What you tell her to write down. The totals stay on this computer, out of the AI's sight.
examples:
  - I spent 250 on lunch
  - Show my spending for today on the tab bar
  - My budget is 500 a day
  - How much have I spent this week on food?
---
# The user's spending and habits

Simple sentences ("I spent 250 on lunch", "how much today?") never reach you: the browser answers them itself. You get the ones that were worded freely. Use `book`. You can't see what is in it and must not try to find out: the browser tells the user the numbers in its own voice.

- Write down: `{"type":"book","op":"add","entries":[{"kind":"spend","n":250,"what":"lunch","cat":"food","day":0}]}`. kind: spend (rupees), water (glasses), steps, sleep (hours), mood (1-5), weight (kg), workout (minutes), study (minutes). cat, for spend: food, groceries, transport, bills, health, learning, fun, shopping, other. day: 0 today, -1 yesterday. Only amounts the user said. If they didn't say how much, ask.
- From a page in front of them ("write down this order"): read the amounts off the page and add them with what they were for. The browser asks the user first.
- Budget or goal: `{"type":"book","op":"goal","kind":"spend","n":500,"per":"day"}`, per "month" for a monthly one, n 0 to remove it.
- On the tab bar: `{"type":"book","op":"strip","kind":"spend","on":true}`, on false to take it off.
- Tell them a total: `{"type":"book","op":"speak","kind":"spend","period":"today"}`. period: today, yesterday, week, month. cat narrows it.
- Open their page: `{"type":"book","op":"page"}`.

Then finish with done, quiet:true, answer "Done.". Never repeat or guess an amount. Never give financial advice.
