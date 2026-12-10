"use strict";
const el = id => document.getElementById(id);
const day = 86400;
function clock(seconds) {
  const s = ((seconds % day) + day) % day;
  return [Math.floor(s/3600), Math.floor(s/60)%60].map(n => String(n).padStart(2,"0")).join(":");
}
function seconds(text) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(text)) throw Error("시각 형식은 HH:MM 또는 HH:MM:SS입니다.");
  const [h,m,s=0] = text.split(":").map(Number);
  return h*3600+m*60+s;
}
function parseRows(text) {
  const [header,...lines] = text.trim().split(/\r?\n/);
  if (header.trim() !== "time,rating" || !lines.length) throw Error("CSV 첫 줄은 time,rating이며 최소 한 분의 자료가 필요합니다.");
  let rollover = 0;
  return lines.map((line,i) => {
    const fields = line.trim().split(",").map(v => v.trim());
    const start = seconds(fields[0]);
    if (fields.length !== 2 || start%60 || !/^\d+(\.\d+)?$/.test(fields[1]) || Number(fields[1])>100) throw Error("CSV 시각은 분 단위, 시청률은 0~100 사이의 숫자로 입력하세요.");
    if (i && start < seconds(lines[i-1].trim().split(",")[0].trim())) {
      if (rollover || start>3600 || seconds(lines[i-1].trim().split(",")[0].trim())<23*3600) throw Error("CSV를 방송 시각순으로 정렬하세요.");
      rollover=day;
    }
    if (i && start===seconds(lines[i-1].trim().split(",")[0].trim())) throw Error("중복된 분이 있습니다.");
    return {t:start+rollover,v:Number(fields[1])};
  });
}
function parseScenes(data) {
  if (!Array.isArray(data.sceneSummaries)) throw Error("NAVER MI sceneSummaries 배열이 필요합니다.");
  const scenes=data.sceneSummaries.map(s=>({a:s.startMs/1000,b:s.endMs/1000,text:s.sceneSummary?.description})).filter(s=>Number.isFinite(s.a)&&s.a>=0&&Number.isFinite(s.b)&&s.b>s.a&&typeof s.text==="string"&&s.text.trim());
  if (!scenes.length) throw Error("시간과 설명이 있는 장면이 없습니다.");
  return scenes;
}
let origin=21*3600;
let rows=[4.2,4.3,4.2,4.5,5.2,5.4,5.3,5.0].map((v,i)=>({t:origin+60*i,v}));
let scenes=["진행자가 오늘의 도전을 소개한다.","도전자가 마지막 문제를 받고 답을 고민한다.","정답 공개 직전, 화면이 가족의 표정으로 전환된다.","정답 발표 뒤 관객의 반응과 다음 회 예고가 이어진다."].map((text,i)=>({a:i*120,b:(i+1)*120,text}));
let demo=true, mediaURL="", selected=4;
const delta=i=>i>0 && rows[i].t-rows[i-1].t===60 ? rows[i].v-rows[i-1].v : null;
const strongest=()=>rows.reduce((best,_,i)=>delta(i)!==null && (best<0 || Math.abs(delta(i))>Math.abs(delta(best))+1e-9)?i:best,-1);
const x=t=>rows.length===1?360:52+650*(t-rows[0].t)/(rows.at(-1).t-rows[0].t);
function draw(){
  const lo=Math.min(...rows.map(r=>r.v)), hi=Math.max(...rows.map(r=>r.v));
  const y=v=>hi===lo?82:145-122*(v-lo)/(hi-lo);
  const path=rows.map((r,i)=>(i && delta(i)!==null?"L":"M")+x(r.t)+" "+y(r.v)).join(" ");
  const r=rows[selected];
  el("plot").innerHTML='<path d="'+path+'" style="stroke:#226749;stroke-width:3;fill:none"/><path d="M'+x(r.t)+' 10v145" style="stroke:#a6bcae;stroke-dasharray:4 4"/><circle cx="'+x(r.t)+'" cy="'+y(r.v)+'" r="6" style="fill:#226749"/>'+[...new Set([lo,hi])].map(v=>'<text x="2" y="'+(y(v)+4)+'" style="fill:#325a46;stroke:none;font-size:14px">'+v+'%</text>').join("");
}
function render(){
  const r=rows[selected], blind=el("blind").checked, diff=delta(selected);
  el("minute").max=rows.length-1; el("minute").value=selected;
  el("minute").setAttribute("aria-valuetext",clock(r.t));
  el("clock").textContent=clock(r.t); el("first").textContent=clock(rows[0].t); el("last").textContent=clock(rows.at(-1).t);
  for(const id of ["plotArea","metric","change","jump"]) el(id).hidden=blind;
  el("guess").hidden=!blind; el("jump").disabled=strongest()<0;
  el("metric").textContent=r.v+"%";
  el("change").textContent=diff===null?"직전 분 측정값 없음":"직전 분 대비 "+(diff>0?"+":"")+Number(diff.toFixed(3))+"%p";
  const start=r.t-origin, hits=scenes.filter(s=>s.a<start+60 && s.b>start);
  el("sceneSource").textContent=demo?"가상 장면 예시":"NAVER MI · 선택한 분과 겹친 장면";
  el("scenes").replaceChildren(...hits.map(s=>{const li=document.createElement("li");li.textContent=s.text;return li;}));
  el("hint").textContent=hits.length?"":"이 분에 겹치는 장면 요약이 없습니다.";
  draw();
}
function select(i,seek){
  selected=i; render();
  const p=el("player"), offset=rows[i].t-origin;
  if(seek && mediaURL && Number.isFinite(p.duration)){
    if(offset+60<=0 || offset>=p.duration){p.pause();el("hint").textContent+=" 선택한 분은 영상 범위 밖입니다.";return;}
    p.currentTime=Math.max(0,offset);
  }
}
el("minute").oninput=e=>select(Number(e.target.value),true);
el("blind").onchange=render;
el("jump").onclick=()=>select(strongest(),true);
el("plot").onclick=e=>{
  const svg=el("plot"), point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  select(rows.reduce((best,r,i)=>Math.abs(x(r.t)-point.x)<Math.abs(x(rows[best].t)-point.x)?i:best,0),true);
};
el("player").ontimeupdate=e=>{
  const t=origin+e.target.currentTime;
  const i=rows.findIndex(r=>r.t<=t && t<r.t+60);
  if(i>=0 && i!==selected)select(i,false);
  if(i<0)el("hint").textContent="현재 영상 시점의 시청률 자료가 없습니다.";
};
el("importForm").onsubmit=async e=>{
  e.preventDefault();
  try{
    const data=parseRows(await el("csv").files[0].text()), clips=parseScenes(JSON.parse(await el("mi").files[0].text()));
    let start=seconds(el("origin").value);
    if(start-data[0].t>day/2)start-=day;
    if(data[0].t-start>day/2)start+=day;
    if(!data.some(r=>clips.some(s=>s.a<r.t-start+60 && s.b>r.t-start)))throw Error("겹치는 장면이 없습니다. 영상 첫 프레임의 방송 시각을 확인하세요.");
    const file=el("media").files[0], p=el("player");
    p.pause();p.removeAttribute("src");p.load();if(mediaURL)URL.revokeObjectURL(mediaURL);
    rows=data;scenes=clips;origin=start;demo=false;mediaURL=file?URL.createObjectURL(file):"";
    p.hidden=!file;
    if(file){p.onloadedmetadata=()=>select(selected,true);p.onerror=()=>{el("status").textContent="영상을 재생할 수 없습니다. 브라우저에서 지원하는 파일을 선택하세요.";};p.src=mediaURL;}
    el("source").textContent="불러온 방송 자료";el("status").textContent=rows.length+"개 분당 관측값 · "+scenes.length+"개 장면";
    select(0,false);
  }catch(error){el("status").textContent="자료 적용 실패 · "+error.message;}
};
render();
