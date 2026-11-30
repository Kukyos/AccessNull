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
 async b9(){ H('find alpha on amazon');await sleep(500); H('stop');await sleep(100); H('summarise this page with bravo please');await sleep(300); rel('alpha');await sleep(1200); console.log('9 alpha',st('alpha'),'| bravo',st('bravo'),'| planner asked about bravo',asked('bravo')); },
 async b10(){ H('set a timer for 2 seconds');await sleep(300); H('stop everything');await sleep(300); const n=said.length; console.log('10 listed after stop everything:',st('Timer')); H('cancel the timer');await sleep(300); console.log('10 "cancel the timer" says:',said.slice(n).join(' / ')); await sleep(2500); console.log('10 went off:',said.some(x=>/timer is done/i.test(x))); },
 async b11a(){ slow=60; H('find alpha on amazon'); H('find bravo on flipkart'); await sleep(2500); console.log('11 foreground tasks at once:',last.filter(t=>t.state==='working'&&!t.bg).length,'| alpha',st('alpha'),'| bravo',st('bravo')); },
 async b11b(){ slow=80; const p=H('find alpha on amazon'); for(let i=0;i<200&&!last.some(t=>t.goal.includes('alpha'));i++)await sleep(1); A.stopAll(''); await p; await sleep(800); console.log('11 stop during start-up: planner asked',asked('alpha'),'| alpha',st('alpha')); },
 async nokey(){ H('find alpha on amazon');await sleep(600); console.log('11 no key: alpha',st('alpha'),'| running',A.state().running,'| said',said.at(-1)); keyed=true; H('find bravo on flipkart');await sleep(800);rel('bravo');await sleep(800);console.log('11 next task after no key: bravo',st('bravo')); },
 async plain(){ H('find alpha on amazon');await sleep(500);H('summarise this page with bravo please');await sleep(300);console.log('plain queue: alpha',st('alpha'),'bravo',st('bravo'));rel('alpha');await sleep(1200);console.log('plain after alpha: alpha',st('alpha'),'bravo',st('bravo'));rel('bravo');await sleep(900);console.log('plain end: bravo',st('bravo'),'running',A.state().running);
  H('find delta on amazon');await sleep(500);H('stop');await sleep(100);rel('delta');await sleep(900);console.log('plain stop: delta',st('delta'),'running',A.state().running); H('find gamma in the background');await sleep(500);H('stop everything');await sleep(200);rel('gamma');await sleep(900);console.log('plain stop everything: gamma',st('gamma'),'background',A.state().background); } };
async function CANCEL(id){ const n=calls.length; const f=globalThis.fetch; let used=false; globalThis.fetch=async(u,o)=>{ if(String(u).startsWith('ext:')||used)return f(u,o); used=true; return {ok:true,headers:{get:()=>null},json:async()=>({choices:[{message:{content:JSON.stringify({action:{type:'tasks',op:'cancel',id}})}}]})} }; H('summarise this page quickly yankee');await sleep(700); globalThis.fetch=f; rel('yankee'); await sleep(300); }
await T[only](); process.exit(0);
