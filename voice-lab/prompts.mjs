// What each speaker reads. Text is what is actually said, so it can be compared with what was heard.
export const VARIANTS = {
  nova: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  noagc: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
  nons: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
  raw: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
};
const p = (kind, id, text, more = {}) => ({ kind, id, lines: [{ role: 'user', text }], ...more });
const enrol = ['Nova, please open my email and read me the newest message from my family.', 'On Saturday I would like to order dinner and watch a film at home.', 'Scroll down a little, then tell me what the third result on this page says.'];
const commands = ['Nova, open YouTube', 'Nova, search for noise cancelling headphones on Flipkart', 'Nova, order a masala dosa from Swiggy', 'Nova, check my train ticket on IRCTC', 'Nova, scroll down', 'Nova, go back',
  'Nova, read this page aloud', 'Nova, open Zomato in a new tab', 'Nova, what is the weather in Bengaluru tomorrow', 'Nova, find the Wikipedia page for the Western Ghats', 'Nova, set a timer for fifteen minutes', 'Nova, show tickets on BookMyShow',
  'Nova, play the cricket match on Hotstar', 'Nova, pay my electricity bill with Paytm', 'Nova, close this tab', 'open the second result', 'add it to the cart', 'make the text bigger', 'search for running shoes under two thousand rupees',
  'remind me to call Armaan at six', 'click the blue button', 'what does this picture show', 'send a message to Praneet'];
const short = ['yes', 'no', 'stop', 'cancel', 'Nova', 'go back', 'continue'];
const slow = ['Nova, open ... YouTube', 'Nova, search for ... train tickets ... to Mysore', 'Nova, read ... the first ... paragraph', 'Nova, go back ... to the last page', 'Nova, add ... two of these ... to the cart',
  'Nova, find ... a recipe ... for lemon rice', 'scroll ... down', 'click ... the second ... link', 'make the text ... bigger', 'stop ... reading'];
const chat = ['Did you finish the assignment for tomorrow', 'I will meet you outside the canteen at five', 'Open the window please, it is too warm in here', 'She said the bus was late again this morning', 'Can you search for my charger in that bag', 'No, stop, that one is mine'];
export const PROMPTS = [
  ...enrol.map((t, i) => p('enrol', `enrol${i + 1}`, t)),
  ...commands.map((t, i) => p('command', `cmd${i + 1}`, t)),
  ...short.map((t, i) => p('short', `short${i + 1}`, t)),
  ...slow.map((t, i) => p('slow', `slow${i + 1}`, t.replace(/ \.\.\./g, ''), { show: t, acted: true })),
  ...['1 m', '3 m'].flatMap(d => chat.map((t, i) => p('bystander', `by${d[0]}-${i + 1}`, t, { distance: d, note: `Stand ${d} from the microphone and talk as you would to a friend.` }))),
  ...['fan or air conditioner', 'TV or a video, no people talking nearby', 'silence'].map((t, i) => ({ kind: 'room', id: `room${i + 1}`, lines: [], note: `Nobody speaks. 20 seconds of: ${t}.` })),
  ...[['user', 0, 'other', 0], ['other', 1, 'user', 1], ['user', 2, 'other', 2], ['other', 3, 'user', 3], ['user', 4, 'other', 4, 'user', 5], ['other', 5, 'user', 6, 'other', 0]].map((s, i) => ({
    kind: 'scene', id: `turns${i + 1}`, note: 'One after the other, with barely a gap.', lines: Array.from({ length: s.length / 2 }, (_, j) => ({ role: s[j * 2], text: s[j * 2] === 'user' ? commands[s[j * 2 + 1]] : chat[s[j * 2 + 1]] })) })),
  ...[0, 1, 2, 3].map(i => ({ kind: 'scene', id: `over${i + 1}`, note: 'Both talk at the same time. The other person is about 1 m away.', lines: [{ role: 'user', text: commands[i + 7] }, { role: 'other', text: chat[i] }] })),
  ...['noagc', 'nons', 'raw'].flatMap(v => [1, 2, 3, 7].map(i => p('mic', `${v}-cmd${i + 1}`, commands[i], { variant: v })).concat(['1 m', '3 m'].map(d => p('mic', `${v}-by${d[0]}`, chat[1], { variant: v, distance: d, note: `Stand ${d} from the microphone.` })))),
];
