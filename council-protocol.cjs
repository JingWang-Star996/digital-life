'use strict';
const {digest}=require('./version-cycle.cjs');
const GLOBAL='version-loop-minecraft-ts', DIRECTOR='vlead-mc-primary', BALLOT='vplan-mc-';
const sha=/^[a-f0-9]{40}$/,sig=/^[a-f0-9]{64}$/, id=/^n[0-9]{2,3}$/;
const fresh=(t,iat,ttl)=>Number.isSafeInteger(t)&&t<=iat&&iat-t<ttl;
const exact=(obj,keys)=>Boolean(obj&&typeof obj==='object'&&Object.keys(obj).sort().join(',')===keys.slice().sort().join(','));
const take=(a,max)=>typeof a==='string'&&a.trim()===a&&a.length>0&&a.length<=max;
function validateBallot(b,base,now,clock=()=>now){
  const keys=['kind','node','head','epoch','roadmapHash','at','order','reasons'];
  if(!exact(b,keys)||b.kind!=='version-ballot'||!id.test(b.node)||!sha.test(b.head)||!sig.test(b.roadmapHash)||b.head!==base.head||
    b.roadmapHash!==base.roadmapHash||b.epoch!==base.epoch||!Number.isSafeInteger(b.epoch)||!fresh(b.at,now,180000)||
    !Array.isArray(b.order)||!b.order.length||b.order.length>8||new Set(b.order).size!==b.order.length||
    b.order.some(v=>!base.options.includes(v))||!exact(b.reasons,b.order)||!b.order.every(v=>take(b.reasons[v],280)))throw Error('invalid release ballot');
  return b;
}
function verifyCouncil({registry,crypto,trust},base,now,clock=()=>now){
  if(!sha.test(base.head)||!sig.test(base.roadmapHash)||!Number.isSafeInteger(base.epoch)||
     !Array.isArray(base.options)||!Array.isArray(base.actEligible))throw Error('invalid council binding');
  const view=registry.snapshot(['dl-members','dl-heartbeats','dl-proposals']), peers=[], ballots=[], errors=[];
  for(const memberId of view.list('dl-members').filter(x=>id.test(x))){
    try {
      const row=view.get('dl-members',memberId);const m=crypto.member(row.data,trust,memberId);
      const beat=view.get('dl-heartbeats',memberId);if(!beat)continue;
      const h=crypto.check(beat.data,m.devicePub,'heartbeat');if(m.node!==memberId||h.node!==memberId||
        h.hostname?.toUpperCase()!==m.hostname?.toUpperCase()||!fresh(h.updatedAt,clock(),120000)||h.updatedAt<m.issued||
        !Array.isArray(m.capabilities)||m.status==='revoked')throw Error('unverified or stale heartbeat');
      const host=m.hostname.toUpperCase(),scout=m.capabilities.includes('scout');
      const protectedHost=/^PERSONAL-WORKSTATION|^PERSONAL-LAPTOP/i.test(host);
      peers.push({id:memberId,host,verified:true,active:true,scout,leadEligible:!protectedHost&&scout&&base.actEligible.includes(memberId),rank:base.actEligible.indexOf(memberId),at:h.updatedAt});
      const r=view.get('dl-proposals',BALLOT+memberId); if(!r||protectedHost||!scout)continue;
      const b=validateBallot(crypto.check(r.data,m.devicePub,'version-ballot'),base,clock());
      if(b.node!==memberId||b.at<m.issued)throw Error('ballot identity mismatch');
      ballots.push({...b,verified:true});
    }catch(e){errors.push({node:memberId,reason:String(e.message).slice(0,140)});}
  }
  return {peers,ballots,errors};
}
function makeBallot({node,base,choices,at=Date.now()},now=Date.now()){
  const order=choices.map(x=>x.version),reasons=Object.fromEntries(choices.map(x=>[x.version,x.reason]));
  return validateBallot({kind:'version-ballot',node,head:base.head,roadmapHash:base.roadmapHash,epoch:base.epoch,at,order,reasons},base,now);
}
function readDirector({registry,crypto,trust},expected,now=Date.now()){
  const r=registry.get('dl-proposals',DIRECTOR);if(!r)return null;
  const h=crypto.check(r.data,trust.publicKey,'director-lease');
  if(!exact(h,['kind','director','host','at','sequence','caughtUp','ledgerDigest'])||h.director!==expected||
   !take(h.host,80)||!Number.isSafeInteger(h.at)||h.at>now||!Number.isSafeInteger(h.sequence)||h.sequence<1||
   typeof h.caughtUp!=='boolean'||!sig.test(h.ledgerDigest))throw Error('director lease mismatch');
  return {verified:true,id:h.director,host:h.host,at:h.at,caughtUp:h.caughtUp,ledgerDigest:h.ledgerDigest};
}
const namespaceIsControl=(key)=>key===GLOBAL||key===DIRECTOR||key.startsWith(BALLOT);
const roadmapHash=x=>digest(x);
module.exports={verifyCouncil,makeBallot,readDirector,namespaceIsControl,roadmapHash, GLOBAL,DIRECTOR,BALLOT};

