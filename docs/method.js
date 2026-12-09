"use strict";
const node=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
async function load(){try{
 const response=await fetch('./data/research.json');if(!response.ok)throw Error();const data=await response.json();
 document.getElementById('principle').textContent=data.principle;document.getElementById('limits').textContent=data.currentLimits;
 if(data.comparisonMethod){const section=document.getElementById('comparison');section.append(node('p',data.comparisonMethod.intro));for(const row of data.comparisonMethod.steps){const a=node('article','');a.append(node('h3',row.title),node('p',row.text));section.append(a);}}
 for(const t of data.theories){const a=node('article','');a.id=t.id;a.append(node('h2',t.name));const link=node('a',t.citation+' ↗','source');if(new URL(t.url).protocol==='https:')link.href=t.url;link.target='_blank';link.rel='noopener noreferrer';a.append(link,node('h3','연구가 말하는 것'),node('p',t.finding),node('h3','Whoa에서 확인할 것'),node('p',t.application),node('p',t.boundary,'boundary'));document.getElementById('theories').append(a);}
 for(const [id,key] of [['workflow','workflow'],['levels','evidenceLevels']])for(const row of data[key]){const a=node('article','');a.append(node('h3',row.title),node('p',row.text));document.getElementById(id).append(a);}
 if(location.hash)document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
 }catch{document.getElementById('error').textContent='연구 방법을 불러오지 못했습니다. 새로고침해 주세요.';}}
load();
