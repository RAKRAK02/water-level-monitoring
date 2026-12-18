/* Fictional district graph. Each sensor controls all roads incident to its station node. */
(function(root){
'use strict';
const stations=[{id:'n11',name:'서온광장',area:'서북 생활권',pin:'A0'},{id:'n31',name:'해온시장',area:'동북 상업권',pin:'A1'},{id:'n13',name:'푸른공원',area:'서남 녹지권',pin:'A2'},{id:'n33',name:'물빛교차로',area:'동남 주거권',pin:'A3'}];
const hubs=[{id:'n00',name:'서북 진입로'},{id:'n40',name:'동북 진입로'},{id:'n22',name:'중앙 대피광장'},{id:'n04',name:'서남 진입로'},{id:'n44',name:'동남 진입로'}];
// Each row contains the five consecutive junctions from west to east.
// Coordinates are also used to draw buildings and compute route length.
const layout=[
 [[67,62],[262,39],[497,101],[722,50],[960,75]],
 [[96,208],[286,239],[503,204],[766,172],[930,202]],
 [[130,405],[322,438],[538,408],[732,385],[931,341]],
 [[74,574],[257,551],[565,614],[758,542],[988,518]],
 [[89,706],[293,742],[565,721],[795,694],[976,715]]
];
const nodes={},edges=[];
layout.forEach((row,y)=>row.forEach(([px,py],x)=>{const id='n'+x+y;nodes[id]={x:px,y:py,id}}))
const edgeId=(a,b)=>[a,b].sort().join('-');
function add(a,b){const sensors=stations.flatMap((s,i)=>s.id===a||s.id===b?[i]:[]);edges.push({id:edgeId(a,b),a,b,sensors,length:Math.round(Math.hypot(nodes[a].x-nodes[b].x,nodes[a].y-nodes[b].y)*3)});}
for(let y=0;y<5;y++)for(let x=0;x<5;x++){if(x<4)add(`n${x}${y}`,`n${x+1}${y}`);if(y<4)add(`n${x}${y}`,`n${x}${y+1}`);}
const labels={normal:'정상',caution:'주의',closed:'통제',unknown:'미확인',assumed:'비관측'};
const severity={normal:0,caution:1,unknown:2,closed:3};
function classify(v){return !Number.isInteger(v)||v<0||v>1023?'unknown':v<=400?'closed':v<=700?'caution':'normal';}
function edgeState(edge,states){return edge.sensors.length?edge.sensors.map(i=>states[i]||'unknown').reduce((a,b)=>severity[b]>severity[a]?b:a,'normal'):'assumed';}
// Lexicographic Dijkstra: minimize caution-road length first, then total length.
function findRoute(from,to,states){
 if(!nodes[from]||!nodes[to])return null;
 const dest=stations.findIndex(s=>s.id===to),start=stations.findIndex(s=>s.id===from);
 if([dest,start].some(i=>i>=0&&['closed','unknown'].includes(states[i]||'unknown')))return null;
 const costs={},prev={},remaining=new Set(Object.keys(nodes));costs[from]=[0,0];
 const less=(a,b)=>a[0]<b[0]||a[0]===b[0]&&a[1]<b[1];
 while(remaining.size){let u=null;for(const id of remaining)if(costs[id]&&(!u||less(costs[id],costs[u])))u=id;if(!u)break;remaining.delete(u);if(u===to)break;
  for(const e of edges){const v=e.a===u?e.b:e.b===u?e.a:null;if(!v||!remaining.has(v))continue;const state=edgeState(e,states);if(state==='closed'||state==='unknown')continue;const next=[costs[u][0]+(state==='caution'?e.length:0),costs[u][1]+e.length];if(!costs[v]||less(next,costs[v])){costs[v]=next;prev[v]={u,e};}}
 }
 if(!costs[to])return null;const path=[];for(let u=to;u!==from;){if(!prev[u])return null;path.unshift(prev[u].e);u=prev[u].u;}
 return {path,distance:costs[to][1],cautionDistance:costs[to][0]};
}
const api={classify,edgeState,findRoute,stations,nodes,edges};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(!root.document)return;
const $=id=>document.getElementById(id);if(!$('viewport'))return;
const viewport=$('viewport'), bg=$('baseMap'), top=$('wayMap');
const colors={normal:'#009879',caution:'#f49a13',closed:'#e63e4e',unknown:'#7a899d'};
const S=(id)=>stations.findIndex(s=>s.id===id);
let W,H,D,scale,cx,cy,ox,oy,home,live={},demo=false,values=[858,700,903,400],states=[],route,signature='',resizePending=false;
const point=id=>[nodes[id].x,nodes[id].y],xy=([x,y])=>[ox+(x-cx)*scale,oy+(y-cy)*scale];
const small=()=>innerWidth<=940,phone=()=>innerWidth<=670;
const from=$('routeFrom'),to=$('routeTo'), ws=viewport.parentElement;
function put(t,p,str,cl){const node=document.createElement(t);if(cl)node.className=cl;if(str!==null)node.textContent=str;p.append(node);return node;}
[...hubs,...stations].forEach(s=>put('option',from,s.name).value=s.id);
stations.forEach(s=>put('option',to,s.name).value=s.id);
from.value='n22';to.value='n31';
const markers=stations.map((s,i)=>{
 const pin=put('button',$('markers'),null),row=put('button',$('stationList'),null);
 for(const item of [pin,row]){
  put('span',item,'0'+(i+1),'idx');const col=put('span',item,s.name,'name');
  put('small',col,item===pin?'':s.area+' · '+s.pin);
  item.onclick=()=>{to.value=s.id;refresh(true);if(item===row)fitRoute();};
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
 home=Math.max(.25,Math.min((W-left-right-22)/1010,(H-65)/776));
 scale=home;cx=520;cy=388;draw();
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
// Draw only the mapped streets as navigable links. Minor paths are illustrative.
function cartography(){
 const g=ctxt(bg);let seed=126;
 function rnd(){seed=seed*16807%2147483647;return seed/2147483647}
 const hasBuildings=$('showBuildings').checked,hasText=$('showText').checked;
 const river=x=>303+44*Math.sin((x-35)/205)+11*Math.sin(x/98);
 const part=(a,b,r)=>[a[0]+(b[0]-a[0])*r,a[1]+(b[1]-a[1])*r];
 const trees=['#acd3a6','#a8d29e','#add5a2','#c6e4b4','#b5d8aa'];
 g.fillStyle='#e3ecde';g.fillRect(-6000,-6000,14000,14000);
 const bbox=[cx-ox/scale,cy-oy/scale,cx+(W-ox)/scale,cy+(H-oy)/scale];
 function visible(x,y,m=360){return x>bbox[0]-m&&x<bbox[2]+m&&y>bbox[1]-m&&y<bbox[3]+m}
 const field={};
 for(let j=-9;j<=13;j++)for(let i=-17;i<=21;i++)
  field[i+','+j]=layout[j]?.[i]||[80+221*i+(rnd()-.5)*95,54+164*j+(rnd()-.5)*89];
 const minor=[],major=[],parks=new Set(['0,2','2,0','1,3','-1,0','3,2','4,1']);
 for(let j=-9;j<13;j++)for(let i=-17;i<21;i++){
  const name=i+','+j, A=field[name],B=field[(i+1)+','+j],C=field[(i+1)+','+(j+1)],E=field[i+','+(j+1)];
  if(!visible(...A))continue;seed=98431+(i+20)*8231+(j+10)*52973;
  const q=(u,v)=>part(part(A,B,u),part(E,C,u),v);
  const quad=(u,v,m,n)=>[q(u,v),q(m,v),q(m,n),q(u,n)];
  const outer=i<0||i>=4||j<0||j>=4;
  const park=parks.has(name)||outer&&rnd()<.22;
  path(g,[A,B,C,E],park?'#c5e4b9':['#eef0ea','#f0f0ec','#e9edee','#f1efe9'][Math.floor(rnd()*4)]);
  if(park){
   for(let k=0;k<93;k++){const p=q(.06+rnd()*.88,.07+rnd()*.86);dot(g,...p,2+rnd()*8,trees[k%trees.length]);}
   for(const ps of [[[0,.22],[.25,.31],[.46,.62],[.7,.65],[1,.9]],[[.8,0],[.7,.18],[.66,.48],[.28,1]]])path(g,ps.map(p=>q(...p)),'#f6faf0',3.7);
   if(name==='0,2'){g.beginPath();g.ellipse(...q(.52,.48),39,17,-.35,0,Math.PI*2);g.fillStyle='#8bd0d7';g.fill();}
   if(name==='3,2'){
    g.save();g.translate(...q(.57,.51));g.rotate(-.18);
    for(const [r,c] of [[36,'#fbfdfe'],[32,'#dfb095'],[25,'#8ec98b']]){g.beginPath();g.roundRect(-54,-r,108,r*2,r);g.fillStyle=c;g.fill();}
    g.strokeStyle='white';g.lineWidth=1.5;g.strokeRect(-34,-20,68,40);path(g,[[0,-20],[0,20]],'white',1);g.restore();
   }
  }else{
   const nx=Math.max(3,Math.round(Math.hypot(A[0]-B[0],A[1]-B[1])/49)),ny=Math.max(3,Math.round(Math.hypot(A[0]-E[0],A[1]-E[1])/49));
   const large=rnd()<.32;
   for(let u=0;u<nx;u++)for(let v=0;v<ny;v++){
    const tile=(x,y,X,Y)=>quad((u+x)/nx,(v+y)/ny,(u+X)/nx,(v+Y)/ny);
    if(rnd()<.1){path(g,tile(.08,.08,.92,.92),'#c7e2bf');continue}
    
    let bw=large?1:(rnd()>.24?2:3),bh=large?2:(rnd()>.45?3:2);
    for(let h=0;h<bh;h++)for(let k=0;k<bw;k++){
     if(rnd()<.08)continue;
     const x=.1+k*.81/bw,y=.1+h*.81/bh;
     const roof=tile(x,y,x+(.52+rnd()*.2)/bw,y+(.43+rnd()*.27)/bh);
     if(hasBuildings)path(g,roof.map(([x,y])=>[x+1.5,y+1.8]),'#c7d2d6');
     const color=['#d4dde1','#dce2e4','#d9dfdd','#d7dde0','#e2dfd8'][Math.floor(rnd()*5)];if(hasBuildings)path(g,roof,color);
    }
   }
   for(let u=1;u<nx;u++)minor.push([q(u/nx,0),q(u/nx,1)]);
   for(let v=1;v<ny;v++)minor.push([q(0,v/ny),q(1,v/ny)]);
  }
  major.push([A,B],[A,E]);
 }
 for(const p of minor)path(g,p,'#ffffff',3.8);
 for(const [w,c] of [[12,'#cfd8d6'],[9,'#fff']])for(const p of major)path(g,p,c,w);
 const creek=[];for(let x=-4000;x<=5000;x+=10)creek.push([x,river(x)]);
 for(const [w,c] of [[114,'#aed7ac'],[108,'#d0e9bb'],[95,'#fafbee'],[90,'#b9e0aa'],[76,'#77bfd8'],[72,'#95d9ed']])path(g,creek,c,w);
 for(const offset of [-24,-5,11,25])path(g,creek.map(([x,y])=>[x,y+offset+4*Math.sin((x+offset*4)/70)]),'#b3e7f4',1);
 for(let i=-17;i<21;i++)if(i<0||i>4)if(i%2===0){
  const a=field[i+',1'],b=field[i+',2'];path(g,[a,b],'#bbc8cc',12);path(g,[a,b],'#fff',8);
 }
 for(const [width,color] of [[17,'#c0caca'],[14,'#fff'],[10,'#ffe6a8']]){
  for(const e of edges){
   const arterial=e.a[1]===e.b[1]?e.a[1]==='2':['1','2'].includes(e.a[2]);
   if(width===10&&!arterial)continue;
   path(g,[point(e.a),point(e.b)],color,arterial?width:width*.72);
  }
 }
 if(hasText){
  const l=(...a)=>label(g,...a);
  l(401,325,'해  온  천','#187eaa',phone()?11:15,-.2,700);
  if(scale>.56){
   for(const [x,y,n] of [[406,157,'서 온 동'],[650,111,'해 온 동'],[408,503,'푸 른 동'],[651,492,'물 빛 동']])l(x,y,n,'#82909c',16,0,700);
   for(const [x,y,n] of [[165,465,'솔빛호수공원'],[432,678,'숲마루공원'],[844,473,'해온운동장'],[621,166,'누리공원']])l(x,y,n,'#34774c',12,0,600);
   for(const [x,y,n] of [[157,129,'서온초등학교'],[853,124,'해온역'],[381,400,'해온도서관'],[650,696,'해온고등학교'],[163,665,'별샘마을'],[88,336,'서온교'],[551,293,'해온대교'],[784,263,'나루교'],[897,645,'물빛중학교'],[1163,487,'은하동'],[-121,192,'청벽산'],[-190,502,'늘푸른마을'],[1120,110,'새솔마을']])l(x,y,n,'#53687f',11);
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
 if($('showRoads').checked)for(const e of edges){
   const st=edgeState(e,states);if(!colors[st])continue;
   const w=st==='unknown'?2.3:4.5;
   path(g,[point(e.a),point(e.b)],colors[st],w/scale,(st==='closed'?[8,5]:st==='unknown'?[2,6]:[]).map(n=>n/scale));
 }
 if(route&&route.path.length){
   const walk=[from.value];
   for(const e of route.path)walk.push(e.a===walk.at(-1)?e.b:e.a);
   const pts=walk.map(point);
   path(g,pts,'#fff',10/scale);
   path(g,pts,'#1758ef',6.4/scale);
   route.path.forEach((e,i)=>{
    const [x,y]=pts[i],[u,v]=pts[i+1],ang=Math.atan2(v-y,u-x);
    if(edgeState(e,states)==='caution')path(g,[pts[i],pts[i+1]],'#df8500',6/scale);
    g.save();g.translate((x+u)/2,(y+v)/2);g.rotate(ang);g.scale(1/scale,1/scale);
    path(g,[[-3,-3],[1,0],[-3,3]],'#fff',2);g.restore();
   });
 }
 const [x,y]=point(from.value);dot(g,x,y,10/scale,'#fff');dot(g,x,y,7/scale,'#174eca');dot(g,x,y,3/scale,'#fff');
 if(S(from.value)===-1)label(g,x,y+21/scale,'출발 · '+hubs.find(h=>h.id===from.value).name,'#153d91',12,0,700);
 markers.forEach(({pin},i)=>{
  const [left,top]=xy(point(stations[i].id));pin.style.left=left+'px';pin.style.top=top+'px';
  const end=stations[i].id===to.value, last=route?.path.at(-1);
  const prev=last?nodes[last.a===to.value?last.b:last.a]:null;
  const above=prev && prev.y<nodes[to.value].y-60;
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
let fit=false;
function fitRoute(){fit=true;view();draw()}
function refresh(force=false){
 const v=demo?values:live.fresh?live.sample.v:[null,null,null,null];
 const stamp=live.sample?.t,feed=$('mapFeed');
 const summary=demo?'시뮬레이션 중':live.error?(live.error==='URL 미설정'?'연결 설정 필요':live.error==='저장 데이터 없음'?live.error:'조회 오류'):live.fresh?(live.source.startsWith('USB')?'USB 수신 중':'원격 수신 중'):stamp?'수신 지연':'수신 대기';
 if(feed.textContent!==summary)feed.textContent=summary;
 feed.dataset.state=demo||live.error||stamp&&!live.fresh?'warn':live.fresh?'ok':'';
 $('mapTime').textContent=demo?'가상 데이터':stamp?'측정 '+new Date(stamp).toLocaleTimeString('ko-KR',{hour12:false}):'';
 const next=[demo,...v,from.value,to.value].join('/');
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
 route=findRoute(from.value,to.value,states);
 const r=$('routeResult'),start=from.selectedOptions[0].text,end=to.selectedOptions[0].text;
 r.replaceChildren();const pair=put('div',r,start,'routePair');put('i',pair,'→');put('span',pair,end);
 function result(st,label,detail){r.className=st;put('b',r,label);put('p',r,detail)}
 const bad=[from.value,to.value].find(id=>states[S(id)]==='closed');
 if(bad)result('closed','도로 통제 · 이동 불가',stations[S(bad)].name+' 진입 도로가 통제됐습니다. 다른 거점을 선택하세요.');
 else if(!route)result('unknown','도로 상태 미확인','측정값을 받으면 경로를 표시합니다.');
 else if(!route.path.length)result(states[S(from.value)],'출발지와 도착지가 같습니다.','다른 거점을 선택하세요.');
 else{
  const warn=route.cautionDistance;
  result(warn?'caution':'way', (route.distance/1000).toFixed(2)+' km · 도보 약 '+Math.ceil(route.distance/75)+'분',warn?'침수 주의 구간 '+warn+' m가 포함됩니다.':'경로에 주의·통제 구간이 없습니다.');
 }
 if(fit)view();
 if(force||fit)draw();else overlay();
}
function zoom(r,x=ox,y=oy){
 fit=false;const k=Math.max(home*.8,Math.min(home*5,scale*r));
 cx+=(x-ox)*(1/scale-1/k);cy+=(y-oy)*(1/scale-1/k);scale=k;clamp();schedule()
}
function clamp(){cx=Math.max(-150,Math.min(1190,cx));cy=Math.max(-150,Math.min(930,cy))}
let pan=null;
viewport.onpointerdown=e=>{
 if(e.target.closest('button')||e.button!==0)return;
 viewport.setPointerCapture(e.pointerId);pan=[e.clientX,e.clientY,cx,cy,e.pointerId];
};
viewport.onpointermove=e=>{if(!pan||pan[4]!==e.pointerId)return;fit=false;cx=pan[2]-(e.clientX-pan[0])/scale;cy=pan[3]-(e.clientY-pan[1])/scale;clamp();schedule()};
viewport.onlostpointercapture=()=>{pan=null};
viewport.addEventListener('wheel',e=>{if(e.ctrlKey||small()&&!e.shiftKey)return;e.preventDefault();const rect=viewport.getBoundingClientRect();zoom(e.deltaY>0?.84:1.19,e.clientX-rect.left,e.clientY-rect.top)},{passive:false});
viewport.onkeydown=e=>{
 if(e.key==='+'||e.key==='=')zoom(1.3);if(e.key==='-')zoom(.77);
 if(!e.key.startsWith('Arrow'))return;e.preventDefault();fit=false;
 cx+=(e.key==='ArrowLeft'?-55:e.key==='ArrowRight'?55:0)/scale;
 cy+=(e.key==='ArrowUp'?-55:e.key==='ArrowDown'?55:0)/scale;clamp();schedule()
};
$('reset').onclick=()=>{fit=false;size()};$('zoomIn').onclick=()=>zoom(1.35);$('zoomOut').onclick=()=>zoom(1/1.35);
$('focusRoute').onclick=fitRoute;
for(const id of ['showRoads','showText','showBuildings'])$(id).onchange=draw;
$('layers').onclick=()=>{const list=$('layerList');list.hidden=!list.hidden;$('layers').setAttribute('aria-expanded',String(!list.hidden))};
$('collapse').onclick=()=>{
 const hidden=$('details').classList.toggle('fold');ws.classList.toggle('folded',hidden);
 $('collapse').setAttribute('aria-expanded',String(!hidden));$('collapse').setAttribute('aria-label',hidden?'관측 정보 펼치기':'관측 정보 접기');resize()
};
from.onchange=to.onchange=()=>{refresh(true);fitRoute()};
stations.forEach((s,i)=>{
 const row=put('label',$('demoSliders'),s.name,'sliderRow');const out=put('output',row,'');out.id='out'+i;
 const input=put('input',row,null);input.type='range';input.min=0;input.max=1023;input.step=1;input.id='demo'+i;
 input.setAttribute('aria-label',s.name+' 가상 센서값');input.oninput=()=>{values[i]=Number(input.value);syncDemo();refresh()};
});
function syncDemo(){
 values.forEach((v,i)=>{
  const f=$('demo'+i),st=classify(v);f.value=v;$('out'+i).textContent=labels[st]+' '+v;f.parentElement.className='sliderRow '+st;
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
root.FloodMap={...api,redraw:resize,update(d){live=d;refresh()}};
refresh(true);resize();window.addEventListener('resize',resize);
})(typeof window!=='undefined'?window:globalThis);
