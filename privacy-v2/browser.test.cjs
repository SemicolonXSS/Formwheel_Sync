const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../privacy-v2.html'),'utf8');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 for(const width of [390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:900}});
 const modules={
 'firebase-app.js':'export const getApps=()=>[],initializeApp=()=>({});',
 'firebase-auth.js':"export const getAuth=()=>({currentUser:{uid:'host'}}),signInAnonymously=async()=>({user:{uid:'host'}}),onAuthStateChanged=()=>()=>{};",
 'firebase-database.js':`let p={hostUid:'host',seed:1,players:{host:{name:'host'},guest:{name:'guest'}},state:{phase:'answer',round:1,updatedAt:Date.now()-41000}},markers={1:{guest:true}},votes={1:{guest:2}};
 let listeners={};window.reads=[];window.writes=[];const snap=v=>({val:()=>v,exists:()=>!!v});const notify=()=>{for(const [path,cb] of Object.entries(listeners)){if(path.endsWith('/public'))cb(snap(p));else if(path.endsWith('/submitted'))cb(snap(markers))}};
 export const getDatabase=()=>({}),ref=(d,path)=>path,serverTimestamp=()=>Date.now(),get=async path=>{window.reads.push(path);if(window.failRules)throw Error('PERMISSION_DENIED');return snap(path.endsWith('/public')?p:votes[path.split('/').at(-1)]||null)},onValue=(path,cb)=>{listeners[path]=cb;queueMicrotask(()=>cb(snap(path.endsWith('/public')?p:path.endsWith('/submitted')?markers:0)));return()=>delete listeners[path]},set=async(path,data)=>{window.writes.push([path,data]);if(path.endsWith('/state')){p.state=data;notify()}},update=async(path,patch)=>{window.writes.push([path,patch]);for(const [k,v] of Object.entries(patch)){const [kind,r,id]=k.split('/');(kind==='answers'?votes:markers)[r][id]=v}notify()};`
 };
 await ctx.route('**/*',route=>{const url=route.request().url();if(url.startsWith('http://sync.test/'))return route.fulfill({body:html,contentType:'text/html'});const name=url.split('/').at(-1);if(modules[name])return route.fulfill({body:modules[name],contentType:'application/javascript',headers:{'access-control-allow-origin':'*'}});return route.abort()});
 const page=await ctx.newPage();await page.goto('http://sync.test/privacy-v2.html?room=ABCDEF');await page.locator('#nickname').fill('host');await page.locator('[data-act=join]').click();
 await page.locator('[data-act=vote]').first().waitFor();assert(!(await page.evaluate(()=>window.reads)).some(p=>p.includes('/answers/')));
 await page.locator('[data-act=vote][data-choice="2"]').click();await page.getByText(/제출 완료/).waitFor();
 assert(!(await page.evaluate(()=>window.reads)).some(p=>p.includes('/answers/')));assert((await page.evaluate(()=>window.writes)).some(([p,v])=>v['answers/1/host']===2&&v['submitted/1/host']===true));
 await page.locator('[data-act=reveal]').click();await page.locator('[data-act=next]').waitFor();
 assert((await page.evaluate(()=>window.reads)).some(p=>p.endsWith('/answers/1')));
 assert.equal(await page.locator('.stat b').nth(1).textContent(),'125');
 await page.locator('[data-act=next]').click();await page.locator('[data-act=vote]').first().waitFor();
 assert(!(await page.evaluate(()=>window.reads)).some(p=>p.endsWith('/answers/2')));
 await page.reload();await page.locator('#nickname').fill('host');await page.evaluate(()=>window.failRules=true);await page.locator('[data-act=join]').click();await page.getByText(/V2 연결을 확인/).waitFor();
 await page.locator('[data-act=localStart]').click();await page.locator('[data-act=localReady]').waitFor();
 console.log('PASS '+width+'px: no private reads before reveal, atomic vote, derived score, round 2 isolation, denied rules local fallback');
 await ctx.close()
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
