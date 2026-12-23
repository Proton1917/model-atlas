"""在临时目录检查种子、编辑、导出和本机 HTTP 接口。"""
import concurrent.futures
import http.client
import json
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path

import server


def parse_data(content):
    return json.loads(content.decode().split('window.ATLAS = ')[1].strip().removesuffix(';'))


class TestAtlas(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.db = self.folder / 'var' / 'atlas.sqlite3'
        server.initialize(self.db)
        self.initial = server.snapshot(self.db)
        self.row = dict(revision=self.initial['revision'], tier='G6.5+', vendor='OpenAI',
                        name='新模型', status='讨论分档', date='2026-12-23',
                        record='资料来源', note='第一行\n</script>')

    def test_initial_snapshot(self):
        self.assertEqual(self.initial['updated'], '2026-12-23')
        tiers = self.initial['tiers']
        self.assertEqual(len(tiers), 29)
        self.assertEqual(tiers['G6-'], [])
        self.assertIn('Model 7', [row['name'] for row in tiers['G6']])
        self.assertTrue({'Model 4', 'Claude Fable 5.2', 'Claude Opus 5.5'}.issubset({r['name'] for r in tiers['G5.5']}))
        opus = next(row for row in tiers['G5.5+'] if row['name'] == 'Claude Opus 5.6（Model 6）')
        self.assertEqual(opus['status'], '内部候选')
        self.assertIn('候选代号', opus['note'])
        rows = [record for entries in tiers.values() for record in entries]
        self.assertEqual(len(rows), 121)
        self.assertEqual(len({row['id'] for row in rows}), 121)
        self.assertEqual(sum('date' in row for row in rows), 88)
        self.assertEqual(list(tiers), sorted(tiers, key=server.tier_rank))
        self.assertEqual([row['name'] for row in tiers['G5.5+']],
                         ['GPT-6.3 Astra Persistent', 'Claude Opus 5.6（Model 6）'])
        with closing(sqlite3.connect(self.db)) as connection:
            self.assertEqual(connection.execute('PRAGMA integrity_check').fetchone(), ('ok',))
            self.assertEqual(connection.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_edit_restart_export(self):
        identity = server.save(self.db, self.row)
        server.initialize(self.db)
        current = server.snapshot(self.db)
        self.assertEqual(current['tiers']['G6.5+'][0]['id'], identity)
        self.assertEqual(current['revision'], self.initial['revision'] + 1)
        edit = dict(self.row, tier='g6.5−', id=identity, status='专项暂定', date='',
                    revision=current['revision'])
        self.assertEqual(server.save(self.db, edit), identity)
        destination = self.folder / 'data.js'
        server.export(self.db, destination)
        data = destination.read_bytes()
        self.assertNotIn(b'</script>', data)
        published = parse_data(data)
        self.assertNotIn('revision', published)
        self.assertEqual(list(published['tiers'])[-3:], ['G6', 'G6.5-', 'G6.5+'])
        self.assertEqual(published['tiers']['G6.5+'], [])
        row = published['tiers']['G6.5-'][0]
        self.assertNotIn('id', row)
        self.assertNotIn('date', row)
        self.assertEqual(row['note'], self.row['note'])
        self.assertEqual(row['status'], '专项暂定')
        self.assertEqual(server.snapshot(server.SEED), self.initial)

    def test_invalid_payload_and_conflicts_leave_data_intact(self):
        for invalid in [dict(tier='G6.7'), dict(name=' '), dict(vendor='?'), dict(id=False),
                        dict(date='2026-02-30'), dict(status='X'), dict(note='a' * 2001),
                        dict(revision=None), dict(name='\ud800')]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                server.save(self.db, dict(self.row, **invalid))
        for invalid in [dict(id=99999), dict(name='gpt-3.5'), dict(revision=0)]:
            with self.subTest(invalid=invalid), self.assertRaises(server.Conflict):
                server.save(self.db, dict(self.row, **invalid))
        self.assertEqual(server.snapshot(self.db), self.initial)

    def test_concurrent_edit(self):
        def submit(index):
            try:
                server.save(self.db, dict(self.row, name=f'配置 {index}'))
                return True
            except server.Conflict:
                return False
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            self.assertEqual(sum(pool.map(submit, [1, 2])), 1)
        self.assertEqual(len(server.snapshot(self.db)['tiers']['G6.5+']), 1)

    def test_http(self):
        docs = self.folder / 'docs'
        docs.mkdir()
        (docs / 'index.html').write_text('Model Atlas')
        (docs / 'data.js').write_text('static')
        (docs / 'external.js').symlink_to(self.db)
        with server.make_server(self.db, 0, docs) as httpd:
            thread = threading.Thread(target=httpd.serve_forever)
            thread.start()

            def request(code, path='/', body=None, headers=None):
                with closing(http.client.HTTPConnection('127.0.0.1', httpd.server_port, timeout=4)) as conn:
                    conn.request('POST' if body else 'GET', path, body=body, headers=headers or {})
                    response = conn.getresponse()
                    content = response.read()
                    self.assertEqual(response.status, code, content)
                    self.assertEqual(response.getheader('Cache-Control'), 'no-store')
                    return content

            try:
                self.assertEqual(request(200), b'Model Atlas')
                self.assertEqual(parse_data(request(200, '/data.js?v=1')), self.initial)
                request(404, '/external.js')
                request(404, '/%2e%2e/var/atlas.sqlite3')
                request(403, headers={'Host': 'invalid.example'})
                route = '/api/models'
                body = json.dumps(self.row)
                headers = {'Content-Type': 'application/json; charset=UTF-8'}
                request(415, route, body)
                request(403, route, body, dict(headers, Origin='https://example.org'))
                request(400, route, '{', headers)
                identity = json.loads(request(200, route, body, headers))['id']
                request(409, route, body, headers)
                live = parse_data(request(200, '/data.js'))
                self.assertEqual(live['tiers']['G6.5+'][0]['id'], identity)
                body = json.dumps(dict(self.row, id=identity, name='更新', revision=live['revision']))
                request(200, route, body, headers)
                self.assertEqual(parse_data(request(200, '/data.js'))['tiers']['G6.5+'][0]['name'], '更新')
            finally:
                httpd.shutdown()
                thread.join()


if __name__ == '__main__':
    unittest.main()
