'use strict';
const {decide,LEASE_MS}=require('./version-cycle.cjs');
function simulate(){
 const now=1700000000000;
 const state={sourcesHealthy:true,main:{id:'director',host:'MAIN',verified:true,at:now-LEASE_MS-1},leadership:{epoch:4},
 peers:[{id:'lab-a',host:'LAB-A',verified:true,active:true,leadEligible:true,scout:true,at:now-20,rank:1}]};
 return {mode:'offline-simulation',checks:[{name:'Authority unavailable',result:decide({...state,sourcesHealthy:false},now)},{name:'Director absent',result:decide(state,now)}]};
}
if(require.main===module)console.log(JSON.stringify(simulate(),null,2));
module.exports={simulate};