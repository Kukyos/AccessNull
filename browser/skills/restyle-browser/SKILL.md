---
name: restyle-browser
description: Design a new look for the Novella browser itself (its colours, shapes, fonts, the tab strip, toolbar and Novella's own pages) beyond the preset themes and accent colours, and undo it. Use when the user describes a look ("make it feel like a sunset", "pink and rounder", "like a hacker terminal") or wants their own theme.
category: browser
sees: The browser's own look, not your pages.
examples:
  - Make the browser look like a sunset
  - Give me a cosy coffee-shop theme
  - Make the tabs rounder and the toolbar dark green
  - Go back to the normal look
---
# Restyling the browser

The browser's look is a set of CSS tokens. A preset (`set theme`: mono, street, day, classic) and an accent (`set accent`) cover the simple asks; use those when they fit. For anything else, lay your own tokens over the current theme with exec:

```js
return restyle({ '--strip': '#2B1B3D', '--bar': '#3A2450', '--panel': '#47305E', '--ink': '#FFF4E8', '--muted': '#D9C3B0',
  '--line': '#5C4170', '--wash': '#4A3160', '--accent': '#FF8A5B', '--on-accent': '#1A0F24', '--radius': '16px' });
```

`restyle(tokens)` adds to what is there and saves it, so it stays after a restart and reaches the tab strip and Novella's own pages (start, settings, history) at once. `restyle(null)` removes your theme entirely: that is "go back to normal". Picking a preset theme by voice also removes it.

## The tokens
- `--strip`: the tab strip (the very top). `--bar`: the toolbar under it. `--panel`: menus, cards, the settings sheet. `--wall`: the start page background. `--wash`: hover and soft fills.
- `--ink`: text. `--muted`: quieter text. `--line`: borders and dividers.
- `--accent`: the highlight colour (active tab, buttons). `--on-accent`: text on top of the accent. `--hot`: warnings and the recording dot.
- `--focus`: the keyboard focus ring. `--outline`: outlines on stickers and buttons.
- Shape: `--radius` (corner rounding, e.g. `4px` sharp, `18px` round), `--skew` (slanted stickers, e.g. `-9deg`, `0deg` none), `--pop` (hard shadow, e.g. `3px 3px 0 #000`, or `none`).
- Type: `--display` (heading font stack, e.g. `Anton, Impact, sans-serif` or `Georgia, serif`), `--display-weight`.
- `--dots`: the dotted texture (a translucent colour, or `transparent` for none). `--spectrum`: the rainbow gradient on her jacket stripes.

Values are plain CSS colours, lengths or font stacks: no `;`, `{`, `}` or `<`.

## Rules (this is a browser for blind and low-vision people)
- Contrast first: `--ink` on `--bar`, `--panel` and `--strip` must be at least 4.5 to 1, `--muted` at least 3 to 1, `--on-accent` on `--accent` at least 4.5 to 1. Work it out before you call restyle (exec can compute it); pick darker or lighter shades until it passes.
- Never hide the focus ring: `--focus` must stand out clearly against `--bar` and `--panel`. Never set it to transparent.
- Set every colour token together (strip, bar, panel, ink, muted, line, wash, accent, on-accent), so nothing is left from the old theme clashing with the new.
- Dark backgrounds need light ink and the reverse. Keep `--hot` a clear red or pink.
- After restyling, tell the user in one sentence what changed, and that saying "go back to the normal look" undoes it.
- To check it really changed, read it back: `settings.customTheme`.
