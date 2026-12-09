"use strict";
const $ = (id) => document.getElementById(id);
let board = null;
const number = (value) => value == null ? '비공개' : new Intl.NumberFormat('ko-KR').format(value);
const compact = (value) => value == null ? '—' : new Intl.NumberFormat('ko-KR', {notation:'compact',maximumFractionDigits:1}).format(value);
const date = (value) => new Date(value).toLocaleString('ko-KR', {timeZone:'Asia/Seoul',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const node = (tag, className, text) => {const el=document.createElement(tag);if(className)el.className=className;if(text!=null)el.textContent=text;return el;};
const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id);
function cited(text){
  const p=node('p');const pattern=/\[([A-Za-z0-9_-]+)\]/g;let at=0;
  for(const match of String(text).matchAll(pattern)){
    p.append(document.createTextNode(text.slice(at,match.index)));
    const a=node('a','evidence-ref',`[${match[1]}]`);a.href=`#evidence-${match[1]}`;
    a.addEventListener('click',e=>{e.preventDefault();const target=document.getElementById(`evidence-${match[1]}`);if(target){const panel=target.closest('details');if(panel)panel.open=true;target.scrollIntoView({block:'nearest',behavior:'smooth'});}});
    p.append(a);at=match.index+match[0].length;
  }
  p.append(document.createTextNode(String(text).slice(at)));return p;
}
function duration(seconds) {if(seconds==null)return '';const h=Math.floor(seconds/3600);const m=Math.floor(seconds%3600/60);const s=String(seconds%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${s}`:`${m}:${s}`;}
function external(id,text){const a=node('a','external',text);a.href=`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;a.target='_blank';a.rel='noopener noreferrer';return a;}
function comparePanel(video){
 const c=video.comparisonStudy;const panel=node('section','comparison-study');
 panel.append(node('span','pill','고조회 / 저조회 비교'),node('h3',null,c.headline),node('p',null,c.takeaway));
 const max=Math.max(...c.controls.map(x=>x.views));
 for(const row of c.controls){const item=node('article','comparison-row');const link=external(row.id,row.label+' · '+row.title+' ↗');item.append(link,node('strong',null,number(row.views)+'회'));
 const track=node('div','bar-track');const bar=node('div','bar-fill '+row.role);bar.style.width=(row.views/max*100)+'%';track.append(bar);item.append(track,node('small',null,`게시 ${date(row.publishedAt)} · 경과 ${((new Date(c.collectedAt)-new Date(row.publishedAt))/3600000).toFixed(1)}시간 · ${row.duration}초 · 조회 1천 회당 좋아요 ${(row.likes/row.views*1000).toFixed(2)}건`));panel.append(item);}
 panel.append(node('p','analysis-provenance',`비교군 수집 ${date(c.collectedAt)} KST · 막대는 누적 조회수의 선형 비율 · 고/저는 이 쌍 안의 상대적 구분`));
 const grid=node('div','finding-grid');for(const f of c.findings){const box=node('article');box.append(node('b',null,f.label),node('p',null,f.text));grid.append(box);}panel.append(grid);
 const limits=node('details','evidence-panel');limits.append(node('summary',null,'선정 기준·해석 한계·장면 근거'),node('p',null,c.selection),node('p',null,c.limit));
 for(const e of c.scenes){const a=external(e.id,`${e.label} · ${duration(Math.floor(e.startMs/1000))} 장면 ↗`);a.href+=`&t=${Math.floor(e.startMs/1000)}`;limits.append(a,node('p',null,e.text));}const pool=node('details','evidence-panel');pool.append(node('summary',null,'검토한 후보 목록 '+c.selectionPool.length+'편'));for(const v of c.selectionPool){pool.append(external(v.id,v.title+' · '+number(v.views)+'회'));}limits.append(pool);panel.append(limits);return panel;
}
function renderResearch(){const container=$('research-cards');container.replaceChildren();for(const v of board.videos.filter(v=>v.comparisonStudy)){const c=v.comparisonStudy;const card=node('article','research-card');const img=node('img');img.src=v.thumbnail;img.alt='';card.append(img,node('span','pill',v.channel),node('h3',null,c.headline),node('p',null,c.takeaway));const button=node('button','secondary','비교 결과 읽기 ↗');button.addEventListener('click',()=>details(v));card.append(button);container.append(card);}}
function details(video){
  $('detail-title').textContent=video.title;$('detail-channel').textContent=video.channel;
  const body=$('detail-body');body.replaceChildren();
  if(video.comparisonStudy)body.append(comparePanel(video));
  body.append(node('h3',null,'확인된 공개 지표'),node('p',null,`조회 ${number(video.views)} · 좋아요 ${number(video.likes)} · 댓글 ${number(video.comments)}`));
  body.append(node('p',null,`게시 ${date(video.publishedAt)} · 수집 ${date(board.collectedAt)} (한국 시간)`));
  body.append(node('div','callout',video.growthStatus==='measured'?`관측 구간의 시간당 조회 증가: ${number(video.viewsPerHour)}회. 인기 원인은 영상 분석 및 비교 검증이 필요합니다.`:'증가 속도는 아직 계산하지 않았습니다. 누적 조회수만으로 현재 급상승을 확정하지 않습니다.'));
  body.append(node('h3',null,'왜 화제가 되었을까?'));
  if(video.miStatus==='complete' && video.analysis){
    body.append(node('p','analysis-provenance',`MI 장면 분석 · ${video.analysisModel || 'Qwen'} 초안·근거 검토 · 분석 기준 ${date(video.analysisSnapshotAt || video.analyzedAt)} KST`));
    const analysis=video.analysis;
    if(analysis.researchVersion===2){
      const verdict=node('div','research-verdict');verdict.append(node('b',null,'현재 판단 · 공유 확산은 미확인'),cited(analysis.verdict));body.append(verdict);
      body.append(node('h3',null,'인기를 설명하는 가설과 경쟁 설명'));
      const theories={arousal:'감정 각성',curiosity:'정보 격차',distribution:'내용 외 요인',structural:'구조적 바이럴',platform:'선택·시청·만족'};
      for(const mechanism of analysis.mechanisms || []){
        const card=node('details','mechanism');card.append(node('summary',null,mechanism.title));card.append(node('span','pill',mechanism.stage),node('h4',null,mechanism.title));
        const theory=node('a','theory-link',`${theories[mechanism.theory]||'연구 이론'} · 이론과 적용 한계 ↗`);theory.href=`./method.html#${encodeURIComponent(mechanism.theory)}`;theory.target='_blank';theory.rel='noopener noreferrer';card.append(theory);
        for(const [label,key] of [['어떻게 작동할 수 있나','claim'],['어떤 근거가 있나','support'],['다르게 설명하면','alternative'],['무엇을 보면 판별되나','test']])card.append(node('b','mechanism-label',label),cited(mechanism[key]));
        body.append(card);
      }
    }
    for(const [label,key] of [['관측 결과와 반응 분포','observation'],['종합 해석','hypothesis'],['비교로 확인해야 할 것','comparison'],['판단의 한계와 다음 관측','limitations']]){body.append(node('h3',null,label),cited(analysis[key] || '추가 검토가 필요합니다.'));}
    const methodLink=node('a','theory-link','전체 연구 방법·출처 보기 ↗');methodLink.href='./method.html';methodLink.target='_blank';methodLink.rel='noopener noreferrer';body.append(methodLink);
    if(Array.isArray(video.evidence)&&video.evidence.length){
      const panel=node('details','evidence-panel');panel.append(node('summary',null,`분석 근거 ${video.evidence.length}개 펼쳐보기`),node('p','analysis-provenance','MI 장면 요약은 자동 인식 결과입니다. 인물명·자막 등에 오류가 있을 수 있으므로 원본과 함께 확인하세요. 댓글은 표본이며 전체 시청자의 반응을 대표하지 않습니다.'));
      const labels={mi_scene:'MI 장면',metric:'관측 지표',comment:'댓글 표본',method:'분석 범위',comparison_metadata:'참고 영상'};
      for(const item of video.evidence){
        if(!/^[A-Za-z0-9_-]+$/.test(item.id))continue;
        const entry=node('article','evidence-entry');entry.id=`evidence-${item.id}`;entry.append(node('b',null,`${labels[item.type]||'근거'} · ${item.id}`),node('p',null,item.text));
        if(validId(item.sourceVideoId)){
          const a=external(item.sourceVideoId,item.type==='mi_scene'?`장면 확인 ${duration(Math.floor(item.startMs/1000))} ↗`:'YouTube 원문 확인 ↗');
          if(item.type==='mi_scene'&&Number.isFinite(item.startMs))a.href+=`&t=${Math.floor(item.startMs/1000)}`;
          entry.append(a);
        }
        panel.append(entry);
      }
      body.append(panel);
    }
  }else{
    body.append(node('p',null,'MI 영상 분석 대기 중입니다. 분석이 완료되면 장면·대사 근거와 인기 요인 가설을 이곳에서 확인할 수 있습니다.'));
    body.append(node('h3',null,'분석할 내용'));
    const ul=node('ul');for(const text of ['첫 장면이 주목을 끄는 방식','이야기의 전개와 반전·보상','댓글에서 반복되는 반응','유사 영상과 비교한 차이'])ul.append(node('li',null,text));body.append(ul);
  }
  body.append(external(video.id,'YouTube에서 영상 보기 ↗'));
  $('detail').showModal();
}
function render(){
  if(!board)return;
  renderResearch();
  const q=$('query').value.trim().toLocaleLowerCase();const length=$('length').value;
  const videos=board.videos.filter(v=>validId(v.id)&&`${v.title} ${v.channel}`.toLocaleLowerCase().includes(q)&&(length==='all'||(v.durationSeconds!=null&&(length==='short'?v.durationSeconds<=180:v.durationSeconds>180))));
  const sort=$('sort').value;
  videos.sort((a,b)=>sort==='analysis'?(Number(b.miStatus==='complete')-Number(a.miStatus==='complete')||a.rank-b.rank):sort==='growth'?(b.viewsPerHour??-1)-(a.viewsPerHour??-1):sort==='views'?(b.views??-1)-(a.views??-1):sort==='new'?new Date(b.publishedAt)-new Date(a.publishedAt):a.rank-b.rank);
  const list=$('videos');list.replaceChildren();
  if(!videos.length){list.append(node('p','empty','조건에 맞는 영상이 없습니다. 검색어나 길이 조건을 바꿔보세요.'));return;}
  for(const v of videos){
    const row=node('article','video');row.append(node('span','rank',String(v.rank).padStart(2,'0')));
    const thumb=node('a','thumb');thumb.href=`https://www.youtube.com/watch?v=${v.id}`;thumb.target='_blank';thumb.rel='noopener noreferrer';thumb.setAttribute('aria-label',`${v.title} YouTube에서 보기`);
    if(typeof v.thumbnail==='string'&&v.thumbnail.startsWith('https://i.ytimg.com/')){const img=node('img');img.src=v.thumbnail;img.alt='';img.loading='lazy';thumb.append(img);}thumb.append(node('span','duration',duration(v.durationSeconds)));row.append(thumb);
    const info=node('div');const title=node('a','video-title',v.title);title.href=thumb.href;title.target='_blank';title.rel='noopener noreferrer';info.append(title,node('p','channel',v.channel),node('span','published',`게시 ${date(v.publishedAt)}`));row.append(info);
    const metrics=node('div','numbers');metrics.append(node('strong',null,compact(v.views)),node('small',null,'누적 조회수'),node('small',null,v.growthStatus==='measured'?`+${compact(v.viewsPerHour)} / 시간`:v.growthStatus==='corrected'?'조회수 보정 감지':'증가 속도 수집 중'));row.append(metrics);
    const actions=node('div','actions');actions.append(node('span','pill',v.miStatus==='complete'?'MI 분석 완료':'MI 분석 대기'));const button=node('button','analysis-button','분석 상세 ↗');button.addEventListener('click',()=>details(v));actions.append(button);row.append(actions);list.append(row);
  }
}
async function load(){
  $('refresh').disabled=true;
  try{const response=await fetch(`./data/board.json?t=${Date.now()}`,{cache:'no-store'});if(!response.ok)throw new Error('fetch');const data=await response.json();if(data.schemaVersion!==1||!Array.isArray(data.videos))throw new Error('schema');board=data;
    $('total').textContent=board.videos.length;$('measured').textContent=board.videos.filter(v=>v.growthStatus==='measured').length;$('analyzed').textContent=board.videos.filter(v=>v.miStatus==='complete').length;$('region').textContent=board.region;
    $('updated').textContent=`${date(board.collectedAt)} KST · ${board.source}`;
    const stale=Date.now()-new Date(board.collectedAt).getTime()>86400000;
    $('notice').textContent=stale?'마지막 수집 후 24시간이 지났습니다. 현재 실시간 순위와 다를 수 있습니다.': '한국 지역 인기 차트에서 수집한 후보입니다. 3분 이하 필터는 영상 길이 기준이며 Shorts 여부를 확정하지 않습니다. 증가 속도는 15분 이상 간격의 관측이 필요합니다.';
    render();
  }catch{board=null;$('updated').textContent='데이터 연결 확인 필요';$('videos').replaceChildren(node('p','empty','결과를 불러오지 못했습니다. 잠시 후 결과 새로고침을 눌러주세요.'));}
  finally{$('refresh').disabled=false;}
}
for(const id of ['query','length','sort'])$(id).addEventListener(id==='query'?'input':'change',render);
$('refresh').addEventListener('click',load);$('close').addEventListener('click',()=>$('detail').close());
$('detail').addEventListener('click',e=>{if(e.target===$('detail')){const r=$('detail').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('detail').close();}});
load();
