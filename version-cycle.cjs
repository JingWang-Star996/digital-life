'use strict';
const crypto=require('node:crypto');
const LEASE_MS=300000, FRESH_MS=120000;
const SHA=/^[0-9a-f]{40}$/, HASH=/^[0-9a-f]{64}$/;
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':
x!==null&&typeof x==='object'?'{' + Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',') + '}':JSON.stringify(x);
const digest=x=>crypto.createHash('sha256').update(canonical(x)).digest('hex');
const live=(at,now,max=FRESH_MS)=>Number.isSafeInteger(at)&&at<=now&&now-at<max;
const host=x=>typeof x==='string'?x.trim().toUpperCase():'';
const hasAll=(a,b)=>Array.isArray(a)&&b.every(x=>a.includes(x));
const jobKey=(v,phase,sha)=>'version-'+v.replaceAll('.','-')+'-'+phase+'-'+sha.slice(0,24);
const deny=(status,reason)=>({status,reason});
const act=(status,data)=>({status,...data});
function decideLeadership(s,now){
  if(!s.sourcesHealthy||s.manualHold)return deny('hold',s.manualHold?'explicit-hold':'authority-unavailable');
  const chair=s.leadership||{epoch:0};
  const main=s.main;
  if(main?.verified&&(!Number.isSafeInteger(main.at)||main.at>now||
      (chair.mode==='acting'&&live(main.at,now)&&!main.caughtUp)))return deny('reconcile','primary-receipt-invalid-or-not-reconciled');
  if(main?.verified&&live(main.at,now,LEASE_MS)){
    if(chair.mode==='acting')return live(main.at,now)?act('transfer-to-primary',{nextEpoch:chair.epoch+1,to:main.id}):deny('reconcile','primary-not-stable');
    return act('primary',{id:main.id,epoch:chair.epoch});
  }
  // Missing primary evidence is not proof of absence. An authoritative heartbeat
  // or a signed expiry must be recorded before anyone may take over.
  if(!main?.verified||!Number.isSafeInteger(main.at)||main.at>now)return deny('hold','primary-heartbeat-unverified');
  const peers=(s.peers||[]).filter(p=>p.verified&&p.active&&p.leadEligible&&host(p.host)&&host(p.host)!==host(main.host)&&live(p.at,now));
  peers.sort((a,b)=>(a.rank??99)-(b.rank??99)||a.id.localeCompare(b.id));
  if(chair.mode==='acting'&&chair.expiresAt>now&&peers.some(x=>x.id===chair.id))return act('acting',{id:chair.id,epoch:chair.epoch});
  if(!peers.length)return deny('hold','no-eligible-acting-lead');
  return act('elect',{to:peers[0].id,nextEpoch:chair.epoch+1,expiresAt:now+LEASE_MS});
}
function ranked(s,versions,now){
  const choices=new Set(versions.map(v=>v.version)), voters=new Map();
  const peers=new Map((s.peers||[]).filter(p=>p.verified&&p.active&&p.scout&&live(p.at,now)).map(p=>[p.id,p]));
  for(const b of s.ballots||[]){
    const p=peers.get(b.node), h=host(p?.host);
    if(!h||!b.verified||b.head!==s.head||b.roadmapHash!==s.roadmapHash||
       b.epoch!==s.leadership?.epoch||!live(b.at,now,180000)||!Array.isArray(b.order)||!b.order.length||
       new Set(b.order).size!==b.order.length||b.order.some(v=>!choices.has(v)))continue;
    if(voters.has(h))continue;
    voters.set(h,b);
  }
  let rows=versions.map((v,i)=>({v,i,hosts:[],score:0}));
  for(const [h,b] of voters) for(const row of rows){
    const at=b.order.indexOf(row.v.version);
    if(at>=0){row.hosts.push(h);row.score+=versions.length-at;}
  }
  rows=rows.filter(r=>r.hosts.length>=2);
  rows.sort((a,b)=>b.score-a.score||a.i-b.i);
  return rows;
}
function casesSatisfied(receipt,c){
  return receipt?.ok===true&&receipt.verified===true&&
    receipt.commit===c.commit&&receipt.packageSha===c.packageSha&&receipt.candidateId===c.id&&
    hasAll(receipt.cases,c.requiredCases)&&!!receipt.recordingSha&&HASH.test(receipt.recordingSha)&&
    Array.isArray(receipt.screenshotShas)&&receipt.screenshotShas.length>=2&&receipt.screenshotShas.every(x=>HASH.test(x))&&
    !!host(receipt.host)&&host(receipt.host)!==host(c.builderHost)&&receipt.protectedHost!==true;
}
function decide(s,now=Date.now()){
  const leadership=decideLeadership(s,now);
  if(!['primary','acting'].includes(leadership.status))return leadership;
  if(!SHA.test(s.head||'')||!HASH.test(s.roadmapHash||'')||!Array.isArray(s.versions))return deny('hold','missing-current-roadmap-or-head');
  const candidate=s.candidate;
  if(candidate){
    const c=candidate;
    if(!SHA.test(c.commit||'')||!HASH.test(c.packageSha||'')||!c.id||!c.version||!host(c.builderHost)||!c.scopeVerified||
       !Array.isArray(c.requiredCases)||!hasAll(c.requiredCases,['launch','narrow','regular','old-save']))return deny('hold','candidate-invalid');
    if(s.published?.[c.version]){
      const p=s.published[c.version];
      if(p.verified!==true||p.packageSha!==c.packageSha||p.commit!==c.commit)return deny('hold','version-content-conflict');
      if(s.activeVersion===c.version)return act('close-and-replan',{version:c.version,epoch:leadership.epoch});
    }
    if(s.activeVersion!==c.version)return deny('hold','candidate-version-mismatch');
    if(s.seal){
      if(s.seal.candidateId!==c.id||s.seal.packageSha!==c.packageSha||s.seal.commit!==c.commit)return deny('hold','seal-mismatch');
      if(!s.internalPublishAllowed)return deny('sealed','publish-destination-not-authorized');
      if(!s.publishReceipt)return act('stage-internal-release',{key:jobKey(c.version,'publish',c.packageSha),candidateId:c.id,packageSha:c.packageSha,commit:c.commit,epoch:leadership.epoch});
      const r=s.publishReceipt;
      if(r.verified!==true||r.commit!==c.commit||r.packageSha!==c.packageSha||r.candidateId!==c.id||r.readbackSha!==c.packageSha||!r.authorizedDestination)return deny('hold','publish-receipt-mismatch');
      return act('mark-released',{version:c.version,commit:c.commit,packageSha:c.packageSha,epoch:leadership.epoch});
    }
    const qa=(s.qa||[]).filter(r=>casesSatisfied(r,c)), distinct=new Set(qa.map(x=>host(x.host)));
    if(distinct.size>=(c.minReviewers||1))return act('seal',{candidateId:c.id,commit:c.commit,packageSha:c.packageSha,reviewers:[...distinct].sort(),epoch:leadership.epoch});
    const key=jobKey(c.version,'qa',c.packageSha), q=s.jobs?.[key];
    if(q){
      if(q.candidateId!==c.id||q.packageSha!==c.packageSha)return deny('hold','test-job-conflict');
      if(['failed','blocked','running'].includes(q.state)&&q.attempt>=2&&(!q.leaseUntil||q.leaseUntil<=now))return deny('blocked','test-retry-budget-exhausted');
      if(q.state==='accepted')return deny('blocked','accepted-without-matching-qa-evidence');
      if((q.state==='running'&&q.leaseUntil<=now)||['failed','blocked'].includes(q.state))
        return act('handoff-qa',{key,exclude:[...new Set([...(q.triedHosts||[]),q.ownerHost,c.builderHost].map(host).filter(Boolean))],epoch:leadership.epoch});
      return deny('testing','existing-qa-job');
    }
    return act('enqueue-qa',{key,candidateId:c.id,commit:c.commit,packageSha:c.packageSha,epoch:leadership.epoch});
  }
  const active=s.versions.find(v=>v.version===s.activeVersion);
  if(active){
    const i=(active.iterations||[]).find(x=>!(x.issueIds||[]).length&&!x.dependencyBlocked);
    if(i&&i.contractReady)return act('enqueue-development',{version:active.version,iteration:i.id,epoch:leadership.epoch,head:s.head});
    if(active.freezeReady&&active.scopeVerified)return act('reserve-candidate',{key:jobKey(active.version,'build',s.head),version:active.version,commit:s.head,epoch:leadership.epoch});
    return deny('developing',i&&!i.contractReady?'iteration-missing-execution-contract':'current-version-in-progress');
  }
  const versions=s.versions.filter(v=>v.stage==='planned'&&v.contractReady&&v.dependencies.every(d=>s.published?.[d]?.verified===true));
  const selected=ranked(s,versions,now)[0];
  if(!selected)return deny('planning','waiting-for-two-independent-signed-ballots');
  return act('assign-version',{version:selected.v.version,score:selected.score,voters:selected.hosts.sort(),epoch:leadership.epoch,head:s.head,roadmapHash:s.roadmapHash});
}
module.exports={decide,digest,jobKey,LEASE_MS};

