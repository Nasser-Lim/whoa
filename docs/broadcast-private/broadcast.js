const el = id => document.getElementById(id);
const make = (tag, text = '') => Object.assign(document.createElement(tag), {textContent: text});
const wall = el('wall');
const audio = el('audio');
const nodes = [];
const colors = {SBS:'#183b33', MBC:'#0079b8', KBS1:'#9a52b4', KBS2:'#cc622c', tvN:'#c83d72', JTBC:'#647a27', 'TV조선':'#687d91'};
let data, media, frame, chartGeometry;
let origin = 0, active = false, token = 0, lastMinute = -1, shownMinute = -1;
const visibleChannels = new Set();
const mobileLayout = window.matchMedia('(max-width:700px)');

function clock(seconds) {
  return new Date((71100 + Math.floor(seconds)) * 1000).toISOString().slice(11, 19);
}
function delta(channel, key, minute) {
  const values = data.ratings[channel][key];
  return minute === 0 ? null : values[minute] - values[minute - 1];
}
function formatDelta(value) {
  if (value === null) return '직전 자료 없음';
  if (Math.abs(value) < .005) return '— 0.00%p';
  return (value > 0 ? '▲ +' : '▼ ') + value.toFixed(2) + '%p';
}
function direction(value) {
  return value === null || Math.abs(value) < .005 ? 'flat' : value > 0 ? 'up' : 'down';
}
function paint() {
  if (wall.readyState < 2) return;
  nodes.forEach((node, i) => node.ctx.drawImage(wall, (i % 4) * 384, Math.floor(i / 4) * 216, 384, 216, 0, 0, 384, 216));
}
function stop() {
  token++;
  active = false;
  cancelAnimationFrame(frame);
  wall.pause();
  audio.pause();
  el('play').textContent = '동시 재생';
}
function draw(t) {
  const minute = Math.min(63, Math.floor(t / 60));
  const key = el('metric').value;
  el('tc').textContent = clock(t);
  el('seek').value = Math.floor(t);
  el('selected-time').textContent = data.times[minute];
  el('selected-young').textContent = data.ratings.SBS.age2049[minute].toFixed(2) + '%';
  el('selected-house').textContent = data.ratings.SBS.household[minute].toFixed(2) + '%';
  el('readout-time').textContent = data.times[minute];
  el('readout-young').textContent = el('selected-young').textContent;
  el('readout-house').textContent = el('selected-house').textContent;
  nodes.forEach((node, j) => {
    const channel = data.channels[j];
    node.rate.textContent = data.ratings[channel][key][minute].toFixed(2) + '%';
  });
  if (shownMinute !== minute) {
    shownMinute = minute;
    renderMinute(minute);
    renderChart();
  }
}
function syncAudio() {
  if (!audio.hasAttribute('src')) return;
  if (audio.readyState && Math.abs(audio.currentTime - wall.currentTime) > .25) audio.currentTime = wall.currentTime;
  if (active && !wall.paused && wall.readyState >= 3 && audio.paused) audio.play().catch(() => {});
}
function seek(seconds) {
  stop();
  origin = Math.min(3839, Math.max(0, seconds));
  wall.currentTime = origin;
  syncAudio();
  draw(origin);
  el('status').textContent = '';
}
function tick() {
  if (!active) return;
  origin = wall.currentTime;
  paint();
  if (Math.floor(origin) !== lastMinute) {
    lastMinute = Math.floor(origin);
    draw(origin);
    syncAudio();
  }
  frame = requestAnimationFrame(tick);
}
async function toggle() {
  if (active || el('play').textContent === '불러오는 중') { stop(); return; }
  const attempt = ++token;
  el('play').textContent = '불러오는 중';
  try {
    await wall.play();
    if (attempt !== token) return;
    active = true;
    lastMinute = -1;
    syncAudio();
    el('play').textContent = '일시 정지';
    tick();
  } catch {
    if (attempt === token) {
      stop();
      el('status').textContent = '영상 연결을 확인하고 다시 재생해 주세요.';
    }
  }
}
wall.onseeked = () => { paint(); syncAudio(); };
wall.onloadeddata = paint;
wall.onended = stop;
wall.onwaiting = () => audio.pause();
audio.onloadedmetadata = () => { audio.currentTime = wall.currentTime; syncAudio(); };

function svgNode(tag, attrs, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  if (text !== undefined) node.textContent = text;
  return node;
}

function majorEvents(key) {
  const changes=data.times.slice(1).map((_,i)=>({minute:i+1,value:Math.round(delta('SBS',key,i+1)*100)/100}));
  const rises=changes.filter(e=>e.value>0).sort((a,b)=>b.value-a.value||a.minute-b.minute).slice(0,2);
  const falls=changes.filter(e=>e.value<0).sort((a,b)=>a.value-b.value||a.minute-b.minute).slice(0,2);
  return [...rises,...falls].sort((a,b)=>a.minute-b.minute).map((e,i)=>({...e,number:i+1}));
}
function selectEvent(minute) {
  visibleChannels.add('SBS');
  const legend=el('legend').querySelector('[data-channel="SBS"]');
  if(legend)legend.setAttribute('aria-pressed','true');
  seek(minute*60);
  toggle();
}
function eventLabel(event, key) {
  const part=data.minutes[event.minute];
  const article=data.articles?.filter(a=>a.start<part.end&&a.end>part.start)
    .sort((a,b)=>(Math.min(b.end,part.end)-Math.max(b.start,part.start))-(Math.min(a.end,part.end)-Math.max(a.start,part.start)))[0];
  const note=data.eventExplanations?.[key]?.[event.minute];
  return {
    title:article?.title||part.channels.SBS.caption||'SBS 보도',
    reason:note?.shortReason||note?.reason||'이 구간의 원인은 추가 확인이 필요합니다.'
  };
}
function contextCard(channel, key, minute) {
  const box=make('article');
  box.className='event-context-card'+(channel==='SBS'?' context-sbs':'');
  const diff=delta(channel,key,minute);
  const heading=make('strong',channel),change=make('b',formatDelta(diff));
  change.className=direction(diff);heading.append(change);box.append(heading);
  const values=data.ratings[channel][key];
  const pair=make('div');pair.className='event-pair';
  pair.append(make('span',minute?values[minute-1].toFixed(2):'—'),make('i','→'),make('b',values[minute].toFixed(2)+'%'));
  box.append(pair);
  const graph=svgNode('svg',{viewBox:'0 0 240 14',preserveAspectRatio:'none','aria-hidden':'true',class:'event-bars'});
  const maximum=Math.max(.01,...data.channels.flatMap(c=>[data.ratings[c][key][minute],minute?data.ratings[c][key][minute-1]:0]));
  if(minute)graph.append(svgNode('rect',{x:0,y:0,width:values[minute-1]/maximum*240,height:5,rx:2,fill:'#b7c5ba',stroke:'none'}));
  graph.append(svgNode('rect',{x:0,y:9,width:values[minute]/maximum*240,height:5,rx:2,fill:colors[channel],stroke:'none'}));box.append(graph);
  const previous=minute?data.minutes[minute-1].channels[channel].caption:'';
  const current=data.minutes[minute].channels[channel].caption||'장면 요약 없음';
  const caption=make('p',current);caption.className='event-scene';box.append(caption);
  if(previous&&previous!==current){const prior=make('small','직전 · '+previous);box.append(prior)}
  return box;
}
function renderEventSummary(minute) {
  const key=el('metric').value,label=key==='age2049'?'2049':'가구';
  const note=data.eventExplanations?.[key]?.[minute];
  const box=el('event-summary');box.replaceChildren();
  const title=make('h3',data.times[minute]+' · '+(note?.title||'SBS와 경쟁사는 무엇을 방송했나?'));
  box.append(title);
  const contexts=make('div');contexts.className='event-contexts';
  const rivals=data.channels.filter(c=>c!=='SBS').sort((a,b)=>Math.abs(delta(b,key,minute)||0)-Math.abs(delta(a,key,minute)||0));
  ['SBS',...rivals.slice(0,2)].forEach(c=>contexts.append(contextCard(c,key,minute)));
  box.append(contexts);
  const reason=make('div');reason.className='event-reason';
  reason.append(make('b','가능한 이유'),make('p',note?.reason||'이 분의 SBS와 변동 폭이 큰 경쟁 2채널을 함께 표시했습니다. 장면과 수치가 겹친 사실만으로 변화 원인을 확정하기는 어렵습니다.'));
  box.append(reason,make('small',label+' · 위 막대는 직전 분, 아래 막대는 해당 분 · 경쟁 채널은 증감 절댓값 순'));
}
function renderChart() {
  if (!data || el('workspace').hidden) return;
  const svg = el('rating-chart');
  const width = Math.max(240, svg.clientWidth);
  const columns=width<1000?2:4, calloutHeight=width<300?116:width<700?104:90, gap=4;
  const events=majorEvents(el('metric').value);
  const rows=Math.ceil(events.length/columns);
  const bandHeight=mobileLayout.matches?0:rows*(calloutHeight+gap);
  el('mobile-event-labels').replaceChildren();
  const top=bandHeight+14, height=top+(width<600?162:185)+32;
  const left=48,right=width-20,bottom=height-38;
  const key = el('metric').value, change = el('chart-mode').value === 'change';
  const series = data.channels.filter(c => visibleChannels.has(c)).map(channel => ({
    channel, values: data.times.map((_, i) => change ? delta(channel, key, i) : data.ratings[channel][key][i])
  }));
  const values = series.flatMap(s => s.values).filter(v => v !== null);
  let low = change ? Math.min(0, ...values) : 0;
  let high = Math.max(0, ...values);
  const span = high - low || 1;
  if (change) low -= span * .12;
  high += span * .12;
  const x = i => left + i * (right - left) / 63;
  const y = value => bottom - (value - low) * (bottom - top) / (high - low);
  chartGeometry = {left, right, width};
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.replaceChildren();
  for (let i = 0; i <= 4; i++) {
    const value = low + (high - low) * i / 4;
    const yy = y(value);
    svg.append(svgNode('line', {x1:left, y1:yy, x2:right, y2:yy, class:'chart-grid'}));
    svg.append(svgNode('text', {x:left - 8, y:yy + 4, 'text-anchor':'end', class:'axis-label'}, value.toFixed(change ? 2 : 1)));
  }
  svg.append(svgNode('text', {x:left, y:top-7, class:'axis-label'}, change ? '직전 분 대비 %p' : '시청률 %'));
  if (change) svg.append(svgNode('line', {x1:left, x2:right, y1:y(0), y2:y(0), class:'zero-line'}));
  const step = width < 600 ? 15 : 5;
  const ticks = data.times.map((time, i) => ({time, i})).filter(t => t.i === 0 || t.i === 63 || (Number(t.time.slice(3)) % step === 0 && x(63)-x(t.i)>48 && x(t.i)-x(0)>48));
  ticks.forEach(t => {
    svg.append(svgNode('line', {x1:x(t.i), y1:bottom, x2:x(t.i), y2:bottom + 5, class:'chart-grid'}));
    svg.append(svgNode('text', {x:x(t.i), y:height - 12, 'text-anchor':t.i === 0 ? 'start' : t.i === 63 ? 'end' : 'middle', class:'axis-label time-label'}, t.time));
  });
  const selected = Math.min(63, Math.floor(origin / 60));
  svg.append(svgNode('rect', {x:Math.max(left, x(selected) - (right-left)/126), y:top, width:(right-left)/63, height:bottom-top, fill:'#d8f76f', opacity:'.35'}));
  // Draw SBS last so its line stays visible where channels overlap.
  series.sort((a,b) => (a.channel === 'SBS') - (b.channel === 'SBS')).forEach(s => {
    const points = s.values.map((v,i) => v === null ? null : [x(i), y(v)]).filter(Boolean);
    if (s.channel === 'SBS' && points.length) {
      svg.append(svgNode('polygon', {points:[[points[0][0],y(0)],...points,[points.at(-1)[0],y(0)]].map(p=>p.join(',')).join(' '), fill:colors.SBS, opacity:'.07', stroke:'none'}));
    }
    svg.append(svgNode('polyline', {points:points.map(p=>p.join(',')).join(' '), fill:'none', stroke:colors[s.channel], 'stroke-width':s.channel === 'SBS' ? 3.5 : 1.8, opacity:s.channel === 'SBS' ? 1 : .75, 'data-channel':s.channel}));
    const value = s.values[selected];
    if (value !== null) svg.append(svgNode('circle', {cx:x(selected), cy:y(value), r:s.channel === 'SBS'?5:3.5, fill:colors[s.channel], stroke:'white', 'stroke-width':1.5}));
  });
  svg.append(svgNode('line', {x1:x(selected), x2:x(selected), y1:top, y2:bottom, class:'selection-line'}));

  events.forEach((event,index)=>{
    const value=change?event.value:data.ratings.SBS[key][event.minute];
    const xx=x(event.minute),yy=y(value);
    const color=event.value>0?'#ae4c2b':'#006d9c';
    const calloutWidth=(width-gap*(columns-1))/columns;
    const labelX=(index%columns)*(calloutWidth+gap),labelY=Math.floor(index/columns)*(calloutHeight+gap);
    const description=eventLabel(event,key);
    const flag=svgNode('g',{'data-event-minute':event.minute});
    if(visibleChannels.has('SBS')){
      const labelCenter=mobileLayout.matches?xx:labelX+calloutWidth/2;
      const leaderStart=mobileLayout.matches?top-10:labelY+calloutHeight;
      flag.append(svgNode('path',{d:mobileLayout.matches?'M'+xx+' '+top+' V'+yy:'M'+labelCenter+' '+leaderStart+' L'+labelCenter+' '+(top-15)+' L'+xx+' '+top+' L'+xx+' '+yy,fill:'none',stroke:color,'stroke-width':1,'stroke-dasharray':'2 4',opacity:'.45'}));
      flag.append(svgNode('circle',{cx:xx,cy:yy,r:8,fill:color,stroke:'white','stroke-width':1.5}));
      flag.append(svgNode('text',{x:xx,y:yy+3,'text-anchor':'middle',fill:'white',stroke:'none','font-size':9,'font-weight':700},event.number));
    }
    const foreign=svgNode('foreignObject',{x:labelX,y:labelY,width:calloutWidth,height:calloutHeight});
    const button=make('button');
    button.className='event-callout '+direction(event.value);
    button.dataset.minute=event.minute;
    button.setAttribute('aria-pressed',String(selected===event.minute));
    const meta=make('span');meta.className='callout-meta';
    meta.append(make('b',(event.value>0?'▲':'▼')+event.number+' '+data.times[event.minute]),make('span',(event.value>0?'+':'')+event.value.toFixed(2)+'%p'));
    const title=make('strong',description.title);title.className='callout-title';
    const reason=make('span',description.reason);reason.className='callout-reason';
    button.append(meta,title,reason);
    button.onclick=e=>{e.stopPropagation();selectEvent(event.minute)};
    button.onkeydown=e=>e.stopPropagation();
    if(mobileLayout.matches){el('mobile-event-labels').append(button)}
    else{foreign.append(button);flag.append(foreign)}
    svg.append(flag);
  });


}

function sceneCaption(scene) {
  const text = scene.text;
  const quotes = [...text.matchAll(/['"]([^'"\n]{9,65})['"]/g)].map(m=>m[1]);
  if (quotes.length) return quotes.slice(0,2).join(' · ');
  const sentences = text.replace(/\n+/g,' ').split(/(?<=[.!?])\s+/);
  const specific = sentences.find(s => s.length > 25 && !/(장면이 시작|장면입니다|이어집니다|모습이 보입니다)[.!]?$/.test(s)) || sentences[0];
  return specific.length > 115 ? specific.slice(0,112) + '…' : specific;
}
function ratingCell(channel, key, minute) {
  const node = make('div');
  node.className = 'rating-cell';
  const value = make('strong', data.ratings[channel][key][minute].toFixed(2) + '%');
  const diff = delta(channel, key, minute);
  const label = make('span', formatDelta(diff));
  label.className = direction(diff);
  const track = make('div');track.className = 'delta-track';
  const bar = make('i');
  const maximum = Math.max(.01, ...data.channels.map(c=>Math.abs(delta(c,key,minute)||0)));
  bar.style.width = Math.abs(diff||0)/maximum*50 + '%';
  bar.className = direction(diff);
  track.append(bar);
  node.append(value,label,track);
  return node;
}
function renderMinute(minute) {
  const part = data.minutes[minute];
  el('minute-select').value = minute;
  el('prev-minute').disabled = minute === 0;
  el('next-minute').disabled = minute === 63;
  el('minute-rows').replaceChildren();
  data.channels.forEach(channel => {
    const row = make('div');row.className = 'comparison-row' + (channel==='SBS'?' selected-channel':'');
    const name = make('strong', channel);name.className='channel-name';name.style.setProperty('--channel',colors[channel]);
    const description = make('div');description.className='scene-description';
    const scenes = [...part.channels[channel].scenes].sort((a,b)=>b.seconds-a.seconds);
    const scene = scenes[0];
    const article = channel === 'SBS' && data.articles?.find(a=>a.start<part.end&&a.end>part.start && Math.min(a.end,part.end)-Math.max(a.start,part.start)>30);
    description.append(make('p', article ? article.title : part.channels[channel].caption || (scene ? sceneCaption(scene) : '장면 설명 없음')));
    if (scene) {
      const note = make('small', '대표 장면 ' + Math.round(scene.seconds) + '초 겹침' + (scenes.length>1?' · '+scenes.length+'개 장면':''));
      description.append(note);description.title = scenes.map(s=>s.text).join('\n\n');
    }
    row.append(name,ratingCell(channel,'age2049',minute),ratingCell(channel,'household',minute),description);
    el('minute-rows').append(row);
  });
  renderEventSummary(minute);
}
function renderMeaning() {
  el('meaning-cards').replaceChildren();el('correlation-rows').replaceChildren();
  const cases=[
    {channel:'KBS2',feature:'광고',metric:'가구',title:'경쟁사의 광고 전환',explain:'KBS2 광고 단서가 많은 분에 SBS 가구 시청률도 오르는 경향이 보였습니다.'},
    {channel:'SBS',feature:'현장·CCTV',metric:'2049',title:'현장 영상과 젊은 시청층',explain:'현장·CCTV 단서의 양과 같은 분 2049 변화 사이의 관계는 약했습니다.'}
  ];
  cases.forEach(item=>{
    const r=data.minuteCorrelations.find(r=>r.channel===item.channel&&r.feature===item.feature&&r.metric===item.metric);
    if(!r)return;
    const box=make('article');
    box.append(make('h3',item.title),make('p',item.explain),make('small','같은 분 r '+r.same.toFixed(2)+' · 다음 분 r '+r.next.toFixed(2)));
    el('meaning-cards').append(box);
  });
  data.minuteCorrelations.forEach(r=>{
    const row=make('tr');
    for(const value of [r.channel+' '+r.feature,r.metric,r.same===null?'—':r.same.toFixed(2),r.next===null?'—':r.next.toFixed(2)])row.append(make('td',value));
    el('correlation-rows').append(row);
  });
}
function init(board, analysis) {
  data=board;shownMinute=-1;nodes.length=0;visibleChannels.clear();
  el('grid').replaceChildren();el('primary-video').replaceChildren();el('competitor-grid').replaceChildren();el('overall').replaceChildren();el('legend').replaceChildren();el('minute-select').replaceChildren();
  el('sound').replaceChildren(new Option('음소거',''));
  data.channels.forEach(channel=>{
    visibleChannels.add(channel);
    const box=make('article');box.className=channel==='SBS'?'sbs-channel':'';
    const name=make('strong',channel),rate=make('small');name.append(rate);
    const canvas=document.createElement('canvas');canvas.width=384;canvas.height=216;canvas.setAttribute('aria-label',channel+' 동시간대 영상');
    box.append(name,canvas);el('grid').append(box);nodes.push({rate,ctx:canvas.getContext('2d'),box,channel});el('sound').add(new Option(channel,channel));
    const legend=make('button',channel);legend.dataset.channel=channel;legend.style.setProperty('--channel',colors[channel]);legend.setAttribute('aria-pressed','true');
    legend.onclick=()=>{
      if(visibleChannels.has(channel)){
        if(visibleChannels.size===1)return;
        visibleChannels.delete(channel);
      }else visibleChannels.add(channel);
      legend.setAttribute('aria-pressed',String(visibleChannels.has(channel)));renderChart();
    };
    el('legend').append(legend);
  });
  el('sound').onchange=()=>{audio.pause();const c=el('sound').value;if(c)audio.src=media.channels[c];else{audio.removeAttribute('src');audio.load()}};
  el('play').onclick=toggle;el('seek').oninput=e=>seek(Number(e.target.value));
  el('metric').onchange=()=>{shownMinute=-1;draw(origin)};
  el('chart-mode').onchange=renderChart;
  data.times.forEach((time,i)=>el('minute-select').add(new Option(time,i)));
  el('minute-select').onchange=e=>seek(Number(e.target.value)*60);
  el('prev-minute').onclick=()=>seek(Math.max(0,Math.floor(origin/60)-1)*60);
  el('next-minute').onclick=()=>seek(Math.min(63,Math.floor(origin/60)+1)*60);
  el('rating-chart').onclick=e=>{
    const rect=e.currentTarget.getBoundingClientRect();
    const minute=Math.round(((e.clientX-rect.left)*chartGeometry.width/rect.width-chartGeometry.left)/(chartGeometry.right-chartGeometry.left)*63);
    seek(Math.min(63,Math.max(0,minute))*60);toggle();
  };
  el('rating-chart').onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();toggle()}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();seek(Math.max(0,Math.min(63,Math.floor(origin/60)+(e.key==='ArrowLeft'?-1:1)))*60)}
  };
  const overall=analysis.overall;
  el('overall').append(make('h3',overall.title),make('p',overall.observation),make('p',overall.interpretation),make('small','다음 회차 검증 · '+overall.test));
  renderMeaning();el('workspace').hidden=false;placeVideoCards();origin=majorEvents(el('metric').value).filter(e=>e.value>0).sort((a,b)=>b.value-a.value)[0]?.minute*60||0;wall.currentTime=origin;draw(origin);paint();
}
function placeVideoCards() {
  if(!data)return;
  nodes.forEach(node=>{
    const container=mobileLayout.matches?(node.channel==='SBS'?el('primary-video'):el('competitor-grid')):el('grid');
    container.append(node.box);
  });
  const controls=document.querySelector('.bar');
  if(mobileLayout.matches)el('mobile-controls').append(controls,el('status'));
  else document.querySelector('.playback').prepend(controls,el('status'));
  renderChart();paint();
}
mobileLayout.addEventListener('change',placeVideoCards);
new ResizeObserver(()=>renderChart()).observe(el('rating-chart'));
const sessionChannels=['SBS','MBC','KBS1','KBS2','tvN','JTBC','TV조선'];
function validateSession(manifest){
 if(!manifest || typeof manifest!=='object' || Array.isArray(manifest) ||
    !manifest.channels || !['sync','board','analysis','expiresAt'].every(k=>typeof manifest[k]==='string') ||
    !sessionChannels.every(c=>typeof manifest.channels[c]==='string')){
   throw Error('방송 분석용 접속 정보가 없는 파일입니다. 담당자에게 받은 private-session.json을 선택하세요.');
 }
 for(const address of [manifest.sync,manifest.board,manifest.analysis,...sessionChannels.map(c=>manifest.channels[c])]){
   let url;
   try{url=new URL(address)}catch{throw Error('접속 파일의 영상·데이터 주소가 올바르지 않습니다. 새 접속 파일을 발급받으세요.')}
   if(url.protocol!=='https:' || url.username || url.password)throw Error('접속 파일에는 HTTPS 영상·데이터 주소가 필요합니다.');
 }
 const expiry=Date.parse(manifest.expiresAt);
 if(!Number.isFinite(expiry))throw Error('접속 파일에 유효한 만료 시각이 없습니다. 새 파일을 발급받으세요.');
 if(expiry<=Date.now())throw Error('이 접속 파일은 '+new Date(expiry).toLocaleString('ko-KR')+'에 만료됐습니다. 새 접속 파일을 발급받으세요.');
}
async function loadSessionData(address,label){
 let response;
 try{response=await fetch(address,{cache:'no-store'})}catch{
   throw Error(label+' 연결에 실패했습니다. 인터넷 연결과 사내 네트워크의 NAVER Object Storage 접속을 확인한 뒤 파일을 다시 선택하세요.');
 }
 if(response.status===403)throw Error(label+'의 임시 접근 권한이 거부됐습니다. 새 접속 파일을 발급받으세요.');
 if(!response.ok)throw Error(label+'를 불러오지 못했습니다. 잠시 후 접속 파일을 다시 선택하세요.');
 try{return await response.json()}catch{throw Error(label+' 응답 형식이 올바르지 않습니다. 담당자에게 접속 파일을 확인해 주세요.')}
}
async function connectMedia(manifest){
 validateSession(manifest);
 const [board,analysis]=await Promise.all([loadSessionData(manifest.board,'시청률 데이터'),loadSessionData(manifest.analysis,'분석 결과')]);
 if(!Array.isArray(board.times) || !Array.isArray(board.channels) ||
    !Array.isArray(board.minutes) || !board.ratings || !analysis.overall){
   throw Error('접속 파일에 연결된 방송 분석 데이터가 올바르지 않습니다. 새 파일을 발급받으세요.');
 }
 stop();origin=0;media=manifest;wall.src=media.sync;wall.load();
 init(board,analysis);el('access').classList.add('connected');
 if(mobileLayout.matches)requestAnimationFrame(()=>document.querySelector('.chart-panel').scrollIntoView({block:'start'}));
 el('access-status').textContent='연결 완료 · 2026.12.09 실제 분석 · 만료 '+new Date(manifest.expiresAt).toLocaleString('ko-KR');
 el('access-status').dataset.state='success';
}
const input=document.createElement('input');
input.type='file';input.accept='.json,application/json';input.setAttribute('aria-label','방송 분석 접속 파일 private-session.json 선택');
input.onchange=async()=>{
 const file=input.files[0];
 if(!file)return;
 const status=el('access-status');
 input.disabled=true;status.dataset.state='loading';status.textContent='「'+file.name+'」 확인 중…';
 try{
   let manifest;
   try{manifest=JSON.parse((await file.text()).replace(/^\uFEFF/,''))}catch{
     throw Error('JSON 파일을 읽을 수 없습니다. 담당자에게 받은 private-session.json 원본을 선택하세요.');
   }
   await connectMedia(manifest);
 }catch(error){
   status.dataset.state='error';
   status.textContent='「'+file.name+'」 · '+error.message;
 }finally{input.disabled=false;input.value=''}
};
el('file-slot').append(input);

