"""Whoa research CLI. Comparative research is the default; publication needs review."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import html
import json
import math
import os
from pathlib import Path
import re
import sys

from collect import ROOT, api_key, duration_seconds, fetch
from media import save


def load_environment():
    for line in (ROOT / '.env').read_text(encoding='utf-8-sig').splitlines():
        if '=' in line and not line.lstrip().startswith('#'):
            key, value = line.split('=', 1)
            os.environ.setdefault(key.strip(), value.strip().strip('\"').strip("'"))


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def metadata(ids):
    rows = []
    for item in fetch(api_key(), id=','.join(ids), part='snippet,statistics,contentDetails')['items']:
        sn, st = item['snippet'], item.get('statistics', {})
        rows.append(dict(id=item['id'], title=html.unescape(sn['title']), channel=sn['channelTitle'],
                         channelId=sn['channelId'], publishedAt=sn['publishedAt'],
                         duration=duration_seconds(item['contentDetails']['duration']),
                         **{k: int(st[v]) if v in st else None for k, v in
                            [('views','viewCount'),('likes','likeCount'),('comments','commentCount')]}))
    return rows


def select_controls(target, pool, at):
    """Match channel, duration and recognizable format, then contrast a nearby-age pool."""
    def age(row):
        return (at-datetime.fromisoformat(row['publishedAt'].replace('Z','+00:00'))).total_seconds()/3600
    trailer = bool(re.search(r'예고편|\btrailer\b|\bteaser\b',target['title'],re.I))
    eligible = [v for v in pool if v['id'] != target['id'] and
                v['channelId'] == target['channelId'] and v['views'] is not None and
                v['duration'] and max(60, target['duration']*.5) <= v['duration'] <= min(600,target['duration']*2) and
                age(v) >= 24 and not re.search(r'instrumental|\binst\.?|반주|karaoke',v['title'],re.I) and
                (not trailer or re.search(r'예고편|\btrailer\b|\bteaser\b',v['title'],re.I))]
    eligible.sort(key=lambda v: (abs(math.log((age(v)+1)/(age(target)+1))),v['id']))
    shortlist = eligible[:12]
    if len(shortlist)<2:
        raise ValueError('동일 채널의 적합한 비교군이 2편 미만입니다. --controls로 검토한 두 영상을 지정하세요.')
    ranked = sorted(shortlist,key=lambda v:(v['views'],v['id']))
    if ranked[-1]['views'] == ranked[0]['views']:
        raise ValueError('조회 대비를 구분할 수 없습니다. 비교군을 다시 선정하세요.')
    return ranked[-1], ranked[0], eligible, shortlist


def plan_case(vid, controls=None):
    folder=ROOT/'.private/research'/vid;folder.mkdir(parents=True,exist_ok=True)
    dest=folder/'plan.json'
    if dest.exists() and not controls:
        return read(dest)
    target=metadata([vid])[0]
    now=datetime.now(timezone.utc)
    if controls:
        rows=metadata(list(controls));by_id={r['id']:r for r in rows}
        if len(by_id)!=2 or vid in by_id:raise ValueError('서로 다른 비교 영상 두 편이 필요합니다.')
        high,low=[by_id[i] for i in controls]
        if high['views'] is None or low['views'] is None or high['views']<=low['views']:
            raise ValueError('--controls는 대박 사례, 폭망 사례 순서로 지정하세요.')
        eligible=shortlist=rows;method='명시적으로 지정하고 검토한 비교군'
    else:
        result=fetch(api_key(),'search',part='snippet',channelId=target['channelId'],type='video',order='date',maxResults=50)
        ids=[x['id']['videoId'] for x in result.get('items',[])]
        rows=metadata(ids) if ids else []
        high,low,eligible,shortlist=select_controls(target,rows,now)
        method='같은 채널 최근 검색 결과 최대 50편에서 길이·인식 가능한 형식을 맞추고 반주를 제외했다. 게시 경과시간이 가까운 최대 12편 안에서 누적 조회 대비 선정'
    plan=dict(videoId=vid,mode='comparison',collectedAt=now.isoformat(),selection=method,
              target=target,high=high,low=low,eligible=eligible,shortlist=shortlist)
    save(dest,plan)
    print('PLAN',vid,'high='+high['id'],'low='+low['id'],flush=True)
    return plan


def media_ready(vid):
    return all((ROOT/'.private/mi'/vid/f).exists() for f in ['index.json','scene_summary.json'])


def ensure_media(vid):
    if media_ready(vid):return
    from media import analyze_video
    # Resume by server job status after a read timeout, never blindly resubmit a job.
    try:analyze_video(vid,'ENKO')
    except TimeoutError:
        state=ROOT/'.private/mi'/vid/'state.json'
        if not state.exists() or not read(state).get('assetId'):
            raise  # An import with unknown outcome must not be submitted twice.
        print('RESUME AFTER READ TIMEOUT',vid,flush=True)
        analyze_video(vid,'ENKO')


def clean_scene(text):
    # Never republish automatic lyric transcription as verified song text.
    text=re.sub(r'[“\"][^“\"]*[”\"]','(자동 인식 대사·가사 인용 생략)',text)
    return ' '.join(text.split())[:420]


def build_comparison_evidence(plan):
    from evidence import clean
    items=[];details={}
    for kind in ['high','target','low']:
        row=plan[kind];vid=row['id'];scenes=read(ROOT/'.private/mi'/vid/'scene_summary.json')['sceneSummaries']
        if not scenes:raise ValueError('NAVER MI 장면이 비어 있습니다: '+vid)
        prefix='v_'+vid+'_'
        items.append(dict(id=prefix+'metrics',type='metric',sourceVideoId=vid,
                          text=kind+' '+json.dumps(row,ensure_ascii=False)+'; collected '+plan['collectedAt']))
        chosen=[scenes[i] for i in sorted({round(i*(len(scenes)-1)/5) for i in range(6)})]
        for scene in chosen:
            items.append(dict(id=prefix+'scene_'+str(scene['scene']),type='mi_scene',sourceVideoId=vid,
                              startMs=scene['startMs'],endMs=scene['endMs'],text=clean_scene(scene['sceneSummary']['description'])))
        cache=ROOT/'.private/research/comments'/(vid+'.json')
        if cache.exists():comments=read(cache)
        else:
            samples=[];seen=set();errors=[]
            for order in ['relevance','time']:
                try:
                    raw=fetch(api_key(),'commentThreads',part='snippet',videoId=vid,maxResults=30,order=order,textFormat='plainText')
                    for item in raw.get('items',[]):
                        comment=item['snippet']['topLevelComment'];sn=comment['snippet']
                        if comment['id'] in seen or sn.get('authorChannelId',{}).get('value')==row['channelId']:continue
                        seen.add(comment['id']);samples.append(dict(selection=order,text=clean(sn.get('textDisplay',''))))
                except RuntimeError as e:errors.append(str(e))
            comments=dict(collectedAt=datetime.now(timezone.utc).isoformat(),samples=samples,errors=errors);save(cache,comments)
        selected=[]
        for order in ['relevance','time']:
            selected.extend([s for s in comments['samples'] if s['selection']==order and s['text'].strip()][:6])
        for i,sample in enumerate(selected,1):
            text=sample['text']
            if len(text)>180 or re.search(r'\blyrics\b',text,re.I):text='장문 댓글 또는 가사 전재: 공개 인용 생략.'
            items.append(dict(id=prefix+'comment_'+str(i),type='comment',sourceVideoId=vid,text=sample['selection']+' 표본: '+text[:160]))
        items.append(dict(id=prefix+'sampling',type='method',text=f"댓글 중복 ID 제거 {len(comments['samples'])}건 중 정렬별 최대 6개를 검토용 발췌. 댓글 오류 {len(comments['errors'])}건. 전체 시청자 비율이 아니며, 가사 전재·인물 근황을 인기 원인으로 삼지 않는다."))
        details[vid]=dict(scenes=scenes,comments=comments,selectedComments=selected)
    items.append(dict(id='comparison_design',type='method',text='세 영상의 NAVER MI를 실제 처리했다. 같은 채널·보컬·비슷한 길이와 가까운 게시 나이 후보를 우선했지만 같은 곡·같은 시점의 인과 대조군은 아니다. 대박/폭망은 선택한 비교군의 상대적 누적 조회 구분이며 대상보다 높거나 낮다고 보장하지 않는다. 노출·유지율·광고·공유 경로는 없다. 정보가 없는 팬덤 규모·추천 기여 순위·수치 임계값을 만들지 않는다. 도입·전개·시각 강조·마무리의 공통점과 차이로 쉬운 설명을 반박한다.'))
    value=dict(videoId=plan['videoId'],snapshotAt=plan['collectedAt'],evidence=items)
    from analyze import validate_evidence
    validate_evidence(value,24000)
    return value,details


def validate_bundle(bundle):
    from analyze import validate_report
    if bundle.get('mode')!='comparison' or not bundle.get('reviewedAt') or bundle.get('needsReview') is not False:
        raise ValueError('비교 결과를 검토한 reviewedAt/needsReview=false 표시가 필요합니다.')
    plan=bundle['plan'];ids=[plan[k]['id'] for k in ['high','target','low']]
    if len(set(ids))!=3:raise ValueError('서로 다른 세 영상이 필요합니다.')
    evidence=bundle['evidence'];eids={e['id'] for e in evidence}
    if len(eids)!=len(evidence):raise ValueError('중복 근거 ID')
    if not all(any(e['type']=='mi_scene' and e.get('sourceVideoId')==vid for e in evidence) for vid in ids):
        raise ValueError('세 영상 모두 실제 NAVER MI 장면 근거가 필요합니다.')
    bundle['analysis']=validate_report(bundle['analysis'],eids,True)
    for vid in ids:
        if not any(e['id'] in bundle['analysis']['evidenceIds'] and e.get('sourceVideoId')==vid for e in evidence):
            raise ValueError('분석 본문에 세 영상 모두의 근거를 인용해야 합니다.')
    if [r['id'] for r in bundle['comparisonStudy']['controls']]!=ids:raise ValueError('비교군 불일치')
    if bundle['sceneComparison'].get('videoId')!=plan['videoId'] or plan['target']['id']!=plan['videoId']:
        raise ValueError('분석 대상 불일치')
    dims=bundle['sceneComparison']['dimensions']
    if [d['key'] for d in dims]!=['opening','development','emphasis','ending']:raise ValueError('네 장면 관점이 필요합니다.')
    for dim in dims:
        if not dim.get('reading') or '검토가 필요합니다' in dim['reading']:
            raise ValueError('장면 비교 해석을 검토해야 합니다.')
        if [c['videoId'] for c in dim['cells']]!=ids:raise ValueError('각 관점에 세 영상이 필요합니다.')
        for cell in dim['cells']:
            if not cell['text'] or not cell['sources']:raise ValueError('장면 설명·근거 구간 누락')
            raw=read(ROOT/'.private/mi'/cell['videoId']/'scene_summary.json')['sceneSummaries']
            for source in cell['sources']:
                if not any(s['scene']==source['scene'] and s['startMs']==source['startMs'] and s['endMs']==source['endMs'] for s in raw):raise ValueError('실제 NAVER MI 구간과 불일치')
    return bundle


def draft_bundle(plan, value, details, report):
    """Build a complete editable review artifact; extractive scene slots need editorial review."""
    controls=[dict(plan[k],role=role,label=label,shortTitle=plan[k]['title']) for k,role,label in
              [('high','high','대박 사례'),('target','target','분석 대상'),('low','low','폭망 사례')]]
    analysis=report.get('analysis') if report else None
    headline=re.sub(r'\[[A-Za-z0-9_-]+\]','',(analysis or {}).get('verdict','비교 초안의 근거 검토가 필요합니다.')).strip()
    source_scenes=[];dimensions=[]
    axes=[('opening','도입','어떤 관심에서 시작하나'),('development','전개','어떤 정보와 상황이 바뀌나'),
          ('emphasis','강조','어떤 시각 단서를 강조하나'),('ending','마무리','어떤 상태와 질문을 남기나')]
    for index,(key,label,question) in enumerate(axes):
        cells=[]
        for row in controls:
            scenes=details[row['id']]['scenes'];scene=scenes[round(index*(len(scenes)-1)/3)]
            text=clean_scene(scene['sceneSummary']['description'])
            cells.append(dict(videoId=row['id'],title=label+' 구간 검토',text=text,
                              sources=[{k:scene[k] for k in ['scene','startMs','endMs']}]))
            source_scenes.append(dict(id=row['id'],label=row['title'],startMs=scene['startMs'],text=text))
        dimensions.append(dict(key=key,label=label,question=question,reading='장면 기능과 차이의 검토가 필요합니다.',cells=cells))
    limit='누적 조회와 게시 경과시간이 다른 탐색 비교다. 같은 채널이어도 곡·피처링·앨범·홍보와 노출이 다르며, 유지율·공유 경로는 없다. 대박/폭망은 선정 비교군 안의 상대 구분이다.'
    study=dict(headline=headline,takeaway=(analysis or {}).get('comparison','검토 대기'),selection=plan['selection'],limit=limit,
               controls=controls,collectedAt=plan['collectedAt'],selectionPool=plan['eligible'],scenes=source_scenes,
               findings=[dict(label=k,text=(analysis or {}).get(k,'검토 대기')) for k in ['observation','comparison','hypothesis']],
               presentation=dict(name=plan['target']['title'],headline=headline,brief=(analysis or {}).get('comparison','검토 대기'),points=[]))
    return dict(mode='comparison',needsReview=True,reviewedAt=None,plan=plan,analysis=analysis,evidence=value['evidence'],
                comparisonStudy=study,sceneComparison=dict(videoId=plan['videoId'],headline=headline,summary=study['takeaway'],dimensions=dimensions))


def publish(vid):
    bundle=validate_bundle(read(ROOT/'.private/research'/vid/'reviewed.json'))
    if bundle['plan']['videoId']!=vid:raise ValueError('파일 경로와 분석 대상 불일치')
    board=read(ROOT/'docs/data/board.json');video=next((v for v in board['videos'] if v['id']==vid),None)
    if video is None:
        row=bundle['plan']['target']
        video={k:row[k] for k in ['id','title','channel','channelId','publishedAt','views','likes','comments']}
        video.update(rank=len(board['videos'])+1,durationSeconds=row['duration'],thumbnail=f'https://i.ytimg.com/vi/{vid}/mqdefault.jpg',
                     source='registered',viewsPerHour=None,growthStatus='collecting',growthWindow=None)
        board['videos'].append(video)
    public_evidence=[{k:e[k] for k in ['id','type','text','startMs','endMs','sourceVideoId'] if k in e} for e in bundle['evidence']]
    video.update(comparisonStudy=bundle['comparisonStudy'],analysis=bundle['analysis'],evidence=public_evidence,
                 miStatus='complete',reviewedAt=bundle['reviewedAt'],analysisSnapshotAt=bundle['plan']['collectedAt'],
                 analyzedAt=bundle['reviewedAt'],analysisModel='qwen4-max + editorial evidence review')
    save(ROOT/'docs/data/board.json',board)
    path=ROOT/'docs/data/scene-comparisons.json';scenes=read(path)
    scenes['cases']=[c for c in scenes['cases'] if c['videoId']!=vid]+[bundle['sceneComparison']]
    save(path,scenes)
    save(ROOT/'.private/research'/vid/'status.json',dict(stage='published_locally',mode='comparison',complete=True,reviewedAt=bundle['reviewedAt']))
    print('COMPARISON PUBLISHED LOCALLY',vid,flush=True)


def run_case(plan):
    folder=ROOT/'.private/research'/plan['videoId']
    if (folder/'reviewed.json').exists() and (folder/'status.json').exists() and read(folder/'status.json').get('complete'):
        validate_bundle(read(folder/'reviewed.json'))
        print('COMPARISON ALREADY REVIEWED',plan['videoId'],flush=True)
        return
    save(folder/'status.json',dict(stage='media',mode='comparison',complete=False))
    for kind in ['target','high','low']:ensure_media(plan[kind]['id'])
    value,details=build_comparison_evidence(plan);save(folder/'evidence.json',value)
    save(folder/'source_details.json',details)
    save(folder/'status.json',dict(stage='qwen',mode='comparison',complete=False))
    from analyze import analyze
    if not (folder/'draft.json').exists() and not (folder/'draft_error.json').exists():
        try:save(folder/'draft.json',analyze(value))
        except (ValueError,RuntimeError) as error:
            # Keep raw Qwen response for editorial repair; never silently downgrade to single-video analysis.
            save(folder/'draft_error.json',dict(error=str(error),needsReview=True))
    report=read(folder/'draft.json') if (folder/'draft.json').exists() else None
    save(folder/'review_template.json',draft_bundle(plan,value,details,report))
    save(folder/'status.json',dict(stage='needs_review',mode='comparison',complete=False,mediaComplete=True))
    print('COMPARISON NEEDS REVIEW',plan['videoId'],flush=True)


def parser():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('ids',nargs='*')
    p.add_argument('--pending-comparisons',action='store_true',help='검토 완료 영상 중 비교 리서치가 없는 대상')
    p.add_argument('--single',action='store_true',help='명시적으로 단독 분석만 실행')
    p.add_argument('--plan',action='store_true',help='비교군 선정까지만 수행; NAVER MI/Qwen 호출 없음')
    p.add_argument('--controls',nargs=2,metavar=('HIGH','LOW'),help='단일 대상의 검토한 비교군 직접 지정')
    p.add_argument('--jobs',type=int,choices=[1,2,3],default=2)
    p.add_argument('--publish-reviewed',action='store_true',help='검토된 비교 결과만 로컬 웹보드에 반영')
    return p


def main(argv=None):
    args=parser().parse_args(argv);load_environment()
    ids=args.ids
    if args.pending_comparisons:
        ids += [v['id'] for v in read(ROOT/'docs/data/board.json')['videos'] if v.get('reviewedAt') and not v.get('comparisonStudy')]
    ids=list(dict.fromkeys(ids))
    if not ids and args.pending_comparisons:
        print('NO PENDING COMPARISONS',flush=True)
        return
    if not ids or any(not re.fullmatch(r'[A-Za-z0-9_-]{11}',i) for i in ids):raise ValueError('유효한 영상 ID를 지정하세요.')
    if args.controls and len(ids)!=1:raise ValueError('--controls는 대상 1편에만 사용합니다.')
    if args.single and (args.controls or args.publish_reviewed or args.plan):raise ValueError('--single과 비교 옵션을 함께 사용할 수 없습니다.')
    if args.publish_reviewed:
        for vid in ids:publish(vid)
        return
    if args.single:
        from evidence import build
        from analyze import analyze
        for vid in ids:
            ensure_media(vid);save(ROOT/'.private/reports'/(vid+'.json'),analyze(build(vid)))
        return
    plans=[plan_case(vid,args.controls) for vid in ids]
    if args.plan:return
    from analyze import settings
    settings()
    failures=[]
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        futures={pool.submit(run_case,p):p['videoId'] for p in plans}
        for future in as_completed(futures):
            try:future.result()
            except Exception as error:
                vid=futures[future];failures.append(vid)
                save(ROOT/'.private/research'/vid/'status.json',dict(stage='failed',mode='comparison',complete=False,error=str(error)))
                print('COMPARISON FAILED',vid,type(error).__name__,flush=True)
    if failures:raise RuntimeError('비교 완료로 처리하지 않은 대상: '+','.join(failures))


if __name__=='__main__':
    try:main()
    except (ValueError,RuntimeError,OSError) as error:
        print(str(error),file=sys.stderr);sys.exit(1)
