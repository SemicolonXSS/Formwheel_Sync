const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const joinSrc=source.slice(source.indexOf('async function joinOnline(){'),source.indexOf('function subscribeRoom(){'));
function runner(room){
 let writes=[],subscribed=0,notices=[];
 const ctx={nickname:()=>'test',document:{getElementById:()=>({value:'ABC123'})},msg:s=>notices.push(s),initFirebase:async()=>({uid:'member'}),refFn:(_,p)=>p,db:{},roomPath:p=>'syncRooms/ABC123'+(p?'/'+p:''),getFn:async()=>({exists:()=>true,val:()=>room}),setFn:async(p,v)=>{if(room.state.phase!=='lobby')throw Error('PERMISSION_DENIED');writes.push([p,v])},subscribeRoom:()=>subscribed++,history:{replaceState(){}},location:{pathname:'/'},MAX_PLAYERS:6,Date};
 vm.createContext(ctx);vm.runInContext(joinSrc,ctx);
 return {run:()=>ctx.joinOnline(),writes,notices,subscribed:()=>subscribed};
}
test('an existing authenticated member can resume active room without forbidden profile write',async()=>{const r=runner({state:{phase:'answer'},players:{member:{name:'previous',joinedAt:123}}});await r.run();assert.equal(r.subscribed(),1);assert.equal(r.writes.length,0)});
test('new users still cannot enter started rooms and lobby refresh preserves join time',async()=>{const denied=runner({state:{phase:'answer'},players:{other:{name:'other'}}});await denied.run();assert.equal(denied.subscribed(),0);assert.match(denied.notices.at(-1),/이미 시작/);const lobby=runner({state:{phase:'lobby'},players:{member:{name:'previous',joinedAt:123}}});await lobby.run();assert.equal(lobby.subscribed(),1);assert.equal(lobby.writes[0][1].joinedAt,123)});
