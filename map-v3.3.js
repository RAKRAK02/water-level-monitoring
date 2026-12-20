/* Fictional district graph. Road network traced from the design sketch. */
(function(root){
'use strict';
const stations=[{id:'n11',name:'서온광장',area:'서북 생활권',pin:'A0',closedMax:350},{id:'n31',name:'해온시장',area:'동북 상업권',pin:'A1',closedMax:330},{id:'n13',name:'푸른공원',area:'서남 녹지권',pin:'A2',closedMax:330},{id:'n33',name:'물빛교차로',area:'동남 주거권',pin:'A4',closedMax:350}];
const hubs=[{id:'n00',name:'서북 진입로'},{id:'n40',name:'동북 진입로'},{id:'n22',name:'중앙 대피광장'},{id:'n04',name:'서남 진입로'},{id:'n44',name:'동남 진입로'}];
const edgeId=(a,b)=>[a,b].sort().join('-');
// Street intersections and block corners share a single geometric network.
// The original 25 intersections and two new cross streets follow the supplied sketches.
const sketch=[
 [[49,515],[410,456],[630,426],[804,414],[1182,370]],
 [[56,836],[280,787],[623,736],[803,643],[1147,484]],
 [[64,970],[188,952],[625,888],[803,870],[1078,837]],
 [[102,1312],[317,1228],[623,1225],[905,1200],[1054,1194]],
 [[114,1398],[330,1377],[620,1337],[941,1310],[1054,1275]]
];
// Uniform scaling preserves the sketch's angles and proportions.
const layout=sketch.map(row=>row.map(([x,y])=>[90+(x-49)*.74,32+(y-370)*.74]));
const NX=1,NY=1,GX=4,GY=4;
const METRES_PER_UNIT=3,WALK_METRES_PER_MINUTE=75;
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
function gridPoint(i,j){
 const x=Math.min(3,Math.floor(i/NX)),y=Math.min(3,Math.floor(j/NY));
 const u=i/NX-x,v=j/NY-y;
 return lerp(lerp(layout[y][x],layout[y][x+1],u),lerp(layout[y+1][x],layout[y+1][x+1],u),v);
}
function gridId(i,j){return i%NX===0&&j%NY===0?'n'+i/NX+j/NY:'g'+i+'_'+j}
const nodes={},edges=[],blocks=[],adj={};
for(let j=0;j<=GY;j++)for(let i=0;i<=GX;i++){
 const [x,y]=gridPoint(i,j),id=gridId(i,j);
 nodes[id]={id,x,y,i,j};adj[id]=[];
}
// Sensors measure the intersection node, not a radius of nearby roads.
// Only a segment that actually touches a station can inherit a routing cost.
function sensorsFor(a,b){
 return stations.flatMap((s,k)=>s.id===a||s.id===b?[k]:[]);
}
function addStreet(i,j,u,v){
 const a=gridId(i,j),b=gridId(u,v),horizontal=j===v;
 const major=horizontal?j%NY===0:i%NX===0;
 const arterial=horizontal?j===2*NY:[NX,2*NX,3*NX].includes(i);
 const p=nodes[a],q=nodes[b];
 const e={id:edgeId(a,b),way:'W'+String(edges.length+1).padStart(2,'0'),a,b,major,arterial:major&&arterial,sensors:sensorsFor(a,b),length:Math.round(Math.hypot(p.x-q.x,p.y-q.y)*METRES_PER_UNIT)};
 edges.push(e);adj[a].push(e);adj[b].push(e)
}
for(let j=0;j<=GY;j++)for(let i=0;i<=GX;i++){
 if(i<GX)addStreet(i,j,i+1,j);
 if(j<GY)addStreet(i,j,i,j+1);
 if(i<GX&&j<GY)blocks.push({i,j,corners:[gridId(i,j),gridId(i+1,j),gridId(i+1,j+1),gridId(i,j+1)]});
}
// Two additions from the updated sketch. Positions are fractions of the
// existing road centre lines, so both ends meet the actual network exactly.
let nextWay=edges.length+1;
function newWay(){return 'W'+String(nextWay++).padStart(2,'0')}
function attachEdge(a,b,properties){
 const A=nodes[a],B=nodes[b];
 const e={...properties,id:edgeId(a,b),a,b,sensors:sensorsFor(a,b),length:Math.round(Math.hypot(A.x-B.x,A.y-B.y)*METRES_PER_UNIT)};
 edges.push(e);adj[a].push(e);adj[b].push(e);return e;
}
function splitStreet(a,b,id,t){
 const index=edges.findIndex(e=>e.id===edgeId(a,b)),old=edges[index],A=nodes[a],B=nodes[b];
 if(!old||nodes[id])throw Error('Invalid junction '+id);
 const [x,y]=lerp([A.x,A.y],[B.x,B.y],t);
 nodes[id]={id,x,y,i:A.i+(B.i-A.i)*t,j:A.j+(B.j-A.j)*t};adj[id]=[];
 edges.splice(index,1);adj[a]=adj[a].filter(e=>e!==old);adj[b]=adj[b].filter(e=>e!==old);
 // Recompute endpoint sensors for each split section.
 const props={major:old.major,arterial:old.arterial};
 attachEdge(a,id,{...props,way:old.way});
 attachEdge(id,b,{...props,way:newWay()});
 for(const block of blocks){
  const c=block.corners;
  for(let k=0;k<c.length;k++){
   if(edgeId(c[k],c[(k+1)%c.length])===old.id){c.splice(k+1,0,id);break}
  }
 }
}
function addConnector(i,j,top,bottom,t,u){
 const a=gridId(i,j),b=gridId(i+1,j),c=gridId(i,j+1),d=gridId(i+1,j+1);
 splitStreet(a,b,top,t);splitStreet(c,d,bottom,u);
 attachEdge(top,bottom,{way:newWay(),major:true,arterial:false});
 // Divide the matching land block by the new street; adjoining polygons
 // have already received the new vertices during street subdivision.
 const k=blocks.findIndex(p=>p.i===i&&p.j===j);
 blocks.splice(k,1,{i,j,corners:[a,top,bottom,c]},{i,j,corners:[top,b,d,bottom]});
}
addConnector(1,1,'westTop','westBottom',.50,.76);
addConnector(3,1,'eastTop','eastBottom',.55,.44);
// The new connector roads, like all roads not touching a sensor intersection,
// have no sensor assignment and are unaffected by nearby sensor state.
const labels={normal:'정상',caution:'주의',closed:'통제',unknown:'미확인',assumed:'비관측'};
const severity={normal:0,caution:1,unknown:2,closed:3};
// Station-specific ADC closure thresholds; caution ceiling is shared.
function classify(v,i){const station=stations[i];return !station||!Number.isInteger(v)||v<0||v>1023?'unknown':v<=station.closedMax?'closed':v<=700?'caution':'normal';}
function edgeState(edge,states){return edge.sensors.length?edge.sensors.map(i=>states[i]||'unknown').reduce((a,b)=>severity[b]>severity[a]?b:a,'normal'):'assumed';}
// Caution is excluded in normal-only mode, and traversable without an
// artificial flood penalty in caution-allowed mode. Unknown/closed always excluded.
function stateBlocked(state,policy='allow'){return state==='closed'||state==='unknown'||(policy==='normal'&&state==='caution')}
function nodeBlocked(id,states,policy='allow'){const i=stations.findIndex(s=>s.id===id);return i>=0&&stateBlocked(states[i]||'unknown',policy)}
function edgeBlocked(edge,states,policy='allow'){return stateBlocked(edgeState(edge,states),policy)}
// Dijkstra: shortest actual length, ties prefer less caution distance.
function findRoute(from,to,states,policy='allow'){
 if(!nodes[from]||!nodes[to]||nodeBlocked(from,states,policy)||nodeBlocked(to,states,policy))return null;
 const costs={},prev={},remaining=new Set(Object.keys(nodes));costs[from]=[0,0];
 const less=(a,b)=>a[1]<b[1]||(a[1]===b[1]&&a[0]<b[0]);
 while(remaining.size){let u=null;for(const id of remaining)if(costs[id]&&(!u||less(costs[id],costs[u])))u=id;if(!u)break;remaining.delete(u);if(u===to)break;
  for(const e of adj[u]){const v=e.a===u?e.b:e.a;if(!v||!remaining.has(v)||edgeBlocked(e,states,policy))continue;const state=edgeState(e,states);const next=[costs[u][0]+(state==='caution'?e.length:0),costs[u][1]+e.length];if(!costs[v]||less(next,costs[v])){costs[v]=next;prev[v]={u,e};}}
 }
 if(!costs[to])return null;const path=[];for(let u=to;u!==from;){if(!prev[u])return null;path.unshift(prev[u].e);u=prev[u].u;}
 return {path,distance:costs[to][1],cautionDistance:costs[to][0],cost:costs[to][1],minutes:Math.ceil(costs[to][1]/WALK_METRES_PER_MINUTE),assumedDistance:path.filter(e=>edgeState(e,states)==='assumed').reduce((sum,e)=>sum+e.length,0)};
}
const api={classify,edgeState,stateBlocked,nodeBlocked,edgeBlocked,findRoute,stations,hubs,nodes,edges,blocks,adj,gridId};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(!root.document)return;
const $=id=>document.getElementById(id);if(!$('viewport'))return;
const viewport=$('viewport'), bg=$('baseMap'), top=$('wayMap');
const colors={normal:'#009879',caution:'#f49a13',closed:'#e63e4e',unknown:'#7a899d'};
const S=(id)=>stations.findIndex(s=>s.id===id);
let W,H,D,scale,cx,cy,ox,oy,home,live={},demo=false,values=[858,700,903,350],states=[],route,signature='',resizePending=false;
const point=id=>[nodes[id].x,nodes[id].y],xy=([x,y])=>[ox+(x-cx)*scale,oy+(y-cy)*scale];
const small=()=>innerWidth<=940,phone=()=>innerWidth<=670;
const from=$('routeFrom'),to=$('routeTo'), ws=viewport.parentElement;
function put(t,p,str,cl){const node=document.createElement(t);if(cl)node.className=cl;if(str!==null)node.textContent=str;p.append(node);return node;}
[...hubs,...stations].forEach(s=>put('option',from,s.name).value=s.id);
[...stations,...hubs].forEach(s=>put('option',to,s.name).value=s.id);
put('option',from,'지도에서 출발점 선택…').value='pick';
let selectedFrom='n22',picking=false,customOption=null;
from.value='n22';to.value='n31';
const markers=stations.map((s,i)=>{
 const pin=put('button',$('markers'),null),row=put('button',$('stationList'),null);
 for(const item of [pin,row]){
  put('span',item,'0'+(i+1),'idx');const col=put('span',item,s.name,'name');
  put('small',col,item===pin?'':s.pin+' · 통제 ≤ '+s.closedMax);
  item.onclick=()=>{to.value=s.id;root.onPedRouteChange?.();refresh(true);if(item===row)fitRoute();};
 }
 const nums=put('span',row,null,'srow');put('b',nums,'');put('small',nums,'');
 return {pin,row};
});
function size(){
 if(!viewport.clientWidth)return;
 W=viewport.clientWidth;H=viewport.clientHeight;D=Math.min(devicePixelRatio||1,2);
 for(const c of [bg,top]){c.width=Math.round(W*D);c.height=Math.round(H*D);}
 const left=small()?0:(demo?264:W<=1150?185:216);
 const right=small()?0:ws.classList.contains('folded')?48:$('details').offsetWidth+32;
 ox=(W+left-right)/2;oy=H/2+12;
 home=Math.max(.25,Math.min((W-left-right-22)/1035,(H-40)/805));
 scale=home;cx=536;cy=405;draw();
}
function ctxt(canvas){
 const g=canvas.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);
 g.setTransform(D*scale,0,0,D*scale,D*(ox-cx*scale),D*(oy-cy*scale));
 g.lineJoin='round';g.lineCap='round';return g;
}
function path(g,pts,col,width=0,dash=[]){
 g.beginPath();for(const [x,y] of pts)g.lineTo(x,y);
 if(width){g.strokeStyle=col;g.lineWidth=width;g.setLineDash(dash);g.stroke();g.setLineDash([]);}
 else{g.closePath();g.fillStyle=col;g.fill();}
}
function dot(g,x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()}
function label(g,x,y,text,c,px=12,a=0,w=500){
 g.save();g.translate(x,y);g.rotate(a);g.font=w+' '+px/scale+'px "Malgun Gothic","Noto Sans CJK KR",sans-serif';
 g.textAlign='center';g.textBaseline='middle';g.lineWidth=3/scale;g.strokeStyle='rgba(255,255,255,.88)';g.strokeText(text,0,0);g.fillStyle=c;g.fillText(text,0,0);g.restore();
}
// Flat, building-free cartography. Every road inside the district is drawn from the routing graph.
function cartography(){
 const g=ctxt(bg),hasText=$('showText').checked;
 const bbox=[cx-ox/scale,cy-oy/scale,cx+(W-ox)/scale,cy+(H-oy)/scale];
 const visible=(x,y,m=290)=>x>bbox[0]-m&&x<bbox[2]+m&&y>bbox[1]-m&&y<bbox[3]+m;
 let seed=126;function rnd(){seed=seed*16807%2147483647;return seed/2147483647}
 function quad(pts,u,v){return lerp(lerp(pts[0],pts[1],u),lerp(pts[3],pts[2],u),v)}
 const field={};
 g.fillStyle='#e9ebe7';g.fillRect(-6000,-6000,14000,14000);
 // Deliberately quieter context outside the experimental district.
 for(let j=-10;j<=14;j++)for(let i=-19;i<=21;i++){
  const a=layout[j]?.[i];
  field[i+','+j]=a||[80+221*i+(rnd()-.5)*83,54+164*j+(rnd()-.5)*77];
 }
 const outerRoads=[];
 for(let j=-10;j<14;j++)for(let i=-19;i<21;i++){
  if(i>=0&&i<4&&j>=0&&j<4)continue;
  const p=[field[i+','+j],field[(i+1)+','+j],field[(i+1)+','+(j+1)],field[i+','+(j+1)]];
  if(!visible(...p[0]))continue;
  seed=85323+(i+20)*5147+(j+11)*617;
  path(g,p,rnd()<.22?'#e0e6d9':'#e4e6e3');
  for(let k=1;k<4;k++)path(g,[quad(p,k/4,0),quad(p,k/4,1)],'#f1f2ef',3.2);
  for(let k=1;k<3;k++)path(g,[quad(p,0,k/3),quad(p,1,k/3)],'#f1f2ef',3.2);
  outerRoads.push([p[0],p[1]],[p[0],p[3]]);
 }
 for(const p of outerRoads)path(g,p,'#f5f6f3',8);
 // Keep the stream to the east of all active streets.
 const river=y=>1009+15*Math.sin((y-60)/135)+7*Math.sin(y/69);
 const stream=[];for(let y=-4200;y<=4800;y+=12)stream.push([river(y),y]);
 // Flat green banks and pale blue water, as in the reference figure.
 for(const [w,c] of [[108,'#d4e3c5'],[87,'#f8faf5'],[77,'#b4d8e5']])path(g,stream,c,w);
 // Closed polygon follows the actual outer network boundary.
 const boundary=[];
 for(let i=0;i<=GX;i++)boundary.push(point(gridId(i,0)));
 for(let j=1;j<=GY;j++)boundary.push(point(gridId(GX,j)));
 for(let i=GX-1;i>=0;i--)boundary.push(point(gridId(i,GY)));
 for(let j=GY-1;j>0;j--)boundary.push(point(gridId(0,j)));
 path(g,boundary,'#f8f9f6');
 const parks=new Set(['2,0','0,2','3,2']);
 for(const {i,j,corners} of blocks){
  const p=corners.map(point);
  // Solid polygon fills only: no roofs, extrusions, trees or interior paths.
  path(g,p,parks.has(i+','+j)?'#bcd6a7':'#d4d8d3');
 }
 // White roads with a slightly wider arterial hierarchy, no yellow fill or shadow.
 for(const e of edges){const w=e.arterial?17:12;path(g,[point(e.a),point(e.b)],'#ffffff',w)}
 // Draw the distinct study-area perimeter just outside the edge streets.
 const outline=boundary.map(([x,y])=>{const dx=x-520,dy=y-388,k=12/Math.hypot(dx,dy);return [x+dx*k,y+dy*k]});
 path(g,[...outline,outline[0]],'#91a79f',1.3/scale,[6/scale,4/scale]);
 if(hasText){
  const l=(...a)=>label(g,...a);
  l(1009,410,'해 온 천','#66899a',phone()?10:13,Math.PI/2,600);
  if(scale>.44){
   l(461,40,'해온구 사업구역','#627b71',12,0,700);
   for(const [i,j,n] of [[0,0,'서온동'],[3,1,'해온동'],[1,2,'푸른동'],[2,2,'물빛동']]){
    l(...gridPoint(i+(i===3&&j===1?.75:.52),j+.49),n,'#68746e',15,0,700);
   }
   for(const [i,j,n] of [[0,2,'솔빛공원'],[2,0,'누리공원'],[3,2,'해온운동장']]){
    l(...gridPoint(i+.52,j+.49),n,'#53734c',11,0,600);
   }
   for(const [x,y,n] of [[1260,487,'은하동'],[-121,192,'청벽산'],[-190,502,'늘푸른마을'],[1210,110,'새솔마을']])l(x,y,n,'#a3ada6',12);
  }
  for(const h of hubs){
   if(h.id===from.value||scale<.53)continue;
   const [x,y]=point(h.id);dot(g,x,y,5/scale,'#fff');dot(g,x,y,3/scale,'#607e94');l(x,y+16/scale,h.name,'#324961',11,0,600);
  }
 }
}
function overlay(){
 if(!W||!viewport.clientWidth)return;
 const g=ctxt(top);
 // Do not tint the surrounding road network according to sensor values.
 // The state is represented only by a circle at each station intersection.
 if(route&&route.path.length){
   const walk=[from.value];
   for(const e of route.path)walk.push(e.a===walk.at(-1)?e.b:e.a);
   const pts=walk.map(point);
   path(g,pts,'#fff',10/scale);
   path(g,pts,'#1758ef',6.4/scale);
   route.path.forEach((e,i)=>{
    const [x,y]=pts[i],[u,v]=pts[i+1],ang=Math.atan2(v-y,u-x);
    if(edgeState(e,states)==='caution')path(g,[pts[i],pts[i+1]],'#e59215',6.4/scale);
    if(Math.hypot(u-x,v-y)*scale<21||i%2!==0)return;
    g.save();g.translate((x+u)/2,(y+v)/2);g.rotate(ang);g.scale(1/scale,1/scale);
    path(g,[[-3,-3],[1,0],[-3,3]],'#fff',2);g.restore();
   });
 }
 if($('showLengths').checked){
  const routeIds=new Set(route?.path.map(e=>e.id)||[]);
  for(const e of edges){
   const [x,y]=point(e.a),[u,v]=point(e.b),dx=u-x,dy=v-y,len=Math.hypot(dx,dy);
   if(len*scale<35 && !routeIds.has(e.id))continue;
   let angle=Math.atan2(dy,dx); if(angle>Math.PI/2||angle< -Math.PI/2)angle+=Math.PI;
   const offset=(phone()?9:11)/scale;
   const px=(x+u)/2+Math.sin(angle)*offset,py=(y+v)/2-Math.cos(angle)*offset;
   label(g,px,py,e.length.toLocaleString('ko-KR')+' m',routeIds.has(e.id)?(edgeState(e,states)==='caution'?'#a86200':'#174eca'):'#475569',phone()?9:11,angle,600);
  }
 }
 if(pedestrian){
  // Actual moving pedestrians, grouped into small progress bins for legibility.
  const groups=new Map(),world=pedestrian.world;
  for(const trip of world.transit){
   const k=Math.min(11,Math.max(0,Math.floor((world.time-trip.start)/Math.max(1,trip.end-trip.start)*12)));
   const id=trip.edge.id+'/'+trip.to+'/'+k;
   if(!groups.has(id))groups.set(id,{trip,k,count:0});groups.get(id).count++;
  }
  for(const {trip,k,count} of groups.values()){
   const a=nodes[trip.p.node],b=nodes[trip.to],f=(k+.5)/12;
   const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
   const x=a.x+dx*f-dy/len*4/scale,y=a.y+dy*f+dx/len*4/scale;
   const rad=Math.min(8,3+Math.sqrt(count))/scale;
   dot(g,x,y,rad+1/scale,'#fff');dot(g,x,y,rad,'#e58626');
   if(count>=5){g.save();g.fillStyle='#fff';g.font='700 '+8/scale+'px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(count,x,y);g.restore();}
  }
  for(const e of edges){
   const q=pedestrian.world.queues[e.id];if(!q?.length)continue;
   const a=nodes[e.a],b=nodes[e.b],ratio=q.length/pedestrian.capacity(e);
   const c=ratio>=3?'#a21caf':ratio>=1?'#8050c4':'#b396e0';
   const onRoute=route?.path.some(r=>r.id===e.id);
   const len=Math.hypot(b.x-a.x,b.y-a.y)||1,offset=onRoute?6/scale:0;
   const dx=-(b.y-a.y)/len*offset,dy=(b.x-a.x)/len*offset;
   path(g,[[a.x+dx,a.y+dy],[b.x+dx,b.y+dy]],c,Math.min(onRoute?3:10,3+ratio)/scale,[5/scale,4/scale]);
   const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
   dot(g,x,y,12/scale,'#fff');dot(g,x,y,10/scale,c);
   g.save();g.font='700 '+9/scale+'px sans-serif';g.textBaseline='middle';g.textAlign='center';g.fillStyle='#fff';g.fillText(q.length,x,y);g.restore();
  }
 }
 const [x,y]=point(from.value);dot(g,x,y,10/scale,'#fff');dot(g,x,y,7/scale,'#174eca');dot(g,x,y,3/scale,'#fff');
 if(S(from.value)===-1)label(g,x,y+21/scale,'출발 · '+(hubs.find(h=>h.id===from.value)?.name||'지도 선택 지점'),'#153d91',12,0,700);
 if(pedestrian){
  const w=pedestrian.world,source=pedestrian.source,target=pedestrian.target;
  const count=w.holding.filter(p=>p.node===source).length+Object.values(w.queues).reduce((n,q)=>n+q.filter(p=>p.node===source).length,0);
  label(g,x,y-23/scale,'출발 대기 '+count+'명','#7b3db4',12,0,700);
  if(target!==source){const [tx,ty]=point(target);dot(g,tx,ty,10/scale,'#fff');dot(g,tx,ty,6/scale,'#008b72');label(g,tx,ty+23/scale,'도착 '+w.arrived+'명','#006b59',12,0,700)}
 }

 // Exact sensor node circles, above route and pedestrian overlays.
 if($('showRoads').checked)stations.forEach((s,i)=>{
  const [sx,sy]=point(s.id),st=states[i]||'unknown',col=colors[st]||colors.unknown;
  dot(g,sx,sy,14/scale,'#fff');
  g.save();g.globalAlpha=.24;dot(g,sx,sy,12/scale,col);g.globalAlpha=1;
  g.beginPath();g.arc(sx,sy,12/scale,0,Math.PI*2);g.strokeStyle=col;g.lineWidth=2.5/scale;g.stroke();
  dot(g,sx,sy,5/scale,col);
  if(st==='closed'){g.strokeStyle='#fff';g.lineWidth=1.9/scale;g.beginPath();g.moveTo(sx-3/scale,sy);g.lineTo(sx+3/scale,sy);g.stroke()}
  g.restore();
 });
 markers.forEach(({pin},i)=>{
  const [left,top]=xy(point(stations[i].id));pin.style.left=left+'px';pin.style.top=top+'px';
  const end=stations[i].id===to.value, last=route?.path.at(-1);
  const prev=last?nodes[last.a===to.value?last.b:last.a]:null;
  const above=prev && prev.y<nodes[to.value].y-12;
  pin.classList.toggle('below',top<72 || (end&&above&&top<H-95&&scale>.5));
  pin.hidden=left<0||left>W||top<0||top>H;
  pin.style.zIndex=stations[i].id===to.value?2:1;
 });
 const unit=[50,100,200,300,500,1000].filter(v=>v*scale/3<100).pop()||50;
 $('ruler').style.width=unit*scale/3+'px';$('ruler').textContent=unit+' m';
 $('zoomIn').disabled=scale>=home*5-.001;$('zoomOut').disabled=scale<=home*.8+.001;
}
function draw(){if(W&&viewport.clientWidth){cartography();overlay();}}
function schedule(){if(!resizePending){resizePending=true;requestAnimationFrame(()=>{resizePending=false;draw()})}}
function view(){
 const a=point(from.value),b=point(to.value),pts=[a,b];
 if(route)for(const e of route.path)pts.push(point(e.a),point(e.b));
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),u=Math.max(...ys);
 const xAvailable=small()?W:W-(demo?274:221)-(ws.classList.contains('folded')?48:$('details').offsetWidth+35);
 scale=Math.max(home*.8,Math.min(home*2.8,(xAvailable-155)/Math.max(1,r-l),(H-195)/Math.max(1,u-t)));
 cx=(l+r)/2;cy=(t+u)/2-14/scale;
}
let fit=false,pedestrian=null,routePolicy='allow';
function fitRoute(){fit=true;view();draw()}
function refresh(force=false){
 const v=demo?values:live.fresh?live.sample.v:[null,null,null,null];
 const stamp=live.sample?.t,feed=$('mapFeed');
 const summary=demo?'시뮬레이션 중':live.error?(live.error==='URL 미설정'?'연결 설정 필요':live.error==='저장 데이터 없음'?live.error:'조회 오류'):live.fresh?(live.source.startsWith('USB')?'USB 수신 중':'원격 수신 중'):stamp?'수신 지연':'수신 대기';
 if(feed.textContent!==summary)feed.textContent=summary;
 feed.dataset.state=demo||live.error||stamp&&!live.fresh?'warn':live.fresh?'ok':'';
 $('mapTime').textContent=demo?'가상 데이터':stamp?'측정 '+new Date(stamp).toLocaleTimeString('ko-KR',{hour12:false}):'';
 const next=[demo,...v,from.value,to.value,routePolicy].join('/');
 if(!force&&signature===next)return;signature=next;
 const previous=states.join();states=v.map(classify);
 const changed=force||previous!==states.join();
 markers.forEach(({row,pin},i)=>{
  const st=states[i],selected=to.value===stations[i].id,txt=v[i]??'—';
  for(const item of [pin,row]){
   item.className=(item===pin?'pin ':'station ')+st+(selected?' focus':'')+(item.classList.contains('below')?' below':'');
   item.setAttribute('aria-label',stations[i].name+' '+labels[st]+' '+txt+' 목적지로 선택');
  }
  pin.querySelector('small').textContent=labels[st]+(txt==='—'?'':' · '+txt);
  row.querySelector('b').textContent=txt;row.querySelector('.srow small').textContent=labels[st];
 });
 if(!changed)return;
 route=pedestrian?pedestrian.routeFor(from.value,to.value,states):findRoute(from.value,to.value,states,routePolicy);
 const r=$('routeResult'),start=from.selectedOptions[0].text,end=to.selectedOptions[0].text;
 r.replaceChildren();const pair=put('div',r,start,'routePair');put('i',pair,'→');put('span',pair,end);
 function result(st,label,detail){r.className=st;put('b',r,label);put('p',r,detail)}
 const bad=[from.value,to.value].find(id=>nodeBlocked(id,states,routePolicy));
 if(bad){
  const st=states[S(bad)]||'unknown';
  result(st,st==='caution'?'주의 거점 제외 · 정상만 모드':st==='closed'?'거점 통제 · 이동 불가':'거점 미확인 · 이동 불가',st==='caution'?'주의도 통과 모드로 바꾸거나 다른 지점을 선택하세요.':(stations[S(bad)]?.name||'선택 지점')+' 거점 통과가 제한됩니다. 다른 지점을 선택하세요.');
 }
 else if(!route)result('unknown','안내 가능한 경로 없음',routePolicy==='normal'?'주의·통제·미확인 거점을 피해 연결되는 경로가 없습니다. 주의도 통과 모드를 확인하세요.':'통제 또는 미확인 거점을 피해 연결되는 경로가 없습니다.');
 else if(!route.path.length)result(states[S(from.value)]||'way','출발지와 도착지가 같습니다.','다른 거점을 선택하세요.');
 else{
  const warn=route.cautionDistance;
  result(warn?'caution':'way',route.distance.toLocaleString('ko-KR')+' m · '+(pedestrian?'대피':'도보')+' 약 '+route.minutes+'분 예상',(warn?'주의 거점 통과 가능 · 연결 구간 '+warn+' m. ':'주의 거점 미통과. ')+(route.assumedDistance?'비관측 '+route.assumedDistance+' m 포함.':'모든 구간은 거점 연결도로.'));
  put('p',r,pedestrian?'보행 '+Math.ceil(route.walking/60)+'분 · 예상 대기 '+Math.round(route.waiting)+'초 · '+pedestrian.name:'보행속도 4.5 km/h · 경로 비용 '+route.cost.toLocaleString('ko-KR')+' m (거리 기준)','routeMeta');
  const details=put('details',r,null,'segmentDetails');
  put('summary',details,'경로 구간별 거리 · '+route.path.length+'개');
  const list=put('div',details,null,'segmentList');
  for(const e of route.path){
   const row=put('div',list,null,'segmentRow '+edgeState(e,states));
   put('span',row,e.way);
   put('span',row,labels[edgeState(e,states)]);
   put('b',row,e.length.toLocaleString('ko-KR')+' m');
  }

 }
 if(fit)view();
 if(force||fit)draw();else overlay();
}
function zoom(r,x=ox,y=oy){
 fit=false;const k=Math.max(home*.8,Math.min(home*5,scale*r));
 cx+=(x-ox)*(1/scale-1/k);cy+=(y-oy)*(1/scale-1/k);scale=k;clamp();schedule()
}
function clamp(){cx=Math.max(-150,Math.min(1260,cx));cy=Math.max(-150,Math.min(930,cy))}
let pan=null;
function pickMode(on){picking=on;viewport.classList.toggle('picking',on);$('pickHint').hidden=!on;}
$('cancelPick').onclick=()=>pickMode(false);
function pickLocation(x,y){
 const nearest=Object.values(nodes).map(n=>({n,p:xy([n.x,n.y])})).map(o=>({...o,d:Math.hypot(o.p[0]-x,o.p[1]-y)})).sort((a,b)=>a.d-b.d)[0];
 if(nearest.d>Math.max(28,45*scale))return;
 const id=nearest.n.id;
 if(![...hubs,...stations].some(h=>h.id===id)){
  if(!customOption)customOption=put('option',from,'지도 선택 지점');
  customOption.value=id;
 }
 from.value=id;selectedFrom=id;pickMode(false);root.onPedRouteChange?.();refresh(true);fitRoute();
}
viewport.onpointerdown=e=>{
 if(e.target.closest('button')||e.button!==0)return;
 viewport.setPointerCapture(e.pointerId);pan=[e.clientX,e.clientY,cx,cy,e.pointerId];
};
viewport.onpointerup=e=>{if(picking&&pan&&Math.hypot(e.clientX-pan[0],e.clientY-pan[1])<7){const rect=viewport.getBoundingClientRect();pickLocation(e.clientX-rect.left,e.clientY-rect.top)}pan=null};
viewport.onpointermove=e=>{if(!pan||pan[4]!==e.pointerId||picking&&Math.hypot(e.clientX-pan[0],e.clientY-pan[1])<7)return;fit=false;cx=pan[2]-(e.clientX-pan[0])/scale;cy=pan[3]-(e.clientY-pan[1])/scale;clamp();schedule()};
viewport.onlostpointercapture=()=>{pan=null};
viewport.addEventListener('wheel',e=>{if(e.ctrlKey||small()&&!e.shiftKey)return;e.preventDefault();const rect=viewport.getBoundingClientRect();zoom(e.deltaY>0?.84:1.19,e.clientX-rect.left,e.clientY-rect.top)},{passive:false});
viewport.onkeydown=e=>{
 if(e.key==='Escape')pickMode(false);
 if(e.key==='+'||e.key==='=')zoom(1.3);if(e.key==='-')zoom(.77);
 if(!e.key.startsWith('Arrow'))return;e.preventDefault();fit=false;
 cx+=(e.key==='ArrowLeft'?-55:e.key==='ArrowRight'?55:0)/scale;
 cy+=(e.key==='ArrowUp'?-55:e.key==='ArrowDown'?55:0)/scale;clamp();schedule()
};
$('reset').onclick=()=>{fit=false;size()};$('zoomIn').onclick=()=>zoom(1.35);$('zoomOut').onclick=()=>zoom(1/1.35);
$('focusRoute').onclick=fitRoute;
for(const id of ['showRoads','showText','showLengths'])$(id).onchange=draw;
$('layers').onclick=()=>{const list=$('layerList');list.hidden=!list.hidden;$('layers').setAttribute('aria-expanded',String(!list.hidden))};
$('collapse').onclick=()=>{
 const hidden=$('details').classList.toggle('fold');ws.classList.toggle('folded',hidden);
 $('collapse').setAttribute('aria-expanded',String(!hidden));$('collapse').setAttribute('aria-label',hidden?'관측 정보 펼치기':'관측 정보 접기');resize()
};
from.onchange=()=>{if(from.value==='pick'){from.value=selectedFrom;pickMode(true);return;}selectedFrom=from.value;pickMode(false);root.onPedRouteChange?.();refresh(true);fitRoute();};
to.onchange=()=>{root.onPedRouteChange?.();refresh(true);fitRoute()};
stations.forEach((s,i)=>{
 const row=put('label',$('demoSliders'),s.name,'sliderRow');const out=put('output',row,'');out.id='out'+i;
 const input=put('input',row,null);input.type='range';input.min=0;input.max=1023;input.step=1;input.id='demo'+i;
 input.setAttribute('aria-label',s.name+' 가상 센서값 (통제 '+s.closedMax+' 이하)');input.oninput=()=>{values[i]=Number(input.value);syncDemo();refresh()};
});
function syncDemo(){
 values.forEach((v,i)=>{
  const f=$('demo'+i),st=classify(v,i);f.value=v;$('out'+i).textContent=labels[st]+' '+v;f.parentElement.className='sliderRow '+st;
 })
}
function toggleDemo(){
 demo=!demo;
 $('demoToggle').setAttribute('aria-pressed',String(demo));
 $('demoToggle').querySelector('span').textContent=demo?'모의 종료':'시뮬레이션';
 $('demoControls').hidden=!demo;ws.classList.toggle('testing',demo);
 syncDemo();refresh(true);resize();
}
$('demoToggle').onclick=$('stopDemo').onclick=toggleDemo;
document.querySelectorAll('[data-demo]').forEach(b=>b.onclick=()=>{values=b.dataset.demo.split(',').map(Number);syncDemo();refresh()});
function resize(){
 if(!viewport.clientWidth)return;
 if(small()){
   $('details').classList.remove('fold');ws.classList.remove('folded');$('collapse').setAttribute('aria-expanded','true');$('collapse').setAttribute('aria-label','관측 정보 접기');
 }
 const hide=small();$('layerList').hidden=hide;$('layers').setAttribute('aria-expanded',String(!hide));
 size();if(fit)fitRoute()
}
function setPolicy(next){
 if(next!=='normal'&&next!=='allow')return;
 if(next===routePolicy)return;
 routePolicy=next;
 $('routeNormal').setAttribute('aria-pressed',String(next==='normal'));
 $('routeAllow').setAttribute('aria-pressed',String(next==='allow'));
 $('cautionRule').textContent=next==='normal'?'주의 · 제외':'주의 · 통과';
 $('policyHint').textContent=next==='normal'?'주의 거점을 우회합니다.':'주의 거점도 최단경로에 포함하며 주황색으로 표시합니다.';
 root.onPedPolicyChange?.(next);refresh(true);
}
$('routeNormal').onclick=()=>setPolicy('normal');$('routeAllow').onclick=()=>setPolicy('allow');
root.FloodMap={...api,redraw:resize,getStates:()=>states.slice(),getPolicy:()=>routePolicy,setPolicy,setPedestrian(p){pedestrian=p;refresh(true)},update(d){live=d;refresh()}};
refresh(true);resize();window.addEventListener('resize',resize);
})(typeof window!=='undefined'?window:globalThis);
