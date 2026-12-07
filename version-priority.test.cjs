'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const policy=require('./version-priority.cjs'),c=require('./version-conference.cjs');
const proof={beh:{kind:'official-behavior',source:'official guide',date:'2013-01-01',observation:'player gathers and builds'},rep:{kind:'community-reuse',source:'world archive',date:'2025-01-01',observation:'community repeatedly built new worlds'},vote:{kind:'expressed-interest',source:'official bounded poll',date:'2024-01-01',observation:'players voted in a selected sample'}};
const PP=(ratings={playable:5,row:5,unblocks:3,durability:4,attention:3})=>({lane:'play',input:'mine by hand',visible:'resources visibly enter the bag',endpoint:'make a first tool',proof:'browser event plus before and after screenshots',refs:['beh','rep','vote'],unlocks:['craft first shelter'],ratings});
const item=(id,pp=PP())=>({id,title:id,priority:99,cost:1,depends:[],acceptance:'visible starts and ends',origin:'research',evidence:'prior record',state:'open',playerProgress:pp});
test('weighted score is reproducible',()=>assert.equal(policy.assess(item('real'),proof).priority,85));
test('tests or a pretty screenshot cannot enter gameplay ballot',()=>assert.equal(policy.assess(item('noise',{lane:'infra',input:'Run 50 tests'}),proof).eligible,false));
test('popularity is not durability; no recent reach evidence yields no attention credit',()=>{
 assert.equal(policy.assess(item('vote',{...PP(),refs:['vote']}),proof).reason,'durability-needs-cross-year-community-use');
 assert.equal(policy.assess(item('durable',{...PP(),refs:['beh','rep']}),proof).reason,'attention-needs-player-signal');
});
test('unreproduced regressions cannot become urgent player features',()=>assert.equal(policy.assess(item('unsure',{lane:'repair',severity:'launch-blocker',reproduction:'vote',regression:'boot using old data',restored:'home visible'}),proof).reason,'repair-not-proven'));
test('meeting gates weak candidates and uses reproducible priority before popularity rank after quorum',()=>{
 const members=['n11','n20'].map(id=>({id,model:'model',historyRef:'local history'}));
 const high=item('strong'),low=item('lower',PP({playable:3,row:3,unblocks:1,durability:1,attention:1})),noise=item('noise',{lane:'infra'});
 const a=c.freeze({previous:'v0.6.0',candidate:'v0.7.0',base:'a'.repeat(64),goal:'play a full trip',capacity:1,quorum:2,members,pool:[high,low,noise],priorityPolicy:policy.ID,priorityEvidence:proof});
 const p=c.freezeProposals(a,members.map(m=>({agent:m.id,model:m.model,historyRef:m.historyRef,agenda:a.id,rationale:'player outcome',ideas:[]})));
 const ballots=rank=>members.map(m=>({agent:m.id,shortlist:p.id,rationale:'native play evidence',rank}));
 assert.throws(()=>c.close(a,p,ballots(['noise'])),/player-progress/);
 const r=c.close(a,p,ballots(['lower','strong']));assert.deepEqual(r.selected,['strong']);assert.equal(r.pool.find(x=>x.id==='noise').disposition,'gate');
});
