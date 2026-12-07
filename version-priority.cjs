'use strict';
const ID='player-progress/v1';
const weights={playable:30,row:25,unblocks:20,durability:15,attention:10};
const sampleKinds=new Set(['official-behavior','official-release','community-reuse','expressed-interest','local-repro']);
const text=s=>typeof s==='string'&&s.trim().length>5;
const stamp=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'');
function assess(item,set){
 const p=item?.playerProgress;
 if(!p)return {eligible:false,reason:'missing-player-progress'};
 if(p.lane==='repair'){
  const expected=new Set(['launch-blocker','save-loss','existing-route-broken','data-safety']);
  const e=set[p.reproduction];
  return expected.has(p.severity)&&e?.kind==='local-repro'&&text(p.regression)&&text(p.restored)
   ?{eligible:false,repair:true,reason:'separate-repair-lane'}:{eligible:false,reason:'repair-not-proven'};
 }
 if(p.lane!=='play'||!text(p.input)||!text(p.visible)||!text(p.endpoint)||!text(p.proof))return {eligible:false,reason:'missing-native-action-visible-result-or-proof'};
 const support=Array.isArray(p.refs)?[...new Set(p.refs)].map(k=>set[k]):[];
 if(!support.length||support.some(e=>!e||!sampleKinds.has(e.kind)||!text(e.source)||!stamp(e.date)||!text(e.observation)))return {eligible:false,reason:'evidence-missing'};
 const values=p.ratings;
 if(!values||Object.keys(values).length!==5||Object.keys(weights).some(k=>!Number.isInteger(values[k])||values[k]<0||values[k]>5))return {eligible:false,reason:'bad-rating'};
 if(values.playable<3||values.row<3)return {eligible:false,reason:'not-a-playable-progress-slice'};
 if(values.attention>0&&!support.some(x=>x.kind==='expressed-interest'))return {eligible:false,reason:'attention-needs-player-signal'};
 if(values.durability>2){
  const years=[...new Set(support.filter(e=>['community-reuse','official-behavior','official-release'].includes(e.kind)).map(e=>Number(e.date.slice(0,4))))];
  const open=years.length>1&&Math.max(...years)-Math.min(...years)>=3&&support.some(e=>e.kind==='community-reuse');
  if(!open)return {eligible:false,reason:'durability-needs-cross-year-community-use'};
 }
 if(values.unblocks>0&&(!Array.isArray(p.unlocks)||!p.unlocks.length||p.unlocks.some(x=>!text(x))))return {eligible:false,reason:'missing-named-dependencies'};
 return {eligible:true,priority:Object.entries(weights).reduce((sum,[k,w])=>sum+w*values[k]/5,0),ratings:{...values},evidence:p.refs};
}
module.exports={ID,weights,assess};
