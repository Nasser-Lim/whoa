"""Rebuild research evidence from cached samples; no network calls or inferred history."""
from datetime import datetime
import json
import hashlib
from pathlib import Path
import re
from collect import ROOT


def enrich(value, video, samples, coding=None):
    value = json.loads(json.dumps(value))
    items = [e for e in value['evidence'] if e['type'] != 'comment' and e['id'] not in {'comment_method', 'research_metrics', 'comment_coding'}]
    coding = coding or {}
    digest = hashlib.sha256(json.dumps(samples, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    if coding and coding.get('sampleDigest') != digest:
        raise ValueError('Codebook does not match this exact comment sample')
    excluded = set(coding.get('excluded', []))
    for index, sample in enumerate(samples, 1):
        text = sample['text'][:220]
        if index in excluded:
            text = '인물 근황에 대한 미확인 주장 포함: 인용과 인기 원인 판단에서 제외.'
        if str(index) in coding.get('redactedExcerpts', {}):
            text = coding['redactedExcerpts'][str(index)]
        items.append({'id': f'sample_{index}', 'type': 'comment', 'text': f"{sample['selection']} 표본 {index}: {text}", 'sourceVideoId': video['id']})
    groups = {order: sum(s['selection'] == order for s in samples) for order in ('relevance', 'time')}
    items.append({'id': 'comment_method', 'type': 'method', 'text': f"중복 댓글 ID 제거 후 {len(samples)}개; 관련도순 {groups['relevance']}, 최신순 {groups['time']}. 서로 다른 댓글 ID가 같은 작성자인지는 확인하지 않았다. 전체 표본을 검토하되 공개 인용은 220자로 제한한다. 답글 미수집, 비확률 표본, 정렬별 편향이 있다. 표본 내 건수만 계산하며 전체 시청자 비율·인과·통계적 유의성을 주장하지 않는다. 미확인 인물 근황을 포함한 {len(excluded)}개는 내용 인용에서 제외했지만 수집 분모에는 남긴다."})
    age = (datetime.fromisoformat(value['snapshotAt']) - datetime.fromisoformat(video['publishedAt'].replace('Z', '+00:00'))).total_seconds()/3600
    ratios = []
    if video.get('views'):
        for key, label in [('likes','좋아요'), ('comments','댓글')]:
            if video.get(key) is not None:
                ratios.append(f"조회 1,000회당 {label} {video[key]/video['views']*1000:.2f}건")
    items.append({'id':'research_metrics','type':'metric','text':f"스냅샷 기준 게시 후 {age:.2f}시간. " + ', '.join(ratios) + '. 단순 누적 건수 비율로 중복 재생·댓글 및 노출 차이가 남는다. CTR, 유지율, 고유 시청자의 반응 확률 또는 인과 효과가 아니다.'})
    summaries = []
    for category in coding.get('categories', []):
        indices = category['indices']
        if len(set(indices)) != len(indices) or any(i < 1 or i > len(samples) or i in excluded for i in indices):
            raise ValueError('Invalid coding indices')
        counts = {o: sum(samples[i-1]['selection'] == o for i in indices) for o in groups}
        summaries.append(f"{category['name']}: {len(indices)}/{len(samples)} (관련도 {counts['relevance']}/{groups['relevance']}, 최신 {counts['time']}/{groups['time']}). 기준: {category['rule']}. 해당 표본 ID: " + ', '.join('sample_'+str(i) for i in indices))
    timestamps = [i for i,s in enumerate(samples,1) if i not in excluded and re.search(r'\b\d{1,2}:\d{2}\b',s['text'])]
    summaries.append(f'시간표기 포함 댓글: {len(timestamps)}/{len(samples)}. 자동 문자열 검출이며 실제 반복 재생의 측정치가 아니다.')
    items.append({'id':'comment_coding','type':'method','text':'전체 표본을 읽은 단일 AI 검토자의 탐색적 복수 코딩. 독립 이중 코딩·신뢰도 검증 미실시. 미분류는 표현이 없다는 뜻이며 반대 감정이라는 뜻이 아니다. 범주별 합은 중복될 수 있다. ' + ' | '.join(summaries)})
    for item in items:
        if item['id']=='limitations':
            item['text']=item['text'].replace('검증할 가설과 SBS 적용 실험','검증할 가설과 경쟁 설명·반증 조건')
    value['evidence'] = items
    return value


if __name__ == '__main__':
    import argparse
    from analyze import validate_evidence
    parser=argparse.ArgumentParser()
    parser.add_argument('video_id')
    args=parser.parse_args()
    vid=args.video_id
    if not re.fullmatch(r'[A-Za-z0-9_-]{11}',vid):
        raise ValueError('Invalid video ID')
    board=json.loads((ROOT/'docs/data/board.json').read_text(encoding='utf-8'))
    video=next(v for v in board['videos'] if v['id']==vid)
    path=ROOT/'.private/evidence'/f'{vid}.json'
    value=json.loads(path.read_text(encoding='utf-8'))
    samples=json.loads((ROOT/'.private/comments'/f'{vid}.json').read_text(encoding='utf-8'))['samples']
    codepath=ROOT/'.private/coding'/f'{vid}.json'
    coding=json.loads(codepath.read_text(encoding='utf-8')) if codepath.exists() else None
    value=enrich(value,video,samples,coding)
    serialized,_=validate_evidence(value,24000)
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(vid, 'evidence characters:',len(serialized))
