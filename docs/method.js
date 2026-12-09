"use strict";
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const iconPaths={
 rise:'M4 19h16M5 15l5-5 4 3 6-8M15 5h5v5',fall:'M4 19h16M5 6l5 5 4-3 6 8M15 16h5v-5',focus:'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5M8 12h8M12 8v8',
 pick:'M5 4h14v16H5zM8 8h8M8 12h5M8 16h3',compare:'M3 5h8v14H3zM13 5h8v14h-8zM6 9h2M16 9h2M6 14h2M16 14h2',reaction:'M4 4h16v12H9l-5 4zM8 9h1M12 9h1M16 9h1',reason:'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0l-1 2H9z',
 opening:'M5 21V3h14v18M9 21V6l7-2v17M13 12h.1',development:'M3 6h5v5h7v7h6M17 14l4 4-4 4M3 2v4',emphasis:'M4 8V4h4M16 4h4v4M4 16v4h4M16 20h4v-4M8 12h8M12 8v8',ending:'M5 21V3M5 4h13l-3 4 3 4H5',book:'M12 5C8 2 4 3 2 4v15c3-2 7-1 10 1M12 5c4-3 8-2 10-1v15c-3-2-7-1-10 1zM12 5v15'
};
function icon(key){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',iconPaths[key]||iconPaths.reason);svg.append(p);return svg;}
for(const el of document.querySelectorAll('[data-icon]'))el.append(icon(el.dataset.icon));
function revealHash(){if(!location.hash)return;const target=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(!target)return;let current=target;while(current){if(current.tagName==='DETAILS')current.open=true;current=current.parentElement;}target.scrollIntoView({block:'start'});}
const plainTheories={arousal:['감정이 움직이나?','놀람·긴장·감탄처럼 말하고 싶어지는 감정을 봅니다.','reaction'],curiosity:['답이 궁금한가?','이미 아는 것과 아직 모르는 것 사이의 질문을 봅니다.','reason'],distribution:['영상 밖의 이유는?','팬덤·공개 시점·홍보와 노출도 함께 봅니다.','rise'],structural:['어떻게 퍼졌나?','많이 본 것과 사람 사이로 전달된 것을 구분합니다.','development'],platform:['클릭 다음에는?','클릭·시청 지속·만족을 서로 다른 단계로 봅니다.','compare']};
async function load(){try{
 const response=await fetch('./data/research.json',{cache:'no-store'});if(!response.ok)throw Error();const data=await response.json();
 for(const t of data.theories){const simple=plainTheories[t.id];const a=node('article',null,'theory-card');a.id=t.id;const badge=node('span',null,'theory-icon');badge.append(icon(simple?.[2]||'book'));a.append(badge,node('h3',simple?.[0]||t.name),node('p',simple?.[1]||t.application));const details=node('details',null,'theory-source');details.append(node('summary','연구 내용·출처'));const link=node('a',t.citation+' ↗','source');if(new URL(t.url).protocol==='https:')link.href=t.url;link.target='_blank';link.rel='noopener noreferrer';details.append(link,node('h4',t.name),node('p',t.finding),node('p',t.application),node('p',t.boundary,'boundary'));a.append(details);document.getElementById('theory-cards').append(a);}
 const workflow=document.getElementById('workflow-content');for(const row of data.workflow){const a=node('article',null,'method-detail-row');a.append(node('h3',row.title),node('p',row.text));workflow.append(a);}
 if(data.comparisonMethod){const section=document.getElementById('comparison-details');const details=node('details',null,'method-detail-fold');details.append(node('summary','이번 12건은 어떻게 골랐나요?'),node('p',data.comparisonMethod.intro));for(const row of data.comparisonMethod.steps){const a=node('article',null,'method-detail-row');a.append(node('h3',row.title),node('p',row.text));details.append(a);}section.append(details);}
 document.getElementById('limits').textContent=data.currentLimits;revealHash();
 }catch{document.getElementById('error').textContent='상세 연구 근거를 불러오지 못했습니다. 새로고침해 주세요.';}}
window.addEventListener('hashchange',revealHash);load();
