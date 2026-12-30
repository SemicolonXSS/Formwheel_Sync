// Runs the real SYNC V2 inline module with an isolated in-memory Firebase + DOM harness.
// node --experimental-vm-modules --test tests/group-native.test.cjs
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test'),{webcrypto}=require('node:crypto'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../privacy-v2.html'),'utf8');
const js=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const PAGE='https://semicolonxss.github.io/Formwheel_Sync/privacy-v2.html';
function mockDb(){
 const data={},listeners=new Set(),reads=[],writes=[];
 const clone=v=>v===undefined?null:structuredClone(v);
 const snap=v=>({exists:()=>v!=null,val:()=>clone(v)});
 function get(path){if(path==='.info/serverTimeOffset')return 0;let cur=data;for(const k of path.split('/').filter(Boolean)){cur=cur?.[k]}return clone(cur)}
 function put(path,value){const keys=path.split('/').filter(Boolean),end=keys.pop();let cur=data;for(const k of keys)cur=cur[k]??={};if(value===null)delete cur[end];else cur[end]=clone(value)}
 function emit(path){for(const l of listeners){if(path===l.path||path.startsWith(l.path+'/')||l.path.startsWith(path+'/'))queueMicrotask(()=>{if(listeners.has(l))l.cb(snap(get(l.path)))})}}
 const sdk={getDatabase:()=>({}),ref:(_,p)=>p,serverTimestamp:()=>Date.now(),get:async p=>{reads.push(p);return snap(get(p))},set:async(p,v)=>{writes.push(p);put(p,v);emit(p)},update:async(p,v)=>{writes.push(p);for(const [k,x]of Object.entries(v))put(p+'/'+k,x);emit(p)},onValue:(p,cb)=>{const item={path:p,cb};listeners.add(item);queueMicrotask(()=>{if(listeners.has(item))cb(snap(get(p)))});return()=>listeners.delete(item)}};
 return {get,reads,writes,sdk};
}
async function screen(db,query,uid){
 let url=new URL(PAGE+query),screenHtml='',noticeHtml='',inputs={},handler,loaded=0;
 const parse=markup=>Object.fromEntries([...markup.matchAll(/<input id="([^"]+)"[^>]*>/g)].map(m=>[m[1],{value:m[0].match(/ value="([^"]*)"/)?.[1]??''}]));
 const el={get innerHTML(){return screenHtml},set innerHTML(v){screenHtml=v;inputs=parse(v)}};
 const notice={get innerHTML(){return noticeHtml},set innerHTML(v){noticeHtml=v}};
 const local=new Map();
 const ctx=vm.createContext({window:{},document:{getElementById:id=>id==='screen'?el:id==='notice'?notice:inputs[id],addEventListener:(name,cb)=>{if(name==='click')handler=cb}},location:{get href(){return url.href},get origin(){return url.origin},get pathname(){return url.pathname},get search(){return url.search}},history:{replaceState:(_,__,p)=>{url=new URL(p,url)}},localStorage:{getItem:key=>local.get(key)||null,setItem:(key,v)=>local.set(key,v)},crypto:webcrypto,URLSearchParams,Date,confirm:()=>true,navigator:{},setInterval:()=>0,console});
 const auth={currentUser:{uid}},apis={'firebase-app.js':{getApps:()=>[],initializeApp:()=>({})},'firebase-auth.js':{getAuth:()=>auth,signInAnonymously:async()=>({user:auth.currentUser}),onAuthStateChanged:()=>()=>{}},'firebase-database.js':db.sdk};
 const modules=new Map();
 async function moduleFor(spec){
  if(modules.has(spec))return modules.get(spec);
  let e;if(spec.includes('/shared/group-beta.js?')){assert.match(spec,/v=20261230-group07$/);loaded++;e={loaded:true}}else{e=apis[spec.split('/').at(-1)];assert.ok(e,'unexpected dynamic import '+spec);}
  const module=new vm.SyntheticModule(Object.keys(e),function(){for(const [k,v]of Object.entries(e))this.setExport(k,v)},{context:ctx});
  modules.set(spec,module);await module.link(()=>{throw Error('unexpected dependency')});await module.evaluate();return module;
 }
 const module=new vm.SourceTextModule(js,{context:ctx,importModuleDynamically:moduleFor});
 await module.link(()=>{throw Error('unexpected static dependency')});await module.evaluate();
 return {group:ctx.window.FormwheelSyncGroup,url:()=>url,html:()=>screenHtml,notice:()=>noticeHtml,input:(id,val)=>{inputs[id].value=val},click:(act,choice)=>handler({target:{closest:()=>({dataset:{act,choice},disabled:false})}}),loaded:()=>loaded};
}
async function wait(fn){for(let i=0;i<50;i++){if(fn())return;await new Promise(r=>setImmediate(r))}assert.fail('state did not settle')}
test('FORM GROUP creates and joins the existing private V2 room; no pre-reveal answers read',async()=>{
 const db=mockDb(),h=await screen(db,'?fwGroupGuest=code&fwGroupSide=host&fwGroupAuto=1&fwGroupStart=abc123','host');
 assert.equal(h.group.isReady(),true);assert.equal(h.group.activeCode(),null);
 await h.group.createRoom();await wait(()=>h.group.activeCode());
 const code=h.group.activeCode();assert.match(code,/^[A-HJ-NP-Z2-9]{6}$/);
 assert.equal(h.url().searchParams.get('fwGroupStart'),'abc123');assert.equal(h.url().searchParams.get('room'),code);
 assert.equal(db.get('syncRoomsV2/'+code+'/public/hostUid'),'host');
 assert.equal(db.get('syncRoomsV2/'+code+'/public/state/phase'),'lobby');
 assert.match(h.html(),/1\/6/);assert.match(h.html(),/data-act="start" disabled/);
 const g=await screen(db,'?fwGroupGuest=code&fwGroupSide=guest&fwGroupAuto=1&fwGroupRoom='+code,'guest');
 await assert.rejects(()=>g.group.joinRoom('invalid'),/코드/);
 await g.group.joinRoom(code);await wait(()=>g.group.activeCode()&&h.html().includes('2/6'));
 assert.equal(g.group.activeCode(),code);assert.equal(g.url().searchParams.get('fwGroupRoom'),code);
 assert.equal(g.url().searchParams.get('room'),code);
 assert.match(g.html(),/2\/6/);assert.match(h.html(),/그룹 방장/);assert.match(g.html(),/그룹 참가자/);
 assert.doesNotMatch(h.html(),/data-act="start" disabled/);
 await h.click('start');await wait(()=>h.html().includes('data-act="vote"')&&g.html().includes('data-act="vote"'));
 await h.click('vote','0');await g.click('vote','0');await wait(()=>h.html().includes('제출 2 / 2명'));
 assert.match(h.html(),/data-act="reveal" disabled/);
 assert.equal(db.get('syncRoomsV2/'+code+'/public/state/phase'),'answer');
 assert.equal(db.reads.some(p=>p.includes('/answers/')),false);
 assert.equal(db.get('syncRoomsV2/'+code+'/answers/1/host'),0);
 assert.equal(db.get('syncRoomsV2/'+code+'/answers/1/guest'),0);
 await g.group.leaveRoom();assert.equal(g.group.activeCode(),null);
 assert.equal(g.url().searchParams.get('fwGroupRoom'),code);assert.equal(g.url().searchParams.get('room'),null);
 assert.equal(db.get('syncRoomsV2/'+code+'/public/players/guest/name'),'그룹 참가자');
 assert.equal(h.group.activeCode(),code);
 assert.equal(h.loaded(),1);assert.equal(g.loaded(),1);
});
test('ordinary V2 mode retains native UI entry, leave confirmation, clean links and local mode',async()=>{
 const db=mockDb(),s=await screen(db,'','native');
 assert.equal(s.group,undefined);assert.equal(s.loaded(),0);
 s.input('nickname','일반');await s.click('create');
 await wait(()=>s.html().includes('1/6'));
 const code=s.url().searchParams.get('room');assert.match(code,/^[A-HJ-NP-Z2-9]{6}$/);
 assert.equal(s.url().search,'?room='+code);assert.equal(db.get('syncRoomsV2/'+code+'/public/hostUid'),'native');
 await s.click('leave');await wait(()=>s.html().includes('data-act="localStart"'));
 assert.equal(db.get('syncRoomsV2/'+code),null);assert.equal(s.url().search,'');
 await s.click('localStart');assert.match(s.html(),/data-act="localReady"/);
 assert.equal(s.loaded(),0);
});
