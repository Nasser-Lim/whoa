"use strict";
const $ = (id) => document.getElementById(id);
let board = null;
let synthesis = null;
let sceneComparisons = null;
const number = (value) => value == null ? '비공개' : new Intl.NumberFormat('ko-KR').format(value);
const compact = (value) => value == null ? '—' : new Intl.NumberFormat('ko-KR', {notation:'compact',maximumFractionDigits:1}).format(value);
const date = (value) => new Date(value).toLocaleString('ko-KR', {timeZone:'Asia/Seoul',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const node = (tag, className, text) => {const el=document.createElement(tag);if(className)el.className=className;if(text!=null)el.textContent=text;return el;};
const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id);
const roleLabel = role => role==='high'?'대박 사례':role==='low'?'폭망 사례':'분석 대상';
function captureFrame(capture){
 const frame=node('span','capture-image');
 if(!capture||!/^\.\/assets\/scenes\/[A-Za-z0-9_-]+\.jpg$/.test(capture.image)||![0,1,2].includes(capture.column))return frame;
 const img=node('img');img.src=capture.image;img.alt=capture.alt;img.width=capture.width*3;img.height=capture.height;img.loading='lazy';img.decoding='async';img.style.left=`${-100*capture.column}%`;frame.append(img);return frame;
}
function cited(text){
  const p=node('p');const pattern=/\[([A-Za-z0-9_-]+)\]/g;let at=0;
  for(const match of String(text).matchAll(pattern)){
    p.append(document.createTextNode(text.slice(at,match.index)));
    const a=node('a','evidence-ref',`[${match[1]}]`);a.href=`#evidence-${match[1]}`;
    a.addEventListener('click',e=>{e.preventDefault();const target=document.getElementById(`evidence-${match[1]}`);if(target){let panel=target.parentElement;while(panel){if(panel.tagName==='DETAILS')panel.open=true;panel=panel.parentElement;}target.scrollIntoView({block:'nearest',behavior:'smooth'});}});
    p.append(a);at=match.index+match[0].length;
  }
  p.append(document.createTextNode(String(text).slice(at)));return p;
}
function duration(seconds) {if(seconds==null)return '';const h=Math.floor(seconds/3600);const m=Math.floor(seconds%3600/60);const s=String(seconds%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${s}`:`${m}:${s}`;}
function external(id,text){const a=node('a','external',text);a.href=`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;a.target='_blank';a.rel='noopener noreferrer';return a;}
const presentation = {
  ZW6yxa1uVLw: {name:'스파이더맨', headline:'액션 전에 가족의 시간을 쌓는다', brief:'가족의 기억에서 아버지 구출로, 다른 우주와 또 다른 자신과의 대치로 이어집니다.',
    points:[['공통점','가족의 일상에서 위기로','나이팅게일의 대박·폭망 사례 영상도 가족과 위기를 연결합니다. 감정 서사만으로 조회 격차를 설명하기 어렵습니다.'],['차이','구체적인 감상과 기다림','댓글 60개 중 기다림 21건, 작화·음악 등 세부 감상 13건. 팬이 반응하는 지점이 구체적입니다.'],['해석','유입과 감상을 따로 확인','기존 팬의 관심은 유입 동기, 세부 연출은 감상 동기일 수 있습니다. 실제 기여도는 미확인입니다.']]},
  dqxmkJU2FA8: {name:'고질라×콩', headline:'아는 강자의 패배에서 시작하는 위기', brief:'가면 집단·낯선 여성의 공포와 달리, 쓰러진 콩과 사라진 고질라가 출발점입니다.',
    points:[['공통점','폭망 사례 영상도 궁금증은 있다','패닉 케어풀리와 리메인 모두 미해결 질문을 제시합니다. 궁금증의 존재만으로 성과를 가르기 어렵습니다.'],['차이','아는 캐릭터가 위기에 처한다','팬이 아는 강자의 위기라는 점이 다릅니다. 댓글에는 비판·우려 13건과 농담도 함께 나타납니다.'],['해석','관심이 모두 호평은 아니다','기대와 불만이 함께 대화를 만들었을 수 있습니다. 댓글 참여가 실제 공유로 이어졌는지는 미확인입니다.']]}
};
function fold(label,...children){const d=node('details','disclosure');d.append(node('summary',null,label),...children);return d;}
function movieTitle(text){const m=text.match(/\[([^\]]+)\]/);return m?m[1]:text;}
function videoThumb(row){const a=external(row.id,'');a.className='compare-thumb';a.setAttribute('aria-label',`${row.title} YouTube에서 보기`);const img=node('img');img.src=`https://i.ytimg.com/vi/${row.id}/mqdefault.jpg`;img.alt=row.title;img.loading='lazy';img.width=320;img.height=180;a.append(img,node('span','duration',duration(row.duration)));return a;}
function filmstrip(c,showAge=false){const strip=node('div','filmstrip');for(const row of c.controls){const tile=node('div',`film-tile ${row.role}`);tile.append(videoThumb(row),node('span','role-tag',row.label.replace(' 비교군','')),node('b','film-name',row.shortTitle||movieTitle(row.title)),node('strong','film-views',compact(row.views)+'회'));if(showAge){const hours=(new Date(c.collectedAt)-new Date(row.publishedAt))/3600000;tile.append(node('small','film-age',hours<48?`공개 후 ${hours.toFixed(1)}시간`:`공개 후 ${(hours/24).toFixed(1)}일`));}strip.append(tile);}return strip;}
function reactionChart(c){const box=node('div','reaction-chart');box.append(node('b',null,'조회 1천 회당 좋아요'),node('span','chart-unit','건'));
 const selected=c.controls.filter(x=>x.role!=='low');const values=selected.map(x=>x.likes/x.views*1000);const max=Math.max(...values);
 selected.forEach((row,i)=>{const line=node('div',`reaction-line ${row.role}`);line.append(node('span',null,row.role==='target'?'분석 대상':'대박 사례'));const track=node('div','bar-track');const bar=node('div',`bar-fill ${row.role}`);bar.style.width=`${values[i]/max*100}%`;track.append(bar);line.append(track,node('strong',null,values[i].toFixed(2)));box.append(line);});box.append(node('p','ratio-note','누적 건수 비율 · 만족도·공유율은 미측정'));return box;
}
function sceneComparison(video){
 const study=sceneComparisons?.version===1?sceneComparisons.cases?.find(c=>c.videoId===video.id):null;
 if(!study||!Array.isArray(study.dimensions)||!study.dimensions.length)return null;
 const section=node('section','scene-comparison');section.append(node('h3',null,'장면으로 비교하면'),node('p','scene-headline',study.headline),node('p','scene-summary',study.summary));
 const tabs=node('div','scene-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','장면 비교 관점');
 const buttons=[],panels=[];
 function activate(index,focus=false){buttons.forEach((b,i)=>{b.setAttribute('aria-selected',String(i===index));b.tabIndex=i===index?0:-1;panels[i].hidden=i!==index;});if(focus)buttons[index].focus();}
 for(const [index,d] of study.dimensions.entries()){
  const id=`scene-${video.id}-${d.key}`;const button=node('button','scene-tab');button.id=`${id}-tab`;button.type='button';button.setAttribute('role','tab');button.setAttribute('aria-controls',id);button.append(node('span','scene-step',String(index+1).padStart(2,'0')),node('span',null,d.label));
  const panel=node('div','scene-stage');panel.id=id;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);panel.tabIndex=0;
  panel.append(node('p','scene-question',d.question),node('p','capture-hint','캡처를 누르면 크게 볼 수 있습니다.'));const grid=node('div','scene-grid');
  const shots=[],shotButtons=[],shotCards=[],switchButtons=[];const preview=node('div','scene-preview');preview.setAttribute('aria-live','polite');
  const previewTop=node('div','scene-preview-top');const previewName=node('b');const dismiss=node('button','scene-preview-close','확대 닫기 ✕');dismiss.type='button';dismiss.addEventListener('click',()=>preview.classList.remove('is-expanded'));previewTop.append(previewName,dismiss);
  const switcher=node('div','scene-preview-switch');switcher.setAttribute('aria-label','확대할 사례 선택');const previewMedia=node('div');const previewTitle=node('h4');const previewText=node('p','scene-preview-text');const previewLink=node('a','scene-source','이 캡처의 원본 장면 ↗');previewLink.target='_blank';previewLink.rel='noopener noreferrer';preview.append(previewTop,switcher,previewMedia,previewTitle,previewText,previewLink);
  function selectShot(selected,expand=false){const shot=shots[selected];if(!shot)return;const {control,observation}=shot;shotButtons.forEach((button,i)=>{button.setAttribute('aria-pressed',String(i===selected));switchButtons[i].setAttribute('aria-pressed',String(i===selected));shotCards[i].classList.toggle('selected-shot',i===selected);});previewName.textContent=`${roleLabel(control.role)} · ${control.shortTitle||movieTitle(control.title)}`;previewMedia.replaceChildren(captureFrame(observation.capture));previewTitle.textContent=observation.title;previewText.textContent=observation.text;previewLink.href=`https://www.youtube.com/watch?v=${control.id}&t=${Math.floor((observation.capture?.atMs??observation.sources[0].startMs)/1000)}`;if(expand)preview.classList.add('is-expanded');}
  for(const control of video.comparisonStudy.controls){const observation=d.cells.find(c=>c.videoId===control.id);if(!observation)continue;
   const shotIndex=shots.length;shots.push({control,observation});const card=node('article',`scene-cell ${control.role}`);const meta=node('div','scene-cell-meta');meta.append(node('span',`scene-role ${control.role}`,roleLabel(control.role)),node('span','scene-film',control.shortTitle||movieTitle(control.title)));
   const shot=node('button','scene-capture');shot.type='button';shot.setAttribute('aria-label',`${roleLabel(control.role)} ${control.shortTitle||control.title} ${d.label} 캡처 크게 보기`);shot.append(captureFrame(observation.capture),node('span','capture-zoom','⊕'));shot.addEventListener('click',()=>selectShot(shotIndex,true));shotButtons.push(shot);shotCards.push(card);
   const switchButton=node('button',null,roleLabel(control.role));switchButton.type='button';switchButton.addEventListener('click',()=>selectShot(shotIndex,true));switchButtons.push(switchButton);switcher.append(switchButton);
   card.append(meta,shot,node('h4',null,observation.title),node('p',null,observation.text));const links=node('div','scene-links');
   for(const [i,source] of observation.sources.entries()){const link=external(control.id,observation.sources.length===1?'원본 장면 ↗':`장면 ${i+1} ↗`);link.className='scene-source';link.href+=`&t=${Math.floor(source.startMs/1000)}`;link.setAttribute('aria-label',`${control.shortTitle||control.title} ${d.label} 근거 장면 ${source.scene} YouTube에서 보기`);links.append(link);}card.append(links);grid.append(card);
  }
  selectShot(Math.max(0,shots.findIndex(s=>s.control.role==='target')));panel.append(grid,preview);const reading=node('div','scene-reading');reading.append(node('b',null,'차이 읽기'),node('p',null,d.reading));panel.append(reading);
  button.addEventListener('click',()=>activate(index));button.addEventListener('keydown',event=>{let next;if(event.key==='ArrowRight')next=(index+1)%buttons.length;else if(event.key==='ArrowLeft')next=(index+buttons.length-1)%buttons.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=buttons.length-1;if(next!=null){event.preventDefault();activate(next,true);}});
  buttons.push(button);panels.push(panel);tabs.append(button);
 }
 section.append(tabs,...panels);activate(0);return section;
}
function comparePanel(video){
 const c=video.comparisonStudy;const view=c.presentation||presentation[video.id];const panel=node('section','comparison-study');
 panel.append(node('h3','comparison-headline',view?.headline||c.headline),node('p','comparison-brief',view?.brief||c.takeaway),filmstrip(c,true));
 const scene=sceneComparison(video);if(scene)panel.append(scene);
 const scale=node('div','view-scale');scale.append(node('span','chart-caption','누적 조회수 비교'));
 const max=Math.max(...c.controls.map(x=>x.views));for(const row of c.controls){const line=node('div',`scale-row ${row.role}`);line.append(node('span',null,row.role==='target'?'분석 대상':row.role==='high'?'대박 사례':'폭망 사례'));const track=node('div','bar-track');const bar=node('div',`bar-fill ${row.role}`);bar.style.width=`${row.views/max*100}%`;track.append(bar);line.append(track,node('b',null,number(row.views)));scale.append(line);}
 const grid=node('div','insight-grid');for(const [i,f] of (view?.points||[]).entries()){const item=node('article');item.append(node('span','insight-label',`${String(i+1).padStart(2,'0')} · ${f[0]}`),node('h4',null,f[1]),node('p',null,f[2]));grid.append(item);}panel.append(fold('댓글 반응과 함께 읽기',grid,reactionChart(c)));
 const more=node('div','comparison-details');
 more.append(scale,node('p','comparison-note','공개 후 경과시간이 다른 누적 수치입니다. 조회수만으로 편집 효과를 확정할 수 없습니다.'));
 const table=node('div','metric-table');for(const row of c.controls){const entry=node('div');entry.append(node('b',null,movieTitle(row.title)),node('span',null,`게시 ${date(row.publishedAt)} · ${((new Date(c.collectedAt)-new Date(row.publishedAt))/3600000).toFixed(1)}시간 경과`),node('span',null,`좋아요 ${number(row.likes)} · 댓글 ${number(row.comments)}`));table.append(entry);}
 more.append(node('p','analysis-provenance',`비교군 수집 ${date(c.collectedAt)} KST · 대박·폭망은 선정된 비교군 안의 상대 구분 · 막대는 선형 비율`),table,node('p',null,'좋아요 비율은 단순 누적 건수의 비율이며 만족도·공유율을 뜻하지 않습니다.'));
 const findings=node('div');for(const f of c.findings)findings.append(node('h4',null,f.label),node('p',null,f.text));more.append(fold('전체 비교 해석',findings),fold('선정 기준과 한계',node('p',null,c.selection),node('p',null,c.limit)));
 const scenes=node('div');for(const e of c.scenes){const a=external(e.id,`${movieTitle(e.label)} · ${duration(Math.floor(e.startMs/1000))} 장면 ↗`);a.href+=`&t=${Math.floor(e.startMs/1000)}`;scenes.append(fold(`${movieTitle(e.label)} · ${duration(Math.floor(e.startMs/1000))}`,a,node('p',null,e.text)));}more.append(fold('비교 장면 근거',scenes));
 const pool=node('div','pool-list');for(const row of c.selectionPool)pool.append(external(row.id,`${row.title} · ${number(row.views)}회 ↗`));more.append(fold(`검토한 후보 ${c.selectionPool.length}편`,pool));
 panel.append(fold('조회수·비교 조건·원문 근거',more));return panel;
}
function renderSynthesis(){
 const section=$('research-synthesis');const content=$('synthesis-content');content.replaceChildren();section.hidden=true;
 if(!synthesis||synthesis.version!==1||!Array.isArray(synthesis.cases))return;
 const entries=synthesis.cases.map(row=>({row,video:board.videos.find(v=>v.id===row.videoId&&v.miStatus==='complete'&&v.reviewedAt)})).filter(x=>x.video);
 if(!entries.length)return;
 $('synthesis-title').textContent=`${entries.length}편의 관심 포인트, 한눈에`;
 content.append(node('p','synthesis-headline',synthesis.headline));
 const flow=node('ol','common-patterns');
 for(const [i,p] of synthesis.patterns.entries()){const li=node('li');const mark=node('span','pattern-mark',String(i+1).padStart(2,'0'));const text=node('div');text.append(node('b',null,p.label),node('span',null,p.text));li.append(mark,text);flow.append(li);}content.append(flow);
 const table=node('table','synthesis-table');const caption=node('caption','sr-only','검토한 영상의 차별점과 댓글 반응 비교. 영상 이름을 누르면 상세 근거를 볼 수 있습니다.');table.append(caption);
 const head=node('thead');const header=node('tr');for(const label of ['영상','차별점 · 설명 후보','댓글에서 확인한 반응']){const th=node('th',null,label);th.scope='col';header.append(th);}head.append(header);table.append(head);
 const body=node('tbody');for(const {row,video} of entries){const tr=node('tr');const th=node('th');th.scope='row';const button=node('button','synthesis-video');button.setAttribute('aria-label',`${row.name} 상세 근거 보기`);const img=node('img');img.src=`https://i.ytimg.com/vi/${row.videoId}/mqdefault.jpg`;img.alt='';img.width=48;img.height=27;img.loading='lazy';button.append(img,node('span',null,row.name),node('span','row-arrow','↗'));button.addEventListener('click',()=>details(video));th.append(button);
 const diff=node('td','synthesis-difference');diff.append(node('b',null,row.tag),node('span',null,row.difference));tr.append(th,diff,node('td','synthesis-reaction',row.reaction));body.append(tr);}table.append(body);content.append(table);
 const why=synthesis.comparisonPurpose;const boxes=node('div','comparison-purpose');for(const kind of ['high','low']){const box=node('article',kind);box.append(node('b',null,why[kind+'Title']),node('p',null,why[kind+'Text']));boxes.append(box);}content.append(fold('왜 대박·폭망 사례 영상을 함께 비교하나요?',boxes,node('p','purpose-limit',why.limit)));
 section.hidden=false;
}
function renderResearch(){const container=$('research-cards');container.replaceChildren();for(const v of board.videos.filter(v=>v.comparisonStudy)){const c=v.comparisonStudy;const view=c.presentation||presentation[v.id];const card=node('article','research-card');const head=node('div','research-card-top');head.append(node('h3',null,view?.name||movieTitle(v.title)),node('span','pill','3편 비교'));card.append(head,filmstrip(c),node('h4','card-conclusion',view?.headline||c.headline),node('p','card-brief',view?.brief||c.takeaway));const bottom=node('div','research-card-bottom');bottom.append(node('span','card-hint','MI 장면 + 공개 지표'));const button=node('button','secondary','비교 보기 ↗');button.setAttribute('aria-label',`${view?.name||v.title} 비교 결과 보기`);button.addEventListener('click',()=>details(v));bottom.append(button);card.append(bottom);container.append(card);}}
function details(video){
  $('detail-title').textContent=video.title;$('detail-channel').textContent=video.channel;
  const body=$('detail-body');body.replaceChildren();
  if(video.comparisonStudy)body.append(comparePanel(video));
  const report=video.comparisonStudy?node('div','original-report'):body;
  report.append(node('h3',null,'확인된 공개 지표'),node('p',null,`조회 ${number(video.views)} · 좋아요 ${number(video.likes)} · 댓글 ${number(video.comments)}`));
  report.append(node('p',null,`게시 ${date(video.publishedAt)} · 수집 ${date(board.collectedAt)} (한국 시간)`));
  report.append(node('div','callout',video.growthStatus==='measured'?`관측 구간의 시간당 조회 증가: ${number(video.viewsPerHour)}회. 인기 원인은 영상 분석 및 비교 검증이 필요합니다.`:'증가 속도는 아직 계산하지 않았습니다. 누적 조회수만으로 현재 급상승을 확정하지 않습니다.'));
  report.append(node('h3',null,'왜 화제가 되었을까?'));
  if(video.miStatus==='complete' && video.analysis){
    report.append(node('p','analysis-provenance',`MI 장면 분석 · ${video.analysisModel || 'Qwen'} 초안·근거 검토 · 분석 기준 ${date(video.analysisSnapshotAt || video.analyzedAt)} KST`));
    const analysis=video.analysis;
    if(analysis.researchVersion===2){
      const verdict=node('div','research-verdict');verdict.append(node('b',null,'현재 판단 · 공유 확산은 미확인'),cited(analysis.verdict));report.append(verdict);
      report.append(node('h3',null,'인기를 설명하는 가설과 경쟁 설명'));
      const theories={arousal:'감정 각성',curiosity:'정보 격차',distribution:'내용 외 요인',structural:'구조적 바이럴',platform:'선택·시청·만족'};
      for(const mechanism of analysis.mechanisms || []){
        const card=node('details','mechanism');card.append(node('summary',null,mechanism.title));card.append(node('span','pill',mechanism.stage),node('span','sr-only',mechanism.title));
        const theory=node('a','theory-link',`${theories[mechanism.theory]||'연구 이론'} · 이론과 적용 한계 ↗`);theory.href=`./method.html#${encodeURIComponent(mechanism.theory)}`;theory.target='_blank';theory.rel='noopener noreferrer';card.append(theory);
        for(const [label,key] of [['어떻게 작동할 수 있나','claim'],['어떤 근거가 있나','support'],['다르게 설명하면','alternative'],['무엇을 보면 판별되나','test']])card.append(node('b','mechanism-label',label),cited(mechanism[key]));
        report.append(card);
      }
    }
    for(const [label,key] of [['관측 결과와 반응 분포','observation'],['종합 해석','hypothesis'],['비교로 확인해야 할 것','comparison'],['판단의 한계와 다음 관측','limitations']]){report.append(node('h3',null,label),cited(analysis[key] || '추가 검토가 필요합니다.'));}
    const methodLink=node('a','theory-link','전체 연구 방법·출처 보기 ↗');methodLink.href='./method.html';methodLink.target='_blank';methodLink.rel='noopener noreferrer';report.append(methodLink);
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
      report.append(panel);
    }
  }else{
    report.append(node('p',null,'MI 영상 분석 대기 중입니다. 분석이 완료되면 장면·대사 근거와 인기 요인 가설을 이곳에서 확인할 수 있습니다.'));
    report.append(node('h3',null,'분석할 내용'));
    const ul=node('ul');for(const text of ['첫 장면이 주목을 끄는 방식','이야기의 전개와 반전·보상','댓글에서 반복되는 반응','유사 영상과 비교한 차이'])ul.append(node('li',null,text));report.append(ul);
  }
  report.append(external(video.id,'YouTube에서 영상 보기 ↗'));
  if(video.comparisonStudy)body.append(fold('대상 영상 심층 분석·댓글 근거',report));
  $('detail').showModal();$('detail').scrollTop=0;document.body.classList.add('modal-open');
}
function render(){
  if(!board)return;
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
  try{const stamp=Date.now();const [response,summaryResponse,scenesResponse]=await Promise.all([fetch(`./data/board.json?t=${stamp}`,{cache:'no-store'}),fetch(`./data/synthesis.json?t=${stamp}`,{cache:'no-store'}).catch(()=>null),fetch(`./data/scene-comparisons.json?t=${stamp}`,{cache:'no-store'}).catch(()=>null)]);if(!response.ok)throw new Error('fetch');const data=await response.json();synthesis=summaryResponse?.ok?await summaryResponse.json().catch(()=>null):null;sceneComparisons=scenesResponse?.ok?await scenesResponse.json().catch(()=>null):null;if(data.schemaVersion!==1||!Array.isArray(data.videos))throw new Error('schema');board=data;
    $('total').textContent=board.videos.length;$('measured').textContent=board.videos.filter(v=>v.growthStatus==='measured').length;$('analyzed').textContent=board.videos.filter(v=>v.miStatus==='complete').length;$('study-count').textContent=board.videos.filter(v=>v.comparisonStudy).length;$('region').textContent=board.region;
    $('updated').textContent=`${date(board.collectedAt)} KST · ${board.source}`;
    const stale=Date.now()-new Date(board.collectedAt).getTime()>86400000;
    $('notice').textContent=stale?'마지막 수집 후 24시간이 지났습니다. 현재 실시간 순위와 다를 수 있습니다.': (board.source==='YouTube Data API · mostPopular'?'한국 지역 인기 차트에서 수집한 후보입니다. ':'등록한 후보 영상의 공개 지표입니다. ')+'3분 이하 필터는 길이 기준이며 Shorts 여부를 확정하지 않습니다. 증가 속도는 실제 관측 간격의 평균입니다.';
    renderSynthesis();renderResearch();render();
  }catch{board=null;$('research-synthesis').hidden=true;$('updated').textContent='데이터 연결 확인 필요';$('videos').replaceChildren(node('p','empty','결과를 불러오지 못했습니다. 잠시 후 결과 새로고침을 눌러주세요.'));}
  finally{$('refresh').disabled=false;}
}
for(const id of ['query','length','sort'])$(id).addEventListener(id==='query'?'input':'change',render);
$('refresh').addEventListener('click',load);$('close').addEventListener('click',()=>$('detail').close());
$('detail').addEventListener('close',()=>document.body.classList.remove('modal-open'));
$('detail').addEventListener('click',e=>{if(e.target===$('detail')){const r=$('detail').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('detail').close();}});
const mobileLayout=matchMedia('(max-width: 640px)');
$('candidate-section').open=!mobileLayout.matches;
mobileLayout.addEventListener('change',e=>{$('candidate-section').open=!e.matches;});
load();
