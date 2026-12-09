import unittest
import copy
from datetime import datetime, timezone
from unittest.mock import patch
import research


def row(id,views,age,duration=200,channel='same',title='Song'):
    at=datetime(2026,12,9,tzinfo=timezone.utc)
    from datetime import timedelta
    return dict(id=id,views=views,duration=duration,channelId=channel,title=title,
                publishedAt=(at-timedelta(hours=age)).isoformat())


class ComparisonDefaultsTest(unittest.TestCase):
    def test_default_is_comparison_and_single_is_opt_in(self):
        self.assertFalse(research.parser().parse_args(['abcdefghijk']).single)
        self.assertTrue(research.parser().parse_args(['abcdefghijk','--single']).single)

    def test_selection_excludes_wrong_format_and_too_recent(self):
        at=datetime(2026,12,9,tzinfo=timezone.utc);target=row('target',100,48)
        pool=[row('high',500,72),row('low',10,96),row('instrument',1000,50,title='Song (Instrumental)'),
              row('other',2000,48,channel='other'),row('fresh',1,2),row('long',900,60,duration=2000)]
        high,low,eligible,_=research.select_controls(target,pool,at)
        self.assertEqual((high['id'],low['id']),('high','low'))
        self.assertEqual({r['id'] for r in eligible},{'high','low'})

    def test_missing_comparators_fails_instead_of_falling_back_to_single(self):
        with self.assertRaisesRegex(ValueError,'2편 미만'):
            research.select_controls(row('target',100,48),[row('only',10,60)],datetime(2026,12,9,tzinfo=timezone.utc))

    def test_trailer_selection_excludes_unrelated_promotions(self):
        at=datetime(2026,12,9,tzinfo=timezone.utc)
        target=row('target',100,48,title='영화 티저 예고편')
        pool=[row('high',500,72,title='영화 본 예고편'),row('low',10,96,title='Movie trailer'),
              row('interview',9999,60,title='배우 인터뷰')]
        high,low,_,_=research.select_controls(target,pool,at)
        self.assertEqual((high['id'],low['id']),('high','low'))

    def test_unreviewed_bundle_cannot_publish(self):
        with self.assertRaisesRegex(ValueError,'검토'):
            research.validate_bundle(dict(mode='comparison',needsReview=True))

    def test_target_only_scene_evidence_cannot_be_comparison(self):
        plan={k:dict(id=k) for k in ['high','target','low']}
        with self.assertRaisesRegex(ValueError,'세 영상 모두'):
            research.validate_bundle(dict(mode='comparison',reviewedAt='now',needsReview=False,plan=plan,
                evidence=[dict(id='target_scene',type='mi_scene',sourceVideoId='target')]))

    def test_plan_does_not_run_paid_media_or_qwen(self):
        with patch.object(research,'load_environment'),patch.object(research,'plan_case',return_value={}) as plan,patch.object(research,'run_case') as run:
            research.main(['abcdefghijk','--plan'])
            plan.assert_called_once();run.assert_not_called()

    def test_resume_does_not_reprocess_cached_media(self):
        with patch.object(research,'media_ready',return_value=True),patch('media.analyze_video') as media:
            research.ensure_media('abcdefghijk');media.assert_not_called()


class ComparisonPublicationTest(unittest.TestCase):
    def setUp(self):
        self.ids=['h'*11,'t'*11,'l'*11]
        plan=dict(videoId=self.ids[1],**{k:dict(id=v) for k,v in zip(['high','target','low'],self.ids)})
        self.analysis=dict(evidenceIds=['e0','e1','e2'])
        source=dict(scene=1,startMs=0,endMs=1000)
        self.raw=dict(sceneSummaries=[source])
        self.bundle=dict(mode='comparison',reviewedAt='2026-12-09',needsReview=False,plan=plan,analysis=self.analysis,
            evidence=[dict(id='e'+str(i),type='mi_scene',sourceVideoId=v) for i,v in enumerate(self.ids)],
            comparisonStudy=dict(controls=[dict(id=v) for v in self.ids]),
            sceneComparison=dict(videoId=self.ids[1],dimensions=[dict(key=k,reading='실제 장면 차이를 검토했습니다.',
                cells=[dict(videoId=v,text='관측 장면',sources=[dict(source)]) for v in self.ids])
                for k in ['opening','development','emphasis','ending']]))

    def validate(self):
        with patch('analyze.validate_report',return_value=self.analysis),patch.object(research,'read',return_value=self.raw):
            return research.validate_bundle(self.bundle)

    def test_reviewed_three_source_bundle_passes(self):
        self.assertIs(self.validate(),self.bundle)

    def test_fabricated_source_interval_is_rejected(self):
        self.bundle['sceneComparison']['dimensions'][0]['cells'][0]['sources'][0]['endMs']=99999
        with self.assertRaisesRegex(ValueError,'구간과 불일치'):self.validate()

    def test_report_cannot_ignore_both_comparators(self):
        self.analysis['evidenceIds']=['e1']
        with self.assertRaisesRegex(ValueError,'세 영상 모두의 근거'):self.validate()

    def test_extract_only_placeholder_cannot_be_published(self):
        self.bundle['sceneComparison']['dimensions'][0]['reading']='장면 기능과 차이의 검토가 필요합니다.'
        with self.assertRaisesRegex(ValueError,'해석을 검토'):self.validate()

    def test_wrong_target_is_rejected(self):
        self.bundle['sceneComparison']['videoId']=self.ids[0]
        with self.assertRaisesRegex(ValueError,'분석 대상 불일치'):self.validate()


if __name__=='__main__':unittest.main()
