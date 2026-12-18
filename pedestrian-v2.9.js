/* HYDRO pedestrian model. All times are simulated seconds. */
(function(root){
'use strict';
const STEP=5, SPEED=1.25;
function seeded(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^a>>>15,1|a);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296}}
function poisson(mean,rng){if(mean<=0)return 0;const l=Math.exp(-mean);let p=1,k=0;do{k++;p*=rng()}while(p>l);return k-1;}
function makeModel(g,options={}){
 const target=options.target||'n22',cap=Math.max(1,options.capacity||5),ids=Object.keys(g.nodes);
 const origins=g.blocks.map((b,i)=>{
  const p=b.corners.map(c=>g.nodes[c]),x=p.reduce((s,n)=>s+n.x,0)/p.length,y=p.reduce((s,n)=>s+n.y,0)/p.length;
  const origin=p.filter(n=>n.id!==target).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y)||a.id.localeCompare(b.id))[0].id;
  return {id:'B'+String(i+1).padStart(2,'0'),origin,x,y};
 });
 const edgeMap=Object.fromEntries(g.edges.map(e=>[e.id,e]));
 const capOf=e=>cap*(e.arterial?2:1), closed=(e,states)=>['closed','unknown'].includes(g.edgeState(e,states)),
 walk=(e,states)=>e.length/SPEED*(g.edgeState(e,states)==='caution'?2:1),
 blocked=(id,states)=>{const i=g.stations.findIndex(s=>s.id===id);return i>=0&&['closed','unknown'].includes(states[i]||'unknown')};
 function shortest(from,to,states,queues=null,reserved={}){
  if(!g.nodes[from]||!g.nodes[to]||blocked(from,states)||blocked(to,states))return null;
  const d={[from]:0},prev={},left=new Set(ids);while(left.size){
   let u=null;for(const id of left)if(d[id]!==undefined&&(u===null||d[id]<d[u]))u=id;if(u===null)break;
   left.delete(u);if(u===to)break;
   for(const e of g.adj[u]){const v=e.a===u?e.b:e.a;if(!left.has(v)||closed(e,states)||blocked(v,states))continue;
    const q=queues?(queues[e.id]?.length||0)+(reserved[e.id]||0):0;
    const cost=d[u]+walk(e,states)+Math.floor(q/capOf(e))*STEP;
    if(d[v]===undefined||cost<d[v]){d[v]=cost;prev[v]={u,e};}
   }
  }
  if(d[to]===undefined)return null;
  const path=[];for(let n=to;n!==from;){const p=prev[n];path.unshift(p.e);n=p.u;}
  const distance=path.reduce((s,e)=>s+e.length,0),walking=path.reduce((s,e)=>s+walk(e,states),0);
  return {path,distance,walking,waiting:d[to]-walking,seconds:d[to],minutes:Math.ceil(d[to]/60),cost:d[to],cautionDistance:path.filter(e=>g.edgeState(e,states)==='caution').reduce((s,e)=>s+e.length,0),assumedDistance:path.filter(e=>g.edgeState(e,states)==='assumed').reduce((s,e)=>s+e.length,0)};
 }
 function world(mixed){return {mixed,time:0,queues:Object.fromEntries(g.edges.map(e=>[e.id,[]])),transit:[],holding:[],arrived:0,spawned:0,peak:0,peakRoad:0,walked:0,completedDistance:0,waited:0,lastArrival:0,passed:{},byBlock:origins.map(()=>({spawned:0,arrived:0})),serial:0};}
 const baseline=world(false),adaptive=world(true),rng=seeded(options.seed??42);
 const duration=(options.duration??60),burstStart=options.burstStart??20,burstLength=options.burstLength??15,burstFactor=options.burstFactor??3;
 const means=origins.map((_,i)=>Math.max(0,Math.min(30,Number(options.means?.[i]??2)||0)));
 let manual=[],lastStates=['unknown','unknown','unknown','unknown'];
 function person(w,origin,block,forced=null){w.spawned++;if(block!==null)w.byBlock[block].spawned++;return {id:++w.serial,node:origin,block,dist:0,forced,joined:0}}
 function finish(w,p,time){w.arrived++;w.lastArrival=Math.max(w.lastArrival,time);w.completedDistance+=p.dist;if(p.block!==null)w.byBlock[p.block].arrived++}
 function batch(w,events){for(const ev of events)for(let k=0;k<ev.count;k++)w.holding.push(person(w,ev.origin,ev.block,ev.forced));}
 function forecast(w,states){
  const out={};if(!w.mixed)return out;
  const people=[...w.transit.map(t=>t.p),...Object.values(w.queues).flat()];
  for(const p of people)if(p.plan?.every(e=>!closed(e,states)))for(const e of p.plan)out[e.id]=(out[e.id]||0)+1;
  return out;
 }
 function tickWorld(w,events,states){
  const t=w.time;
  // Arrivals are processed at the start of each five-second tick.
  const traveling=[];for(const trip of w.transit){
   if(trip.end<=t){const p=trip.p;p.node=trip.to;p.dist+=trip.edge.length;w.walked+=trip.edge.length;if(p.node===target)finish(w,p,trip.end);else w.holding.push(p)}
   else traveling.push(trip);
  }w.transit=traveling;
  // Closed/unknown entrances must not admit anyone. Already walking finish
  // their current segment; this is an explicit simplified model assumption.
  for(const e of g.edges)if(closed(e,states)){for(const p of w.queues[e.id]){w.waited+=t-p.joined;w.holding.push(p)}w.queues[e.id]=[];}
  batch(w,events);
  const pending=w.holding;w.holding=[];const reserved=forecast(w,states),cache={};
  for(const p of pending){
   if(p.node===target&&!blocked(target,states)){finish(w,p,t);continue}
   let path;
   if(p.forced){const e=edgeMap[p.forced];if(e&&!closed(e,states)&&!blocked(p.node,states)&&!blocked(e.a===p.node?e.b:e.a,states))path=[e];p.forced=null;}
   else if(w.mixed)path=shortest(p.node,target,states,w.queues,reserved)?.path;
   else {if(!(p.node in cache))cache[p.node]=shortest(p.node,target,states);path=cache[p.node]?.path;}
   if(!path?.length){w.holding.push(p);continue}
   const e=path[0];p.joined=t;p.plan=w.mixed?path.slice(1):[];w.queues[e.id].push(p);
   if(w.mixed)for(const future of path.slice(1))reserved[future.id]=(reserved[future.id]||0)+1;
  }
  // Shared FIFO capacity across both directions.
  for(const e of g.edges){
   if(closed(e,states))continue;
   const q=w.queues[e.id],admitted=q.splice(0,capOf(e));
   for(const p of admitted){
    w.waited+=t-p.joined;const to=e.a===p.node?e.b:e.a;
    w.transit.push({p,to,edge:e,start:t,end:t+Math.ceil(walk(e,states)/STEP)*STEP});
    w.passed[e.id]=(w.passed[e.id]||0)+1;
   }
  }
  let waiting=0;for(const q of Object.values(w.queues)){waiting+=q.length;w.peakRoad=Math.max(w.peakRoad,q.length)}
  w.peak=Math.max(w.peak,waiting);w.time+=STEP;
 }
 function step(states){
  lastStates=states.slice();const t=baseline.time,events=manual;manual=[];
  if(t<duration){const mult=t>=burstStart&&t<burstStart+burstLength?burstFactor:1;
   origins.forEach((b,i)=>{const count=poisson(means[i]*mult,rng);if(count)events.push({origin:b.origin,block:i,count})});}
  tickWorld(baseline,events,states);tickWorld(adaptive,events,states);
 }
 function injectBlock(i,count=5){if(!origins[i])return;manual.push({origin:origins[i].origin,block:i,count})}
 function injectRoad(id,count=5,states=lastStates){const e=edgeMap[id];if(!e||closed(e,states))return false;
  const da=shortest(e.a,target,states)?.seconds??Infinity,db=shortest(e.b,target,states)?.seconds??Infinity;
  manual.push({origin:da>=db?e.a:e.b,block:null,count,forced:id});return true}
 function metrics(w,states=lastStates){
  const queue=Object.values(w.queues).reduce((s,q)=>s+q.length,0);
  const cut=origins.filter(b=>!shortest(b.origin,target,states)).length;
  return {spawned:w.spawned,arrived:w.arrived,queue,transit:w.transit.length,holding:w.holding.length,peak:w.peak,peakRoad:w.peakRoad,cut,walked:w.walked,avgDistance:w.arrived?w.completedDistance/w.arrived:null,complete:w.time>=duration&&w.spawned===w.arrived&&manual.length===0,time:w.time,lastArrival:w.lastArrival,waited:w.waited+Object.values(w.queues).reduce((a,q)=>a+q.reduce((s,p)=>s+w.time-p.joined,0),0)};
 }
 return {origins,baseline,adaptive,step,injectBlock,injectRoad,metrics,shortest,forecast,capOf,target,duration,means,hasManual:()=>manual.length>0,closed};
}
const api={makeModel,seeded,poisson,STEP,SPEED};if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(!root.document)return;
root.HydroPedestrian=api;
})(typeof window!=='undefined'?window:globalThis);
