'use strict';
const {createHash}=require('node:crypto');
const rubric=require('./version-priority.cjs');
const version=/^v\d+\.\d+\.\d+$/;
const sha=/^[a-f0-9]{64}$/;
const n=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const str=v=>typeof v==='string'&&v.trim().length>0;
function must(ok,msg){if(!ok)throw Error(msg);}
function canon(v){return Array.isArray(v)?'['+v.map(canon).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);}
const digest=v=>createHash('sha256').update(canon(v)).digest('hex');
function unique(list,key){const m=new Map();for(const x of list){const k=key(x);must(str(k)&&!m.has(k),'duplicate or missing identity');m.set(k,x);}return m;}
function freeze({base,previous,candidate,goal,pool,capacity,quorum,members,priorityPolicy,priorityEvidence}){
 must(version.test(previous)&&version.test(candidate)&&candidate.slice(1).split('.').some((_,i,a)=>a.slice(0,i).every((x,j)=>+x===+previous.slice(1).split('.')[j])&&+a[i]>+previous.slice(1).split('.')[i]),'candidate must advance version');
 must(sha.test(base)&&str(goal)&&n(capacity,1,100)&&Array.isArray(pool)&&Array.isArray(members),'invalid agenda');
 const roster=unique(members,m=>m.id);
 must(n(quorum,2,roster.size)&&quorum>roster.size/2,'majority required');
 for(const m of members)must(str(m.model)&&str(m.historyRef),'missing model or work history');
 const byId=unique(pool,i=>i.id);
 for(const i of pool){
  must(str(i.title)&&n(i.priority,0,100)&&n(i.cost,1,100)&&str(i.acceptance)&&Array.isArray(i.depends)&&new Set(i.depends).size===i.depends.length&&i.depends.every(d=>byId.has(d)),'invalid pool item '+i.id);
  must(['open','done','retired'].includes(i.state)&& (i.state==='open'||str(i.resolution)),'closed items need evidence');
  must(['test','unfinished','research','proposal'].includes(i.origin)&&str(i.evidence),'missing item evidence');
 }
 if(priorityPolicy!==undefined)must(priorityPolicy===rubric.ID&&priorityEvidence&&typeof priorityEvidence==="object","unsupported priority policy"); const frame={base,previous,candidate,goal,capacity,quorum,members,pool,...(priorityPolicy?{priorityPolicy,priorityEvidence}:{})};return {frame,id:digest(frame)};
}
function freezeProposals(agenda,proposals){
 must(agenda.id===digest(agenda.frame),'changed agenda');
 const member=new Map(agenda.frame.members.map(x=>[x.id,x]));unique(proposals,p=>p.agent);
 const items=new Map(agenda.frame.pool.map(x=>[x.id,x]));
 const clean=proposals.map(p=>{
   const m=member.get(p.agent);
   must(m&&p.agenda===agenda.id&&p.model===m.model&&p.historyRef===m.historyRef&&str(p.rationale)&&Array.isArray(p.ideas),'proposal not bound to agenda, model and history');
   unique(p.ideas,i=>i.id);
   for(const i of p.ideas){must(!items.has(i.id)&&i.origin==='proposal'&&i.state==='open'&&i.evidence===p.historyRef,'unattributed or duplicate idea');items.set(i.id,i);}
   return p;
 });
 must(clean.length>=agenda.frame.quorum,'not enough independent proposals');
 const combined=[...items.values()];
 freeze({...agenda.frame,pool:combined});
 const shortlist={agenda:agenda.id,proposals:clean.sort((a,b)=>a.agent<b.agent?-1:1),pool:combined.sort((a,b)=>a.id<b.id?-1:1)};
 return {frame:shortlist,id:digest(shortlist)};
}
function close(agenda,shortlist,ballots){
 must(agenda.id===digest(agenda.frame)&&shortlist.id===digest(shortlist.frame)&&shortlist.frame.agenda===agenda.id,'changed voting context');
 must(freezeProposals(agenda,shortlist.frame.proposals).id===shortlist.id,'shortlist must be derived from proposals');
 const {quorum,capacity,candidate,priorityPolicy,priorityEvidence}=agenda.frame; const gate=i=>priorityPolicy?rubric.assess(i,priorityEvidence):{eligible:true,priority:i.priority};
 const admitted=new Set(shortlist.frame.proposals.map(p=>p.agent));
 const byId=new Map(shortlist.frame.pool.map(i=>[i.id,i]));
 unique(ballots,b=>b.agent);
 must(ballots.length>=quorum,'quorum missing: keep current plan');
 const votes=new Map();
 for(const b of ballots){
  must(admitted.has(b.agent)&&b.shortlist===shortlist.id&&Array.isArray(b.rank)&&b.rank.length<=5&&new Set(b.rank).size===b.rank.length&&str(b.rationale),'invalid ballot');
  for(const [ix,id] of b.rank.entries()){
   must(byId.get(id)?.state==='open','may not vote for closed or unknown need');
   must(gate(byId.get(id)).eligible,"player-progress gate rejected ballot item"); const prior=votes.get(id)||{backers:0,points:0};prior.backers++;prior.points+=5-ix;votes.set(id,prior);
  }
 }
 const minSupport=Math.floor(ballots.length/2)+1;
 const ranked=[...byId.values()].filter(i=>i.state==='open').map(i=>({...i,computed:gate(i),...(votes.get(i.id)||{backers:0,points:0})})).sort((a,b)=>(priorityPolicy? (b.computed.priority||0)-(a.computed.priority||0):0)||b.backers-a.backers||b.points-a.points||b.priority-a.priority||a.cost-b.cost||(a.id<b.id?-1:1));
 const selected=[],chosen=new Set(),defer=new Map();let spent=0;
 for(const i of ranked){
  if(!i.computed.eligible){defer.set(i.id,'gate');continue;} if(i.backers<minSupport){defer.set(i.id,'no-majority');continue;}
  const pack=[],state=new Set(chosen),parents=new Set();
  function walk(x){
    if(x.state==='done'||state.has(x.id))return;
    must(x.state==='open'&&!parents.has(x.id),'invalid dependency');
    must((votes.get(x.id)?.backers||0)>=minSupport,'dependency lacks support');
    parents.add(x.id);
    for(const id of x.depends)walk(byId.get(id));
    parents.delete(x.id);state.add(x.id);pack.push(x);
  }
  try{walk(i);}catch{defer.set(i.id,'dependency');continue;}
  const cost=pack.reduce((s,x)=>s+x.cost,0);
  if(spent+cost>capacity){defer.set(i.id,'capacity');continue;}
  for(const x of pack){selected.push(x.id);chosen.add(x.id);}spent+=cost;
 }
 return {status:selected.length?'scoped':'no-scope',version:candidate,agenda:agenda.id,shortlist:shortlist.id,
  ballotDigest:digest([...ballots].sort((a,b)=>a.agent<b.agent?-1:1)),selected,spent,capacity,
  pool:ranked.map(i=>({id:i.id,priority:i.computed.priority??null,...(priorityPolicy?{rating:i.computed}:{}),backers:i.backers,disposition:chosen.has(i.id)?'planned':defer.get(i.id)})),
  preserved:shortlist.frame.pool.filter(i=>i.state!=='open')};
}
function rollForward(prior,changes){
 must(Array.isArray(prior)&&Array.isArray(changes),'invalid pool revision');
 const byId=unique(prior,i=>i.id);unique(changes,i=>i.id);
 return changes.reduce((out,change)=>{
   const old=byId.get(change.id);
   must(old&&str(change.reason)&&str(change.evidence),'revision needs item, reason and evidence');
   const priority=change.priority??old.priority,state=change.state??old.state;
   must(n(priority,0,100)&&['open','done','retired'].includes(state),'invalid reprioritization');
   const revised={...old,priority,state,review:{state:old.state,priority:old.priority,reason:change.reason,evidence:change.evidence}};
   if(state==='open')delete revised.resolution;
   else revised.resolution=change.evidence;
   return out.map(i=>i.id===change.id?revised:i);
 },prior.map(i=>({...i})));
}
module.exports={freeze,freezeProposals,close,digest,rollForward};
