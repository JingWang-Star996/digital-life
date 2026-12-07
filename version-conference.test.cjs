'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),x=require('./version-conference.cjs');
const m=['worker-a','worker-b','worker-c'].map((id,i)=>({id,model:'m'+i,historyRef:'h'+i}));
const u=(id,d={})=>({id,title:id,priority:50,cost:2,acceptance:'public controls replay',origin:'test',evidence:'last build',depends:[],state:'open',...d});
const run=({pool,capacity=4}={})=>{const a=x.freeze({base:'a'.repeat(64),previous:'v0.5.0',candidate:'v0.6.0',goal:'first night',pool:pool||[u('tool'),u('hut',{depends:['tool']}),u('pet')],capacity,quorum:2,members:m});
 const p=x.freezeProposals(a,m.map(i=>({agent:i.id,model:i.model,historyRef:i.historyRef,agenda:a.id,ideas:[],rationale:'Previous game play plus roadmap'})));
 const b=(rank,index)=>({agent:m[index].id,rank,shortlist:p.id,rationale:'Use capacity for first playable'});return {a,p,b};};
test('bounded scope keeps lower demand in pool',()=>{const {a,p,b}=run();const r=x.close(a,p,[b(['hut','tool','pet'],0),b(['hut','tool','pet'],1)]);assert.deepEqual(r.selected,['tool','hut']);assert.equal(r.pool.find(i=>i.id==='pet').disposition,'capacity');});
test('quorum required and duplicate agent rejected',()=>{const {a,p,b}=run();assert.throws(()=>x.close(a,p,[b(['tool'],0)]),/quorum/);assert.throws(()=>x.close(a,p,[b(['tool'],0),b(['hut'],0)]),/duplicate/);});
test('no fabricated consensus and no forced scope',()=>{const {a,p,b}=run();assert.equal(x.close(a,p,[b(['tool'],0),b(['hut'],1),b(['pet'],2)]).status,'no-scope');});
test('dependency must be funded and supported',()=>{const {a,p,b}=run({capacity:2});assert.deepEqual(x.close(a,p,[b(['hut'],0),b(['hut'],1)]).selected,[]);assert.deepEqual(x.close(a,p,[b(['hut','tool'],0),b(['hut','tool'],1)]).selected,['tool']);});
test('changed agenda and stale ballots fail closed',()=>{const {a,p,b}=run();assert.throws(()=>x.close(a,p,[{...b(['tool'],0),shortlist:'old'},b(['tool'],1)]),/invalid ballot/);a.frame.pool[0].priority=0;assert.throws(()=>x.close(a,p,[b(['tool'],0),b(['tool'],1)]),/changed/);});
test('closure evidence preserved and work history required',()=>{const {a,p,b}=run({pool:[u('old',{state:'retired',resolution:'done through recipe ref 2'}),u('tool')]});assert.equal(x.close(a,p,[b(['tool'],0),b(['tool'],1)]).preserved[0].id,'old');assert.throws(()=>x.close(a,p,[b(['old'],0),b(['old'],1)]),/closed/);assert.throws(()=>x.freezeProposals(a,p.frame.proposals.map(i=>({...i,historyRef:'fake'}))),/bound/);});
test('vote binding includes independent shortlist and real version increments',()=>{const {a,p,b}=run();assert.throws(()=>x.freeze({...a.frame,candidate:'v0.4.9'}),/advance/);const altered={...p.frame,pool:p.frame.pool.map(i=>({...i,priority:100}))};assert.throws(()=>x.close(a,{frame:altered,id:x.digest(altered)},[b(['tool'],0),b(['tool'],1)]),/derived/);});

test('next council can reprioritize, retire and reopen without deleting the history',()=>{
 const old=[u('parked'),u('changed')];
 const next=x.rollForward(old,[{id:'parked',priority:80,reason:'blocks the promised experience',evidence:'regression 416'},{id:'changed',state:'retired',reason:'built another way',evidence:'build 06 video 01:22'}]);
 assert.equal(next[0].priority,80);assert.equal(old[0].priority,50);assert.equal(next[1].state,'retired');assert.equal(next[1].resolution,'build 06 video 01:22');
 const redo=x.rollForward(next,[{id:'changed',state:'open',reason:'alternate route regressed',evidence:'build 07 video 00:11'}]);assert.equal(redo[1].state,'open');assert.throws(()=>x.rollForward(old,[{id:'parked',state:'retired',reason:'no room'}]),/evidence/);
});
