'use strict';
const {decide,digest}=require('./version-cycle.cjs');
const DEFAULT_REF='version-loop-minecraft-ts';
const writes=new Set(['elect','transfer-to-primary','reserve-candidate','enqueue-development','enqueue-qa','handoff-qa','seal','stage-internal-release','mark-released','close-and-replan','assign-version']);
const sideEffects=new Set(['reserve-candidate','enqueue-development','enqueue-qa','handoff-qa','stage-internal-release']);
function same(a,b){return digest(a)===digest(b);}
function makeJournal({registry,codec,kind=DEFAULT_REF}){
  const ns='dl-proposals';
  return {read(){const r=registry.get(ns,kind);return r&&{sha:r.sha,body:codec.open(r.data,kind)};},
    write(old,body){return registry.write(ns,kind,old?.sha??null,codec.seal(body));},kind};
}
function freshView(inputs,body){return {...inputs,...body.state,leadership:body.leadership||inputs.leadership,
  // only authoritative evidence may assert freshness/holds; stale stored facts cannot erase them.
  sourcesHealthy:inputs.sourcesHealthy,manualHold:inputs.manualHold,main:inputs.main,head:inputs.head,
  roadmapHash:inputs.roadmapHash,peers:inputs.peers,versions:inputs.versions,ballots:inputs.ballots};}
function transition(old,action,now){
  const b=structuredClone(old);
  const s=b.state;
  switch(action.status){
    case 'elect': b.leadership={mode:'acting',epoch:action.nextEpoch,id:action.to,expiresAt:action.expiresAt};break;
    case 'transfer-to-primary': b.leadership={mode:'primary',epoch:action.nextEpoch,id:action.to};break;
    case 'assign-version': s.activeVersion=action.version; s.assignment={...action,at:now};break;
    case 'seal': s.seal={...action,at:now};break;
    case 'mark-released':
      if(s.published?.[action.version]&&!same(s.published[action.version],{verified:true,commit:action.commit,packageSha:action.packageSha}))throw Error('version immutable');
      s.published={...s.published,[action.version]:{verified:true,commit:action.commit,packageSha:action.packageSha}};break;
    case 'close-and-replan': s.activeVersion=null;s.candidate=null;s.qa=[];s.seal=null;s.publishReceipt=null;s.assignment=null;break;
    default: throw Error('invalid state transition');
  }
  b.last={...action,at:now};return b;
}
function actionKey(a){const {expiresAt,...stable}=a;return digest(stable);}
function runTick({journal,inputs,adapters,clock=Date.now,initial}){
  const now=clock();
  const current=journal.read();
  const body=current?.body??{kind:journal.kind,schema:1,leadership:inputs.leadership,state:structuredClone(initial||{}),pending:null};
  if(body.kind!==journal.kind||body.schema!==1)throw Error('unsupported ledger');
  const snapshot=freshView(inputs,body);
  const next=decide(snapshot,now);
  if(body.pending){
    const p=body.pending, handler=adapters[p.action.status];
    if(!handler)return {status:'blocked',reason:'adapter-missing',intent:p.id};
    const evidence=handler.lookup(p); // read-only, idempotency key is in the shared ledger
    if(evidence?.status==='done'){
      if(!handler.verify(p,evidence))return {status:'blocked',reason:'invalid-receipt',intent:p.id};
      const updated=structuredClone(body);
      handler.reduce(updated.state,p,evidence);
      updated.last={...p.action,receipt:evidence.id,at:now};updated.pending=null;
      journal.write(current,updated);
      return {status:'reconciled',intent:p.id};
    }
    if(next.status==='elect'||next.status==='transfer-to-primary'){
      const updated=transition(body,next,now);journal.write(current,updated);return next;
    }
    if(!snapshot.sourcesHealthy||snapshot.manualHold||['hold','reconcile'].includes(next.status))return next;
    if(evidence?.status==='unknown'||evidence?.status==='running')return {status:'pending',intent:p.id};
    if(evidence?.status!=='absent')return {status:'blocked',reason:'unrecognized-adapter-outcome',intent:p.id};
    if(body.leadership?.epoch!==p.ownerEpoch){
      const updated=structuredClone(body);updated.pending={...p,ownerEpoch:body.leadership.epoch};
      journal.write(current,updated);return {status:'transferred-pending-intent',intent:p.id};
    }
    if(!same(next,p.action) && (next.status!==p.action.status||next.key!==p.action.key))return {status:'blocked',reason:'intent-no-longer-valid',intent:p.id};
    // run must check the current epoch & intent against this exact ref before writing.
    // Adapter must use the stable intent ID as its downstream idempotency key.
    if(journal.read()?.sha!==current?.sha)return {status:'refresh'};
    return {status:'submitted',receipt:handler.start(p,current.sha),intent:p.id};
  }
  if(!writes.has(next.status))return next;
  if(sideEffects.has(next.status)){
    if(!adapters[next.status])return {status:'blocked',reason:'adapter-missing',wanted:next.status};
    const updated=structuredClone(body);updated.pending={id:actionKey(next),action:next,ownerEpoch:body.leadership?.epoch??0,at:now};
    journal.write(current,updated);return {status:'reserved',intent:updated.pending.id,wanted:next.status};
  }
  journal.write(current,transition(body,next,now));return next;
}
module.exports={makeJournal,transition,runTick,DEFAULT_REF};

