const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../privacy-v2.html'),'utf8');
const base='https://semicolonxss.github.io/Formwheel_Sync/privacy-v2.html';
const roots={}, callLog=[];
let groupLoads=0;const failures=[];
const clone=v=>v===undefined?null:JSON.parse(JSON.stringify(v));
const split=p=>p.split('/').filter(Boolean);
function read(p){if(p==='.info/serverTimeOffset')return 0;let n=roots;for(const k of split(p)){n=n?.[k];if(n===undefined)return null;}return clone(n)}
function write(p,v){const a=split(p),last=a.pop();let n=roots;for(const k of a)n=n[k]??={};if(v===null)delete n[last];else n[last]=clone(v)}
const modules={
'firebase-app.js':'let apps=[];export const getApps=()=>apps;export const initializeApp=opts=>{const a={name:"[DEFAULT]"};apps.push(a);return a}',
'firebase-auth.js':`const side=new URL(location.href).searchParams.get("fwGroupSide");const currentUser={uid:side==="host"?"host":side==="guest"?"guest":"native"};const auth={currentUser};export const getAuth=()=>auth;export const signInAnonymously=async()=>({user:currentUser});export const onAuthStateChanged=(a,cb)=>{queueMicrotask(()=>cb(currentUser));return()=>{}};`,
'firebase-database.js':`const call=async(action,path,value)=>{let r=await fetch("/mock-fdb",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,path,value})});return r.json()};const snap=v=>({exists:()=>v!==null&&v!==undefined,val:()=>v});export const getDatabase=()=>({});export const ref=(db,path)=>path;export const get=async path=>snap(await call("get",path));export const set=(path,v)=>call("set",path,v);export const update=(path,v)=>call("update",path,v);export const serverTimestamp=()=>Date.now();export const onValue=(path,cb,fail)=>{let live=true,last=Symbol();async function poll(){try{const v=await call("get",path),key=JSON.stringify(v);if(live&&key!==last){last=key;cb(snap(v))}}catch(e){if(live)fail?.(e)}if(live)setTimeout(poll,60)}poll();return()=>{live=false}};`
};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 const routeHandler=async route=>{
  const url=new URL(route.request().url());const req=route.request();
  if(url.pathname.endsWith('/mock-fdb')){
   const {action,path,value}=req.postDataJSON();let result=null;callLog.push({action,path,value});
   if(action==='get')result=read(path);else if(action==='set')write(path,value);else if(action==='update')for(const [k,v] of Object.entries(value))write(path+'/'+k,v);
   return route.fulfill({contentType:'application/json',body:JSON.stringify(result)});
  }
  if(url.pathname.endsWith('/privacy-v2.html'))return route.fulfill({contentType:'text/html',body:html});
  if(url.hostname==='www.gstatic.com'){const f=url.pathname.split('/').pop();if(modules[f])return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:modules[f]})}
  if(url.pathname.endsWith('/shared/group-beta.js')){groupLoads++;return route.fulfill({contentType:'application/javascript',body:'export const groupLoaded=true'})}
  return route.fulfill({status:200,contentType:url.pathname.endsWith('.css')?'text/css':'text/plain',body:''});
 };
 const newPage=async (query='',width=390)=>{const c=await browser.newContext({viewport:{width,height:844}});await c.route('**/*',routeHandler);const p=await c.newPage();p.on('pageerror',e=>failures.push(e.message));await p.goto(base+query);await p.locator('#nickname').waitFor();return p};
 const h=await newPage('?fwGroupGuest=code&fwGroupSide=host&fwGroupAuto=1&fwGroupStart=abc123');
 assert.equal(await h.evaluate(()=>FormwheelSyncGroup.isReady()),true);
 assert.equal(await h.evaluate(()=>FormwheelSyncGroup.activeCode()),null);
 await h.evaluate(()=>FormwheelSyncGroup.createRoom());
 await h.locator('.roomcode').waitFor();const code=await h.locator('.roomcode').innerText();
 assert.match(code,/^[A-HJ-NP-Z2-9]{6}$/);
 assert.equal(await h.evaluate(()=>FormwheelSyncGroup.activeCode()),code);
 assert.equal(new URL(h.url()).searchParams.get('fwGroupStart'),'abc123');
 assert.equal(new URL(h.url()).searchParams.get('room'),code);
 assert.equal(read('syncRoomsV2/'+code+'/public/hostUid'),'host');
 assert.equal(read('syncRoomsV2/'+code+'/public/state/phase'),'lobby');
 assert.equal(await h.locator('[data-act="start"]').isDisabled(),true);
 const g=await newPage('?fwGroupGuest=code&fwGroupSide=guest&fwGroupAuto=1&fwGroupRoom='+code,1280);
 await g.evaluate(code=>FormwheelSyncGroup.joinRoom(code),code);
 await g.locator('.roomcode').waitFor();await h.locator('.person').nth(1).waitFor();
 assert.equal(await g.evaluate(()=>FormwheelSyncGroup.activeCode()),code);
 assert.equal(new URL(g.url()).searchParams.get('fwGroupRoom'),code);
 assert.equal(await g.locator('.roomcode').innerText(),code);
 assert.equal(await h.locator('.person').count(),2);
 assert.equal(await g.locator('.person').count(),2);
 assert.equal(await h.locator('[data-act="start"]').isEnabled(),true);
 assert.equal(await g.locator('[data-act="start"]').count(),0);
 await h.locator('[data-act="start"]').click();
 await h.locator('[data-act="vote"]').first().waitFor();await g.locator('[data-act="vote"]').first().waitFor();
 await h.locator('[data-act="vote"]').first().click();await g.locator('[data-act="vote"]').first().click();
 await h.getByText('제출 2 / 2명',{exact:false}).waitFor();
 assert.equal(await h.locator('[data-act="reveal"]').isDisabled(),true);
 assert.equal(read('syncRoomsV2/'+code+'/public/state/phase'),'answer');
 assert.equal(callLog.some(x=>x.action==='get'&&x.path==='syncRoomsV2/'+code+'/answers/1'),false);
 await g.evaluate(()=>FormwheelSyncGroup.leaveRoom()); await g.locator('#nickname').waitFor();
 assert.equal(await g.evaluate(()=>FormwheelSyncGroup.activeCode()),null);
 assert.equal(new URL(g.url()).searchParams.get('fwGroupRoom'),code);
 assert.equal(new URL(g.url()).searchParams.get('room'),null);
 assert.equal(read('syncRoomsV2/'+code+'/public/players/guest/name'),'그룹 참가자');
 assert.equal(await h.locator('.roomcode').innerText(),code);
 // Explicit invalid code never writes and native direct entry remains available.
 await g.evaluate(async()=>{let failed=false;try{await FormwheelSyncGroup.joinRoom('invalid')}catch{failed=true}if(!failed)throw Error('invalid code accepted')});
 const ordinary=await newPage();
 assert.equal(await ordinary.evaluate(()=>typeof FormwheelSyncGroup),'undefined');
 assert.equal(groupLoads,2);
 await ordinary.locator('#nickname').fill('일반');
 await ordinary.locator('[data-act="create"]').click();await ordinary.locator('.roomcode').waitFor();
 const normal=await ordinary.locator('.roomcode').innerText();
 assert.equal(new URL(ordinary.url()).search,'?room='+normal);
 ordinary.once('dialog',d=>d.accept());
 await ordinary.locator('[data-act="leave"]').click();await ordinary.locator('#nickname').waitFor();
 assert.equal(read('syncRoomsV2/'+normal),null);
 assert.equal(new URL(ordinary.url()).search,'');
 assert.deepEqual(failures,[]);
 console.log('PASS: 390px host and 1280px guest independent Chromium contexts, private V2 native create/join, 6-char code, member-gated activeCode, group query persistence, native lobby min/same room, start/vote hidden-answer regression, detach retains room, strict room code, no import ordinary mode, native create/leave');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)})
