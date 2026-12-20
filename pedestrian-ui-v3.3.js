(function(){
'use strict';
const g=window.FloodMap,lib=window.HydroPedestrian;if(!g||!lib)return;
const $=id=>document.getElementById(id),fmt=n=>n.toLocaleString('ko-KR'),clock=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
let enabled=false,model=null,timer=null,mode='adaptive',notice='',dirty=false,suppress=false;
const fields=['pedSeed','pedDuration','pedMean','pedCap','pedBurstStart','pedBurstLength','pedBurstFactor'];
fields.forEach(id=>$(id).oninput=()=>{dirty=true});
function num(id,min,max,step=1){const e=$(id),v=Number(e.value),n=Math.min(max,Math.max(min,Number.isFinite(v)?Math.round(v/step)*step:min));e.value=n;return n}
function pause(){if(timer!==null)clearInterval(timer);timer=null;$('pedPlay').textContent='시작 / 계속';}
function label(id){return $(id).selectedOptions[0]?.text||$(id).value}
function reset(reason='새 실험 준비 · 시작하거나 출발지에 인원을 추가하세요.'){
 pause();model=lib.makeModel(g,{policy:g.getPolicy(),source:$('routeFrom').value,target:$('routeTo').value,seed:num('pedSeed',0,4294967295),duration:num('pedDuration',5,600,5),mean:num('pedMean',0,60),capacity:num('pedCap',1,50),burstStart:num('pedBurstStart',0,600,5),burstLength:num('pedBurstLength',0,600,5),burstFactor:num('pedBurstFactor',1,5,.5)});
 dirty=false;notice=reason;render();
}
function row(body,values){const tr=document.createElement('tr');for(const value of values){const td=document.createElement('td');td.textContent=value;tr.append(td)}body.append(tr)}
function render(){
 if(!enabled||!model)return;
 const states=g.getStates(),w=model[mode],a=model.metrics(model.baseline,states),b=model.metrics(model.adaptive,states),m=mode==='adaptive'?b:a;
 const invalid=model.source===model.target;
 for(const id of ['pedPlay','pedStep','pedQuickAdd','pedQuickAdd20','pedAddPeople'])$(id).disabled=invalid;
 $('pedEndpoints').textContent=label('routeFrom')+' → '+label('routeTo');
 $('pedClock').textContent=clock(w.time);
 const sourceWaiting=w.holding.filter(p=>p.node===model.source).length+Object.values(w.queues).reduce((sum,q)=>sum+q.filter(p=>p.node===model.source).length,0);
 $('pedStatus').textContent=invalid?'출발지와 목적지를 다르게 지정해 주세요.':'발생 '+fmt(m.spawned)+'명 (수동 '+fmt(m.manual)+') · 출발 대기 '+fmt(sourceWaiting)+'명 · 이동 '+fmt(m.transit)+'명 · 도로 대기 '+fmt(m.queue)+'명 · 도착 '+fmt(m.arrived)+'명 · 혼잡 우회 '+fmt(m.detours)+'명'+(notice?' | '+notice:'');
 g.setPedestrian({source:model.source,target:model.target,world:w,capacity:model.capOf,name:mode==='adaptive'?'침수 + 혼잡':'침수만 · 대기 미반영 최적화',routeFor(from,to,s){
   const r=model.shortest(from,to,s,mode==='adaptive'?w.queues:null,mode==='adaptive'?model.forecast(w,s):{});
   if(r&&mode==='baseline'){r.waiting=r.path.reduce((t,e)=>t+Math.floor(w.queues[e.id].length/model.capOf(e))*lib.STEP,0);r.seconds=r.walking+r.waiting;r.minutes=Math.ceil(r.seconds/60)}return r;
 }});
 $('pedMetrics').replaceChildren();
 const rows=[
 ['통행 모드',model.policy==='normal'?'정상만':'주의 포함',model.policy==='normal'?'정상만':'주의 포함'],['총 발생 인원',a.spawned,b.spawned],['난수 발생 인원',a.random,b.random],['수동 투입 인원',a.manual,b.manual],['대피 완료 인원',a.arrived,b.arrived],['현재 도로 대기',a.queue,b.queue],['최대 전체 대기 인원',a.peak,b.peak],['최대 단일 도로 대기',a.peakRoad,b.peakRoad],['누적 도로 대기 (인·초)',a.waited,b.waited],['현재 이동 중',a.transit,b.transit],['경로 배정 대기',a.holding,b.holding],['혼잡으로 비최단 경로 선택',a.detours,b.detours],['대기 중 경로 재배정 (회)',a.rerouted,b.rerouted],['출발–목적지 연결',a.cut?'단절':'연결',b.cut?'단절':'연결'],
 ['누적 이동 거리 (m)',a.walked,b.walked],['완료자 평균 거리 (m)',a.avgDistance===null?'—':Math.round(a.avgDistance),b.avgDistance===null?'—':Math.round(b.avgDistance)],
 ['전체 대피 완료 시간',a.complete?clock(a.lastArrival):'미완료',b.complete?clock(b.lastArrival):'미완료']
 ];
 for(const r of rows)row($('pedMetrics'),r.map(v=>typeof v==='number'?fmt(v):v));
 const delta=b.walked-a.walked;
 $('pedDelta').textContent=a.complete&&b.complete?'완료 비교 · 혼잡 반영 추가 보행 거리 '+(delta>=0?'+':'')+fmt(delta)+' m · 대피 완료 시간 차이 '+(b.lastArrival>=a.lastArrival?'+':'')+fmt(b.lastArrival-a.lastArrival)+'초':'진행 중 · 누적 이동 거리 차이 '+(delta>=0?'+':'')+fmt(delta)+' m (완료 인원이 달라 최종 비교는 보류)';
 $('pedQueues').replaceChildren();
 const walking={};for(const t of w.transit)walking[t.edge.id]=(walking[t.edge.id]||0)+1;
 const showing=[...g.edges].sort((x,y)=>w.queues[y.id].length-w.queues[x.id].length||(walking[y.id]||0)-(walking[x.id]||0)).filter(e=>w.queues[e.id].length||walking[e.id]||w.passed[e.id]);
 for(const e of showing.slice(0,15)){const q=w.queues[e.id].length;row($('pedQueues'),[e.way,fmt(q)+'명',fmt(walking[e.id]||0)+'명',fmt(w.passed[e.id]||0)+'명'])}
 if(!showing.length)row($('pedQueues'),['—','0명','0명','0명']);
}
function advance(){
 if(!enabled||!model||model.source===model.target)return;
 notice='';model.step(g.getStates());
 const a=model.metrics(model.baseline,g.getStates()),b=model.metrics(model.adaptive,g.getStates());
 if(a.complete&&b.complete){notice='두 모델 대피 완료';pause()}
 else if(a.time>=model.duration&&[a,b].every(m=>m.transit===0&&m.queue===0)){notice='대피 완료 또는 경로 단절로 정지 · 센서 상태 변경 후 계속';pause()}
 if(a.time>=14400){notice='4시간 모의 시간 도달 · 일시정지';pause()}
 render();
}
function play(){
 if(timer!==null){pause();return}if(model.source===model.target)return;
 notice=dirty?'설정 변경은 설정 적용 후 반영됩니다.':'';$('pedPlay').textContent='일시정지';timer=setInterval(advance,5000/Number($('pedSpeed').value));render();
}
$('pedPlay').onclick=play;$('pedStep').onclick=()=>{pause();advance()};$('pedReset').onclick=()=>reset();$('pedApply').onclick=()=>reset();
$('pedSpeed').onchange=()=>{if(timer!==null){pause();play()}};
document.querySelectorAll('[name=pedMode]').forEach(e=>e.onchange=()=>{if(e.checked){mode=e.value;render()}});
function add(count){
 if(!model||model.source===model.target)return;
 const n=model.inject(count);notice=fmt(n)+'명 출발지에 추가 · 다음 5초에 도로 배정';render();
}
$('pedQuickAdd').onclick=()=>add(5);$('pedQuickAdd20').onclick=()=>add(20);$('pedAddPeople').onclick=()=>add(num('pedManualCount',1,500));
window.onPedPolicyChange=()=>{if(enabled)reset('통행 모드 변경 · 동일 조건 비교를 위해 실험을 초기화했습니다.')};
window.onPedRouteChange=()=>{if(enabled&&!suppress&&(!model||model.source!==$('routeFrom').value||model.target!==$('routeTo').value))reset('출발지 또는 목적지가 변경되어 실험을 초기화했습니다.')};
$('pedPreset').onclick=()=>{
 if($('demoToggle').getAttribute('aria-pressed')!=='true')$('demoToggle').click();
 for(const [i,v] of [930,810,919,906].entries()){const el=$('demo'+i);el.value=v;el.oninput()}
 $('pedMean').value=0;$('pedCap').value=2;$('pedDuration').value=60;$('pedManualCount').value=100;
 suppress=true;$('routeFrom').value='n22';$('routeFrom').onchange();$('routeTo').value='n31';$('routeTo').onchange();suppress=false;
 reset('중앙 대피광장 → 해온시장 · +20명 5회 또는 100명 수동 투입 후 +5초');$('pedStrip').scrollIntoView({behavior:'smooth',block:'start'});
};
$('pedBack').onclick=()=>$('pedStrip').scrollIntoView({behavior:'smooth',block:'start'});
$('pedToggle').onclick=()=>{
 enabled=!enabled;$('pedToggle').setAttribute('aria-pressed',String(enabled));$('pedStrip').hidden=!enabled;$('pedPanel').hidden=!enabled;
 if(enabled){if(!model||model.source!==$('routeFrom').value||model.target!==$('routeTo').value||model.policy!==g.getPolicy())reset();else render();g.redraw()}
 else{pause();g.setPedestrian(null);g.redraw()}
};
$('adminTab').addEventListener('click',()=>{if(timer!==null){pause();notice='관리자 페이지 이동으로 일시정지';}});
$('mapTab').addEventListener('click',()=>{if(enabled)render()});
})();
