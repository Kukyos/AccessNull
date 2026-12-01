// The two-minute calibration: one person, alone. use = enrol | tune | test. Tests are never used to choose settings.
const line = (id, use, text, show) => ({ id, use, kind: 'line', text, show: show || text });
export const STEPS = [
  { id: 'room', kind: 'room', secs: 6, title: 'Stay quiet', show: 'Say nothing for 6 seconds. Leave the fan, the AC or whatever is normally on.' },
  line('e1', 'enrol', 'Nova, please open my email and read me the newest message from my family.'),
  line('e2', 'enrol', 'On Saturday I would like to order dinner and watch a film at home.'),
  line('e3', 'enrol', 'Scroll down a little, then tell me what the third result on this page says.'),
  line('e4', 'enrol', 'Find a good place to eat near the station and show me how to get there.'),
  line('t1', 'tune', 'Nova, order a masala dosa from Swiggy'), line('h1', 'test', 'Nova, search for headphones on Flipkart'),
  line('t2', 'tune', 'stop'), line('h2', 'test', 'go back'),
  line('t3', 'tune', 'Nova, find a recipe for lemon rice', 'Nova, find … a recipe … for lemon rice'), line('h3', 'test', 'Nova, read the first paragraph', 'Nova, read … the first … paragraph'),
  line('t4', 'tune', 'make the text bigger'), line('h4', 'test', 'open the second result'),
  { id: 'bg', kind: 'bg', secs: 20, title: 'Background voices', show: 'Play a video of someone talking on your PHONE, at normal volume, about a metre away. You stay quiet for 20 seconds.' },
  { ...line('n1', 'test', 'Nova, search for headphones on Flipkart'), like: 'h1', noisy: true }, { ...line('n2', 'test', 'open the second result'), like: 'h4', noisy: true },
];
