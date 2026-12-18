(function(){
'use strict';
const g=window.FloodMap,lib=window.HydroPedestrian;if(!g||!lib)return;
const $=id=>document.getElementById(id),fmt=n=>n.toLocaleString('ko-KR'),clock=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
let enabled=false,model=null,timer=null,mode='adaptive',notice='',dirty=false;
const streets=[g.edges.find(e=>e.way==='W43'),g.edges.find(e=>e.way==='W46')];
function opt(parent,value,text){const e=document.createElement('option');e.value=value;e.textContent=text;parent.append(e)}
for(const h of g.hubs)opt($('pedTarget'),h.id,h.name);$('pedTarget').value='n22';
const initial=lib.makeModel(g);
for(const b of initial.origins){
 opt($('pedBlock'),String(initial.origins.indexOf(b)),b.id+' · '+b.origin);
 const label=document.createElement('label');label.textContent=b.id;
 const input=document.createElement('input');input.type='number';input.min=0;input.max=10;input.step=.5;input.value=2;input.setAttribute('aria-label',b.id+' 평균 인원');label.append(input);$('pedBlocks').append(label);
 input.oninput=()=>{dirty=true;};
}
const blockInputs=[...$('pedBlocks').querySelectorAll('input')];
$('pedMean').oninput=()=>{blockInputs.forEach(e=>e.value=$('pedMean').value);dirty=true;};
const fields=['pedSeed','pedDuration','pedCap','pedBurstStart','pedBurstLength','pedBurstFactor','pedTarget'];
fields.forEach(id=>$(id).onchange=()=>dirty=true);
function num(id,min,max,step=1){const e=$(id),v=Number(e.value),n=Math.min(max,Math.max(min,Number.isFinite(v)?Math.round(v/step)*step:min));e.value=n;return n}
function pause(){if(timer!==null)clearInterval(timer);timer=null;$('pedPlay').textContent='시작 / 계속';}
function reset(){
 pause();const means=blockInputs.map(e=>{let n=Math.min(10,Math.max(0,Number(e.value)||0));e.value=n;return n});
 model=lib.makeModel(g,{seed:num('pedSeed',0,4294967295),duration:num('pedDuration',5,600,5),capacity:num('pedCap',1,50),burstStart:num('pedBurstStart',0,600,5),burstLength:num('pedBurstLength',0,600,5),burstFactor:num('pedBurstFactor',1,5,.5),target:$('pedTarget').value,means});
 dirty=false;notice='새 실험 준비 · 시작 또는 +5초를 누르세요.';
 $('routeTo').value=model.target;render();
}
function row(body,values){const tr=document.createElement('tr');for(const value of values){const td=document.createElement('td');td.textContent=value;tr.append(td)}body.append(tr)}
function render(){
 if(!enabled||!model)return;
 const states=g.getStates(),w=model[mode],a=model.metrics(model.baseline,states),b=model.metrics(model.adaptive,states),m=mode==='adaptive'?b:a;
 $('pedClock').textContent=clock(w.time);
 $('pedStatus').textContent='발생 '+fmt(m.spawned)+'명 · 도착 '+fmt(m.arrived)+'명 · 도로 대기 '+fmt(m.queue)+'명 · 이동 '+fmt(m.transit)+'명 · 경로 대기 '+fmt(m.holding)+'명'+(notice?' | '+notice:'');
 g.setPedestrian({origins:model.origins,world:w,capacity:model.capOf,name:mode==='adaptive'?'침수 + 혼잡':'침수만 · 대기 미반영 최적화',routeFor(from,to,s){
   const r=model.shortest(from,to,s,mode==='adaptive'?w.queues:null,mode==='adaptive'?model.forecast(w,s):{});if(r&&mode==='baseline'){r.waiting=r.path.reduce((t,e)=>t+Math.floor(w.queues[e.id].length/model.capOf(e))*lib.STEP,0);r.seconds=r.walking+r.waiting;r.minutes=Math.ceil(r.seconds/60)}return r;
 }});
 $('pedMetrics').replaceChildren();
 const rows=[
 ['총 발생 인원',a.spawned,b.spawned],['대피 완료 인원',a.arrived,b.arrived],['현재 도로 대기',a.queue,b.queue],['최대 전체 대기 인원',a.peak,b.peak],['최대 단일 도로 대기',a.peakRoad,b.peakRoad],['누적 도로 대기 (인·초)',a.waited,b.waited],['현재 이동 중',a.transit,b.transit],['경로 대기 인원',a.holding,b.holding],['경로 단절 블록 수',a.cut,b.cut],
 ['누적 이동 거리 (m)',a.walked,b.walked],['완료자 평균 거리 (m)',a.avgDistance===null?'—':Math.round(a.avgDistance),b.avgDistance===null?'—':Math.round(b.avgDistance)],
 ['전체 대피 완료 시간',a.complete?clock(a.lastArrival):'미완료',b.complete?clock(b.lastArrival):'미완료']
 ];
 for(const r of rows)row($('pedMetrics'),r.map(v=>typeof v==='number'?fmt(v):v));
 const delta=b.walked-a.walked;
 $('pedDelta').textContent=a.complete&&b.complete?'완료 비교 · 혼잡 반영 추가 보행 거리 '+(delta>=0?'+':'')+fmt(delta)+' m · 대피 완료 시간 차이 '+(b.lastArrival>=a.lastArrival?'+':'')+fmt(b.lastArrival-a.lastArrival)+'초':'진행 중 · 누적 이동 거리 차이 '+(delta>=0?'+':'')+fmt(delta)+' m (완료 인원이 달라 최종 비교는 보류)';
 $('pedQueues').replaceChildren();
 const showing=[...g.edges].sort((x,y)=>w.queues[y.id].length-w.queues[x.id].length).filter(e=>w.queues[e.id].length||streets.includes(e));
 for(const e of showing.slice(0,12)){const q=w.queues[e.id].length;row($('pedQueues'),[e.way+(e===streets[0]?' · A':e===streets[1]?' · B':''),fmt(q)+'명',model.capOf(e)+'명',model.closed(e,states)?'진입 불가':Math.floor(q/model.capOf(e))*lib.STEP+'초']);}
}
function advance(){
 if(!enabled||!model)return;
 notice='';model.step(g.getStates());
 const a=model.metrics(model.baseline,g.getStates()),b=model.metrics(model.adaptive,g.getStates());
 if(a.complete&&b.complete){notice='두 모델 대피 완료';pause();}
 else if(a.time>=model.duration&&[a,b].every(m=>m.transit===0&&m.queue===0)){notice='대피 완료 또는 경로 단절로 정지 · 센서 상태를 바꾸고 계속할 수 있습니다.';pause();}
 if(a.time>=14400){notice='4시간 모의 시간 도달 · 일시정지';pause();}
 render();
}
function play(){
 if(timer!==null){pause();return}if(dirty)reset();
 notice='';$('pedPlay').textContent='일시정지';timer=setInterval(advance,5000/Number($('pedSpeed').value));render();
}
$('pedPlay').onclick=play;$('pedStep').onclick=()=>{pause();if(dirty)reset();advance()};$('pedReset').onclick=reset;$('pedApply').onclick=reset;
$('pedSpeed').onchange=()=>{if(timer!==null){pause();play()}};
document.querySelectorAll('[name=pedMode]').forEach(e=>e.onchange=()=>{if(e.checked){mode=e.value;render()}});
function prepareAdd(){if(dirty)reset()}
$('pedAddBlock').onclick=()=>{prepareAdd();model.injectBlock(Number($('pedBlock').value));notice='블록 '+model.origins[Number($('pedBlock').value)].id+' 5명 예약 · 다음 5초에 투입';render()};
function addRoad(e){prepareAdd();const success=model.injectRoad(e.id,5,g.getStates());notice=success?e.way+' 5명 예약 · 다음 5초에 투입':'통제·미확인 구간에는 투입할 수 없습니다.';render()}
$('pedAddWest').onclick=$('pedQuickWest').onclick=()=>addRoad(streets[0]);$('pedAddEast').onclick=$('pedQuickEast').onclick=()=>addRoad(streets[1]);
$('pedPreset').onclick=()=>{
 if($('demoToggle').getAttribute('aria-pressed')!=='true')$('demoToggle').click();
 for(const [i,v] of [930,315,919,906].entries()){const el=$('demo'+i);el.value=v;el.oninput()}
 $('pedMean').value=0;$('pedMean').oninput();$('pedCap').value=1;$('pedDuration').value=60;$('pedTarget').value='n22';
 reset();$('routeFrom').value='n40';$('routeFrom').onchange();notice='동북 진입로 → 중앙 대피광장 · B +5명 버튼을 4회, +5초 후 경로 비교';render();$('pedStrip').scrollIntoView({behavior:'smooth',block:'start'});
};
$('pedBack').onclick=()=>$('pedStrip').scrollIntoView({behavior:'smooth',block:'start'});
$('pedToggle').onclick=()=>{
 enabled=!enabled;$('pedToggle').setAttribute('aria-pressed',String(enabled));$('pedStrip').hidden=!enabled;$('pedPanel').hidden=!enabled;
 if(enabled){if(!model)reset();else render();g.redraw()}
 else{pause();g.setPedestrian(null);g.redraw()}
};
$('adminTab').addEventListener('click',()=>{if(timer!==null){pause();notice='관리자 페이지 이동으로 일시정지';}});
$('mapTab').addEventListener('click',()=>{if(enabled)render()});
})();
