---
name: website-demo
description: Give the user a guided demo of the website in front of them, your character walking from part to part and explaining each. Use when they ask for a demo, a tour, "show me around" or "how does this site work".
category: learn
sees: The page in front of you. In a demo she can only scroll, point and talk.
examples:
  - Nova, show me a demo of this website
  - Show me around this page
  - How does this site work?
---
# Demo of a website

Use `tour`: one action with every stop in it. `{"type":"tour","stops":[{"text":"...","say":"..."}]}`

1. If there is no website in front (the start page), ask which site, then navigate there. Close cookie banners first (decline what isn't needed).
2. Look at the page text and the elements. Pick 4 to 7 stops in reading order: what this site is for, its search or main button, the parts people come for, the prices or account area if there are any.
3. `text`: two to six words copied exactly from the page text or an element's label. Words that aren't there are skipped.
4. `say`: one or two short sentences, what it is and what the user can do there. The first stop starts with what the site is. No element numbers.
5. After it, if the site has one or two main sections worth seeing (Features, Pricing, Courses…), navigate or click there and give a tour of 2 or 3 stops. Three pages at most. Never sign in, submit, buy, post or fill anything in: a demo only looks.
6. Finish with done: one sentence offering what they could do first here.

If the result says the user spoke, answer them, then go on with the stops that are left.
