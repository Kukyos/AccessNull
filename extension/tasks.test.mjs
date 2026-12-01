// node tasks.test.mjs: tasks, queues, stop and timers, in the real brain with a stubbed browser and planner (no network, no keys)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
if (!process.argv[2]) {
  const want = {
    plain: ['plain queue: alpha working bravo queued', 'plain after alpha: alpha done bravo working', 'plain end: bravo done running false', 'plain stop: delta stopped running false', 'plain stop everything: gamma stopped background 0'],
    b8: ['8 setup: charlie queued', '8 alpha stopped | charlie working | planner asked about charlie 1'],
    b9: ['9 alpha stopped | bravo working | planner asked about bravo 1'],
    b10: ['10 listed after stop everything: scheduled', '10 "cancel the timer" says: Cancelled: Timer: 2 seconds.', '10 went off: false'],
    b11a: ['11 foreground tasks at once: 1 | alpha working | bravo working'],
    b11b: ['11 stop during start-up: planner asked 0 | alpha stopped'],
    private1: ['private describe: asks confirm | AI calls 0', 'private describe no: AI calls 0 | said Okay, I won\'t read this private tab.', 'private saved look on load: AI calls 0', 'private task: asks confirm | AI calls 0', 'private task no: AI calls 0', 'private tab opening a site: automations 0'],
    execbg: ['exec in an errand: asks confirm | ran 0', 'exec in an errand, no: ran 0'],
    execfg: ['exec with confirmations off: asks confirm | ran 0', 'exec with confirmations off, yes: ran 1'],
    skills: ['remember how to: to the planner', 'remember that: kept | Okay, I\'ll remember: i like tea.', 'forget the coffee skill: to the planner', 'forget this skill: to the planner', 'forget my driving skill: memory', 'forget that i have a cooking skill: memory', 'forget tea: memory', 'extension, remember how to: kept',
      'mon 10:00 weekdays 09:00 -> Tue 09:00', 'fri 10:00 weekdays 09:00 -> Mon 09:00', 'mon 08:00 weekdays 09:00 -> Mon 09:00', 'mon weekends -> Sat 09:00', 'sat 10:00 weekends -> Sun 09:00', 'sun 10:00 daily -> Mon 09:00', 'on the minute -> Tue 09:00', 'every weekday at 09:00 | every Saturday and Sunday at 10:00', 'tagged: coffee-run | gone: no tag'],
    b12: ['12 alpha working | bravo working | charlie working | background 2'],
    b13: ['13 alpha working | bravo working | background 1 | running true'],
    b14: ['14 alpha done | bravo working | background 1 | running false'],
    nokey: ["11 no key: alpha error | running false | said Add an AI API key in Nova's settings first.", '11 next task after no key: bravo done'],
  };
  let bad = 0;
  for (const [name, lines] of Object.entries(want)) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), name], { encoding: 'utf8', timeout: 30000 }), got = r.stdout.trim().split('\n');
    const ok = JSON.stringify(got) === JSON.stringify(lines); bad += !ok;
    console.log(`${name} ${ok ? 'ok' : 'FAIL\n' + got.join('\n') + r.stderr.slice(0, 400)}`);
  }
  process.exit(bad ? 1 : 0);
}
// the real background.js + agent.js, with a stubbed browser and planner. The planner answers only when released.
const base='.', only=process.argv[2]; const sleep=ms=>new Promise(r=>setTimeout(r,ms)); const L=[],M=[],said=[]; let store={}, keyed=only!=='nokey', last=[]; const calls=[]; let tid=1, slow=0;
globalThis.self=globalThis; const tabs=new Map([[1,{id:1,url:'https://a.test/',title:'a',active:true,status:'complete',windowId:1}]]);
const ar=o=>({get:async k=>{const d=structuredClone(o);return k==null||typeof k==='string'?d:d},set:async x=>{Object.assign(o,x)}});
globalThis.chrome={runtime:{getURL:p=>'ext:'+p,onMessage:{addListener:f=>L.push(f)},getPlatformInfo(){},openOptionsPage(){},sendMessage:async m=>{if(m.type==='tasks')last=m.tasks;if(m.type==='speak')said.push(m.text)}},
 storage:{local:ar(store),session:ar({}),onChanged:{addListener(){}}},offscreen:{hasDocument:async()=>true,createDocument:async()=>{}},action:{onClicked:{addListener(){}}},commands:{onCommand:{addListener(){}}},scripting:{executeScript:async()=>{}},
 tabs:{query:async q=>[...tabs.values()].filter(t=>!q?.active||t.active),get:async i=>tabs.get(i),create:async()=>{const t={id:++tid,url:'https://b.test/',title:'b',status:'complete'};tabs.set(tid,t);return t},update:async i=>tabs.get(i),remove:async()=>{},goBack(){},sendMessage:async(i,m)=>m.type==='snapshot'?{url:'https://a.test/',title:'t',scroll:{},text:'',elements:[]}:m.type==='act'?{ok:true,did:'x'}:null}};
globalThis.fetch=async(u,o)=>{ if(String(u).startsWith('ext:')){ if(slow)await sleep(slow); return {json:async()=>keyed?{apiKey:'k',apiBase:'http://s',wake:'off',narrate:'off'}:{wake:'off'}}; }
 const goal=JSON.parse(JSON.parse(o.body).messages[1].content).goal; let go; const p=new Promise(r=>go=r); calls.push({goal,go}); await p; return {ok:true,headers:{get:()=>null},json:async()=>({choices:[{message:{content:'{"action":{"type":"done","answer":"ok"}}'}}]})} };
const B=await import(base+'/background.js'); const A=self.__accessnull; const st=g=>last.find(t=>t.goal.includes(g))?.state||'(not listed)'; const asked=g=>calls.filter(c=>c.goal.includes(g)).length; const rel=g=>calls.filter(c=>c.goal.includes(g)).forEach(c=>c.go());
const H=(t,typed=true)=>A.heard(t,typed); const T={
 async b8(){ for(const g of ['find alpha in the background','find bravo in the background','find charlie in the background']){H(g);await sleep(400)} const a=last.find(t=>t.goal.includes('alpha')); 
  console.log('8 setup: charlie',st('charlie')); await CANCEL(a.id); await sleep(200); rel('alpha'); await sleep(900); console.log('8 alpha',st('alpha'),'| charlie',st('charlie'),'| planner asked about charlie',asked('charlie')); },
 async private1(){ Object.assign(tabs.get(1),{private:true}); let sent=0; const f=globalThis.fetch; globalThis.fetch=async(u,o)=>{ if(String(u).startsWith('ext:'))return f(u,o); sent++; return {ok:true,headers:{get:()=>null},json:async()=>({choices:[{message:{content:'{"action":{"type":"done","answer":"ok"}}'}}]})} };
  H('describe this page');await sleep(300); console.log('private describe: asks',A.state().pending,'| AI calls',sent); H('no');await sleep(1600); if(A.state().pending){H('no');await sleep(400)} console.log('private describe no: AI calls',sent,'| said',said.at(-1));
  for(const l of L)l({type:'reapplyView',keep:'the article'},{tab:tabs.get(1)},()=>{}); await sleep(200); console.log('private saved look on load: AI calls',sent);
  H('summarise what this says please');await sleep(500); console.log('private task: asks',A.state().pending,'| AI calls',sent); await sleep(1500); H('no');await sleep(600); console.log('private task no: AI calls',sent);
  const before=last.length; for(const l of L)l({type:'hello'},{tab:tabs.get(1)},()=>{}); await sleep(200); console.log('private tab opening a site: automations',last.length-before); },
 async execbg(){ let ran=0; chrome.nova={exec:async()=>(ran++,{ok:true,did:'ran'})}; const f=globalThis.fetch; globalThis.fetch=async(u,o)=>String(u).startsWith('ext:')?f(u,o):{ok:true,headers:{get:()=>null},json:async()=>({choices:[{message:{content:'{"action":{"type":"exec","code":"1"}}'}}]})};
  H('find alpha in the background'); for(let k=0;k<60&&!A.state().pending;k++)await sleep(100); console.log('exec in an errand: asks',A.state().pending,'| ran',ran); await sleep(1500); H('no');await sleep(800); console.log('exec in an errand, no: ran',ran); },
 async execfg(){ let ran=0,n=0; chrome.nova={exec:async()=>(ran++,{ok:true,did:'ran'})}; const f=globalThis.fetch; globalThis.fetch=async(u,o)=>String(u).startsWith('ext:')?f(u,o):{ok:true,headers:{get:()=>null},json:async()=>({choices:[{message:{content:n++?'{"action":{"type":"done","answer":"ok"}}':'{"action":{"type":"exec","code":"1"}}'}}]})};
  chrome.storage.session.get=async()=>({confirm:'off'}); H('find alpha on amazon'); for(let k=0;k<60&&!A.state().pending;k++)await sleep(100); console.log('exec with confirmations off: asks',A.state().pending,'| ran',ran); await sleep(1500); H('yes');await sleep(800); console.log('exec with confirmations off, yes: ran',ran); },
 async skills(){ const saves=[]; const pl=async t=>{ const n=calls.length,k=said.length; H(t); await sleep(500); const to=calls.length>n; if(to){ calls.slice(n).forEach(c=>c.go()); await sleep(700); } return [to?'to the planner':'',said.slice(k).join(' ')]; };
  chrome.nova={skills:{get:()=>null,list:()=>[],all:()=>[{name:'coffee-run',origin:'made'},{name:'teacher',origin:'built-in'}],using:t=>/coffee/.test(t.goal)?'coffee-run':null}};
  console.log('remember how to:',(await pl('remember how to do my morning news'))[0]); console.log('remember that: kept |',(await pl('remember that I like tea'))[1]);
  console.log('forget the coffee skill:',(await pl('forget the coffee skill'))[0]); console.log('forget this skill:',(await pl('forget this skill'))[0]);
  for(const t of ['forget my driving skill','forget that i have a cooking skill','forget tea']) console.log(t+':',(await pl(t))[0]||'memory');
  delete chrome.nova; console.log('extension, remember how to:',/remember/.test((await pl('remember how to do my news'))[1])?'kept':'lost');
  const at=(d,t)=>new Date(`2026-12-${String({mon:7,fri:11,sat:12,sun:13}[d]).padStart(2,'0')}T${t}`).getTime(), show=x=>new Date(x).toLocaleString('en-GB',{weekday:'short',hour:'2-digit',minute:'2-digit'}).replace(',','').replace(' at','');
  for(const [d,t,k,l] of [['mon','10:00','weekdays','mon 10:00 weekdays 09:00'],['fri','10:00','weekdays','fri 10:00 weekdays 09:00'],['mon','08:00','weekdays','mon 08:00 weekdays 09:00'],['mon','10:00','weekends','mon weekends'],['sat','10:00','weekends','sat 10:00 weekends'],['sun','10:00','daily','sun 10:00 daily'],['mon','09:00','weekdays','on the minute']]) console.log(`${l} -> ${show(B.nextAt(k,'09:00',at(d,t)))}`);
  console.log([B.whenText('weekdays 09:00'),B.whenText('weekends 10:00')].join(' | '));
  chrome.nova={skills:{using:t=>/coffee/.test(t.goal)?'coffee-run':null,all:()=>[],list:()=>[],get:()=>null}}; const add=async goal=>{ let n=0; const f=globalThis.fetch; globalThis.fetch=async(u,o)=>String(u).startsWith('ext:')?f(u,o):{ok:true,headers:{get:()=>null},json:async()=>({choices:[{message:{content:JSON.stringify({action:n++?{type:'done',answer:'ok'}:{type:'trigger',op:'add',when:'weekdays 09:00',goal}})}}]})}; H('please set that up'); for(let k=0;k<40&&!A.state().pending;k++)await sleep(50); await sleep(1500); H('yes'); await sleep(900); globalThis.fetch=f; return (store.triggers||[]).at(-1); };
  console.log('tagged:',(await add('Use your coffee-run skill')).skill,'| gone:',(await add('read the news')).skill||'no tag'); },
 async b9(){ H('find alpha on amazon');await sleep(500); H('stop');await sleep(100); H('summarise this page with bravo please');await sleep(300); rel('alpha');await sleep(1200); console.log('9 alpha',st('alpha'),'| bravo',st('bravo'),'| planner asked about bravo',asked('bravo')); },
 async b10(){ H('set a timer for 2 seconds');await sleep(300); H('stop everything');await sleep(300); const n=said.length; console.log('10 listed after stop everything:',st('Timer')); H('cancel the timer');await sleep(300); console.log('10 "cancel the timer" says:',said.slice(n).join(' / ')); await sleep(2500); console.log('10 went off:',said.some(x=>/timer is done/i.test(x))); },
 async b11a(){ slow=60; H('find alpha on amazon'); H('find bravo on flipkart'); await sleep(2500); console.log('11 foreground tasks at once:',last.filter(t=>t.state==='working'&&!t.bg).length,'| alpha',st('alpha'),'| bravo',st('bravo')); },
 async b11b(){ slow=80; const p=H('find alpha on amazon'); for(let i=0;i<200&&!last.some(t=>t.goal.includes('alpha'));i++)await sleep(1); A.stopAll(''); await p; await sleep(800); console.log('11 stop during start-up: planner asked',asked('alpha'),'| alpha',st('alpha')); },
 async b12(){ H('Nova, find alpha on amazon');await sleep(500); H('Also Nova, find bravo in the background');await sleep(500); H('Nova, also find charlie in the background');await sleep(500); console.log('12 alpha',st('alpha'),'| bravo',st('bravo'),'| charlie',st('charlie'),'| background',A.state().background); },
 async b13(){ H('Nova, find alpha on youtube in a tab, while finding bravo on wikipedia in this tab');await sleep(800); console.log('13 alpha',st('alpha'),'| bravo',st('bravo'),'| background',A.state().background,'| running',A.state().running); },
 async b14(){ H('find alpha on amazon');await sleep(400);rel('alpha');await sleep(800); H('Nova, in the background can you find bravo on wikipedia');await sleep(600); console.log('14 alpha',st('alpha'),'| bravo',st('bravo'),'| background',A.state().background,'| running',A.state().running); },
 async nokey(){ H('find alpha on amazon');await sleep(600); console.log('11 no key: alpha',st('alpha'),'| running',A.state().running,'| said',said.at(-1)); keyed=true; H('find bravo on flipkart');await sleep(800);rel('bravo');await sleep(800);console.log('11 next task after no key: bravo',st('bravo')); },
 async plain(){ H('find alpha on amazon');await sleep(500);H('summarise this page with bravo please');await sleep(300);console.log('plain queue: alpha',st('alpha'),'bravo',st('bravo'));rel('alpha');await sleep(1200);console.log('plain after alpha: alpha',st('alpha'),'bravo',st('bravo'));rel('bravo');await sleep(900);console.log('plain end: bravo',st('bravo'),'running',A.state().running);
  H('find delta on amazon');await sleep(500);H('stop');await sleep(100);rel('delta');await sleep(900);console.log('plain stop: delta',st('delta'),'running',A.state().running); H('find gamma in the background');await sleep(500);H('stop everything');await sleep(200);rel('gamma');await sleep(900);console.log('plain stop everything: gamma',st('gamma'),'background',A.state().background); } };
async function CANCEL(id){ const n=calls.length; const f=globalThis.fetch; let used=false; globalThis.fetch=async(u,o)=>{ if(String(u).startsWith('ext:')||used)return f(u,o); used=true; return {ok:true,headers:{get:()=>null},json:async()=>({choices:[{message:{content:JSON.stringify({action:{type:'tasks',op:'cancel',id}})}}]})} }; H('summarise this page quickly yankee');await sleep(700); globalThis.fetch=f; rel('yankee'); await sleep(300); }
await T[only](); process.exit(0);
