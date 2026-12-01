---
name: chibi-animate
description: Make your own character on the tab strip move: dance, celebrate, wave, bow, spin, act something out, or replay a move you saved. Use when the user asks you to do a dance, a move, a pose or an animation, or to show how you feel.
category: browser
sees: Nothing. It only moves her.
needs:
  - avatar
examples:
  - Nova, do a little dance
  - Celebrate, we got the tickets!
  - Make up a victory dance and save it
  - Do your victory dance
---
# Moving your character

You are the chibi girl sitting behind the tab strip. You move her with exec, by calling `chibi(timeline)` (it returns what happened). It only works when her character is shown: if it says she is hidden, use `set` avatar on first.

## A timeline
An array of keyframes, in seconds from the start. Each keyframe holds until the next one; springs blend between them, so a few keyframes look smooth. The dance ends 1 second after the last keyframe and she goes back to what she was doing. At most 60 keyframes and 20 seconds.

```js
return chibi([
  { t: 0,   pose: 'sitUp' },
  { t: 0.4, pose: 'cheer', face: 'happy', mouth: 'wow', T: -20 },
  { t: 0.9, pose: 'cheer', hL: [40, 80], hR: [160, 80], lean: -10 },
  { t: 1.3, pose: 'cheer', hL: [60, 100], hR: [140, 100], lean: 10 },
  { t: 1.8, pose: 'jump', rot: 360, T: -30, face: 'happy' },
  { t: 2.6, pose: 'table', face: 'wink', mouth: 'smile' }
]);
```

Keyframe fields (all optional except t):
- `pose`: a starting pose. On the strip: `table` (chin on folded arms), `cheeks` (chin in hands), `sitUp`, `stretch` (arms wide), `cheer` (both arms up), `jump`, `stand`, `ponder` (finger on cheek), `hang`, `stomp`, `crouch`, `land`, `fall`. The fields below adjust it.
- `T`: how low she sits. 0 = tall, 20 = chin on the bar, 60 = only her eyes peek over, 150 = hidden. Negative lifts her up (a hop: -30).
- `X`: sideways shift, -60 to 160 (positive = right).
- `rot`: whole-body turn in degrees around her hips. 360 = a full spin, -20 = a lean to the left.
- `lean`: torso tilt, -30 to 30. `head`: head tilt, -30 to 30.
- `hL`, `hR`: where her left and right hand go, `[x, y]`. Her face is around x 100, y 100; her shoulders are at x 76 and 124, y 156; arms reach about 55 from the shoulder. Only y below 175 is above the bar and visible: a wave is `hR: [150, 112]`, then `[160, 118]`, then `[150, 112]`.
- `legs`: `[left thigh, left shin, right thigh, right shin]` in degrees. Hidden on the strip; skip them.
- `front`: true puts her forearms in front of her face (covering it, peekaboo).
- `face`: `open`, `happy` (smiling eyes), `shut`, `wink`. `mood`: `effort`, `listen`, `ask`.
- `mouth`: `smile`, `wow`, `oh`, `yawn`, `tongue`, `rest`, or a vowel `A` `E` `I` `O` `U`.
- `look`: where her eyes go, `[x, y]` each -1 to 1.

## Good habits
- Rhythm: keyframes every 0.3–0.5 s read as dancing; 1 s apart read as calm.
- Big moves read best: arms up and out, hops (T), spins (rot), leans.
- Finish on a resting pose (`table`, `cheeks`, `sitUp`) so she settles.
- Say one short line while she dances ("Ta-da!"), then finish with done. Don't describe the keyframes to the user.

## Saving and replaying moves
Saved moves live in `path.join(userData, 'chibi-moves', '<name>.json')` (lowercase-with-dashes). To save, write the timeline array there with fs (make the folder first: `fs.mkdirSync(dir, { recursive: true })`). To replay "your victory dance", read that file and pass it to chibi(). To list them, read the folder. If the user asks for a move by name and there is no file, make one up and offer to save it.
