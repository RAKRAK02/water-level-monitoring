/* HYDRO: one origin, one destination, reproducible pedestrian simulation. */
(function(root){
'use strict';
const STEP=5,SPEED=1.25;
function seeded(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^a>>>15,1|a);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296}}
function poisson(mean,rng){if(mean<=0)return 0;const l=Math.exp(-mean);let p=1,k=0;do{k++;p*=rng()}while(p>l);return k-1}
function makeModel(g,options={}){
 const source=options.source||'n40',target=options.target||'n22',cap=Math.max(1,Math.floor(options.capacity||5)),ids=Object.keys(g.nodes);
 if(!g.nodes[source]||!g.nodes[target])throw Error('Invalid origin or destination');
 const capOf=e=>cap*(e.arterial?2:1),blocked=(id,states)=>{const i=g.stations.findIndex(s=>s.id===id);return i>=0&&['closed','unknown'].includes(states[i]||'unknown')};
 const closed=(e,states)=>['closed','unknown'].includes(g.edgeState(e,states))||blocked(e.a,states)||blocked(e.b,states);
 const walk=(e,states)=>Math.ceil(e.length/SPEED*(g.edgeState(e,states)==='caution'?2:1)/STEP)*STEP;
 const delay=(n,e)=>Math.floor(Math.max(0,n)/capOf(e))*STEP;
 function shortest(from,to,states,queues=null,reserved={},avoid=null,rank=null){
  if(!g.nodes[from]||!g.nodes[to]||blocked(from,states)||blocked(to,states))return null;
  const d={[from]:0},prev={},left=new Set(ids);
  while(left.size){
   let u=null;for(const id of left)if(d[id]!==undefined&&(u===null||d[id]<d[u]))u=id;if(u===null)break;
   left.delete(u);if(u===to)break;
   for(const e of g.adj[u]){
    const v=e.a===u?e.b:e.a;if(!left.has(v)||closed(e,states)||(v!==to&&avoid?.has(v)))continue;
    const q=queues?((u===from&&rank?.id===e.id?rank.position:(queues[e.id]?.length||0))+(reserved[e.id]||0)):0;
    const cost=d[u]+walk(e,states)+delay(q,e);
    if(d[v]===undefined||cost<d[v]){d[v]=cost;prev[v]={u,e}}
   }
  }
  if(d[to]===undefined)return null;
  const path=[];for(let n=to;n!==from;){const p=prev[n];path.unshift(p.e);n=p.u}
  const distance=path.reduce((s,e)=>s+e.length,0),walking=path.reduce((s,e)=>s+walk(e,states),0);
  return {path,distance,walking,waiting:d[to]-walking,seconds:d[to],minutes:Math.ceil(d[to]/60),cost:d[to],cautionDistance:path.filter(e=>g.edgeState(e,states)==='caution').reduce((s,e)=>s+e.length,0),assumedDistance:path.filter(e=>g.edgeState(e,states)==='assumed').reduce((s,e)=>s+e.length,0)};
 }
 function world(mixed){return {mixed,time:0,queues:Object.fromEntries(g.edges.map(e=>[e.id,[]])),transit:[],holding:[],arrived:0,spawned:0,random:0,manual:0,peak:0,peakRoad:0,walked:0,completedDistance:0,waited:0,lastArrival:0,passed:{},serial:0,rerouted:0,detours:0}}
 const baseline=world(false),adaptive=world(true),rng=seeded(options.seed??42);
 const duration=options.duration??60,burstStart=options.burstStart??20,burstLength=options.burstLength??15,burstFactor=options.burstFactor??2,mean=Math.max(0,Math.min(100,Number(options.mean??16)||0));
 let lastStates=['unknown','unknown','unknown','unknown'];
 function spawn(w,count,manual=false){
  w.spawned+=count;if(manual)w.manual+=count;else w.random+=count;
  for(let k=0;k<count;k++)w.holding.push({id:++w.serial,node:source,origin:source,dist:0,joined:w.time,plan:[],visited:new Set(),diverted:false});
 }
 function finish(w,p,t){w.arrived++;w.lastArrival=Math.max(w.lastArrival,t);w.completedDistance+=p.dist}
 function forecast(w,states){
  const out={};if(!w.mixed)return out;
  for(const p of [...w.transit.map(t=>t.p),...Object.values(w.queues).flat()]){
   if(p.plan?.every(e=>!closed(e,states)))for(const e of p.plan)out[e.id]=(out[e.id]||0)+1;
  }return out;
 }
 function changePlan(p,path,reserved,sign){for(const e of path)reserved[e.id]=Math.max(0,(reserved[e.id]||0)+sign)}
 function recommend(w,p,states,reserved,rank=null){
  const q=w.mixed?w.queues:null;
  return shortest(p.node,target,states,q,reserved,p.visited,rank)||shortest(p.node,target,states,q,reserved,null,rank);
 }
 function markDetour(w,p,next,states){
  if(!w.mixed||p.diverted)return;const direct=shortest(p.node,target,states,null,{},p.visited)||shortest(p.node,target,states);
  if(direct?.path[0]&&next.id!==direct.path[0].id){p.diverted=true;w.detours++}
 }
 function tickWorld(w,count,states){
  const t=w.time,traveling=[];
  for(const trip of w.transit){
   if(trip.end<=t){const p=trip.p;p.visited.add(p.node);p.node=trip.to;p.dist+=trip.edge.length;w.walked+=trip.edge.length;if(p.node===target&&!blocked(target,states))finish(w,p,trip.end);else w.holding.push(p)}
   else traveling.push(trip);
  }w.transit=traveling;
  // A road that becomes closed or unknown admits nobody new.
  for(const e of g.edges)if(closed(e,states)){for(const p of w.queues[e.id]){w.waited+=t-p.joined;p.plan=[];w.holding.push(p)}w.queues[e.id]=[]}
  if(count)spawn(w,count);
  const pending=w.holding;w.holding=[];const reserved=forecast(w,states),cache={};
  // People already queued may change to another outgoing road after waiting.
  // Keep their FIFO rank if staying. A 15 s improvement avoids oscillation.
  if(w.mixed&&t%15===0){
   const candidates=g.edges.flatMap(e=>w.queues[e.id].map(p=>({e,p})));
   const moved=new Set();
   for(const {e,p} of candidates){
    const q=w.queues[e.id],position=q.indexOf(p);if(position<0||moved.has(p)||t-p.joined<15)continue;
    const oldPlan=p.plan?.every(x=>!closed(x,states))?p.plan:[];
    changePlan(p,oldPlan,reserved,-1);
    const rank={id:e.id,position},next=recommend(w,p,states,reserved,rank);
    const other=e.a===p.node?e.b:e.a,avoid=new Set(p.visited);avoid.add(p.node);
    const tail=shortest(other,target,states,w.queues,reserved,avoid)||shortest(other,target,states,w.queues,reserved);
    const stay=tail?walk(e,states)+delay(position+(reserved[e.id]||0),e)+tail.seconds:Infinity;
    if(next?.path.length&&next.path[0].id!==e.id&&next.seconds+15<stay){
     q.splice(position,1);w.waited+=t-p.joined;p.joined=t;p.plan=next.path.slice(1);w.queues[next.path[0].id].push(p);changePlan(p,p.plan,reserved,1);w.rerouted++;markDetour(w,p,next.path[0],states);moved.add(p);
    }else if(tail){p.plan=tail.path;changePlan(p,p.plan,reserved,1)}else{p.plan=oldPlan;changePlan(p,p.plan,reserved,1)}
   }
  }
  for(const p of pending){
   if(p.node===target&&!blocked(target,states)){finish(w,p,t);continue}
   let r;
   if(w.mixed)r=recommend(w,p,states,reserved);
   else{if(!(p.node in cache))cache[p.node]=shortest(p.node,target,states);r=cache[p.node]}
   if(!r?.path.length){p.plan=[];w.holding.push(p);continue}
   const e=r.path[0];p.joined=t;p.plan=w.mixed?r.path.slice(1):[];w.queues[e.id].push(p);
   if(w.mixed){markDetour(w,p,e,states);changePlan(p,p.plan,reserved,1)}
  }
  for(const e of g.edges){
   if(closed(e,states))continue;
   const admitted=w.queues[e.id].splice(0,capOf(e));
   for(const p of admitted){
    w.waited+=t-p.joined;const to=e.a===p.node?e.b:e.a;
    w.transit.push({p,to,edge:e,start:t,end:t+walk(e,states)});w.passed[e.id]=(w.passed[e.id]||0)+1;
   }
  }
  let waiting=0;for(const q of Object.values(w.queues)){waiting+=q.length;w.peakRoad=Math.max(w.peakRoad,q.length)}
  w.peak=Math.max(w.peak,waiting);w.time+=STEP;
 }
 function step(states){
  lastStates=states.slice();if(source===target)return;
  const t=baseline.time,count=t<duration?poisson(mean*(t>=burstStart&&t<burstStart+burstLength?burstFactor:1),rng):0;
  tickWorld(baseline,count,states);tickWorld(adaptive,count,states);
 }
 // Manual arrivals are added immediately at the one source, never to a road.
 function inject(count=5){
  count=Math.max(0,Math.min(500,Math.floor(Number(count)||0)));if(source===target||!count)return 0;
  spawn(baseline,count,true);spawn(adaptive,count,true);return count;
 }
 function metrics(w,states=lastStates){
  const queue=Object.values(w.queues).reduce((s,q)=>s+q.length,0),cut=!shortest(source,target,states);
  return {spawned:w.spawned,random:w.random,manual:w.manual,arrived:w.arrived,queue,transit:w.transit.length,holding:w.holding.length,peak:w.peak,peakRoad:w.peakRoad,cut,walked:w.walked,avgDistance:w.arrived?w.completedDistance/w.arrived:null,complete:w.time>=duration&&w.spawned===w.arrived,time:w.time,lastArrival:w.lastArrival,waited:w.waited+Object.values(w.queues).reduce((a,q)=>a+q.reduce((s,p)=>s+w.time-p.joined,0),0),rerouted:w.rerouted,detours:w.detours};
 }
 return {source,target,baseline,adaptive,step,inject,metrics,shortest,forecast,capOf,duration,mean,closed};
}
const api={makeModel,seeded,poisson,STEP,SPEED};if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(root.document)root.HydroPedestrian=api;
})(typeof window!=='undefined'?window:globalThis);
