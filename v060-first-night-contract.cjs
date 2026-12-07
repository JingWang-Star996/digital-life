'use strict';
const assert=require('node:assert/strict');
const commit=/^[a-f0-9]{40}$/, hash=/^[a-f0-9]{64}$/;
const v='v0.6.0', stageIds=['v060-tools','v060-shelter','v060-save'];
const contract=Object.freeze({
  version:v,dependencies:['v0.5.0'],minIndependentRuns:2,
  diagnosticPreset:'survival-precheck-only',
  contentPreset:'first-night-public-controls',
  stages:[
    {id:stageIds[0],dependsOn:[],goal:'Spawn → logs → crafting table → wooden pick → stone → stone pick',required:['spawn-survival','log-gain','workbench-crafted','tool-wood','stone-gain','tool-stone'],negative:['wrong-tool-no-stone','recipe-charges-materials']},
    {id:stageIds[1],dependsOn:[stageIds[0]],goal:'Earn blocks, enclose shelter, night danger, survive to dawn',required:['shelter-enclosed','night-under-pressure','dawn-alive'],negative:['empty-placement-rejected','placement-charges-materials']},
    {id:stageIds[2],dependsOn:stageIds.slice(0,2),goal:'Reload same-slot survival save on exact package',required:['old-state-written','same-origin-reload','shelter-persisted','inventory-persisted','world-time-persisted'],negative:['no-cheat-no-skip']},
  ],
});
const phaseList=contract.stages.flatMap(x=>x.required);
function evaluate(candidate,runs){
 const good=[],bad=[];
 if(!candidate||candidate.version!==v||!commit.test(candidate.commit)||!hash.test(candidate.packageSha)||!candidate.buildId||!candidate.builderHost)
   return {ok:false,good,bad:['candidate-not-frozen']};
 const hostSet=new Set(),seeds=new Set();
 for(const r of runs||[]){
  try{
   assert(r?.verified&&r.version===v&&r.commit===candidate.commit&&r.packageSha===candidate.packageSha&&r.buildId===candidate.buildId,'stale-build');
   const host=String(r.host||'').trim().toUpperCase();assert(host&&!/^PERSONAL-WORKSTATION|^PERSONAL-LAPTOP/.test(host)&&host!==candidate.builderHost.toUpperCase()&&!hostSet.has(host),'not-independent');
   assert(Number.isInteger(r.seed)&&!seeds.has(r.seed)&&r.mode==='survival'&&r.preset===contract.contentPreset&&r.nativeControls===true&&!r.debugWrites,'not-real-survival');
   assert(Array.isArray(r.events)&&r.events.length===phaseList.length,'missing-event');
   let seen=-1;for(let i=0;i<phaseList.length;i++){const e=r.events[i];assert(e.id===phaseList[i]&&Number.isFinite(e.at)&&e.at>seen&&e.pass===true,'wrong-route-or-order');seen=e.at;}
   for(const {negative} of contract.stages)for(const test of negative)assert(r.negative?.[test]===true,'negative-case-missing');
   const a=r.savedBefore,b=r.loadedAfter;assert(a&&b&&a.slot&&a.slot===b.slot&&a.seed===r.seed&&b.seed===r.seed&&a.positionHash===b.positionHash&&a.blockDiffHash===b.blockDiffHash&&
     a.inventoryHash===b.inventoryHash&&[a.positionHash,a.blockDiffHash,a.inventoryHash].every(x=>hash.test(x))&&a.worldDay===b.worldDay&&Number.isFinite(a.dayTime)&&Number.isFinite(b.dayTime)&&Math.abs(a.dayTime-b.dayTime)<0.03,'save-did-not-round-trip');
   assert(hash.test(r.recordingSha||'')&&Array.isArray(r.screenshotShas)&&r.screenshotShas.length>=3&&r.screenshotShas.every(x=>hash.test(x)),'missing-play-evidence');
   hostSet.add(host);seeds.add(r.seed);good.push(host);
  }catch(e){bad.push({host:r?.host||null,reason:e.message});}
 }
 return {ok:good.length>=contract.minIndependentRuns,good,bad};
}
module.exports={contract,evaluate};
