"""Model Atlas 的本机 SQLite 服务和静态数据导出工具。"""
import argparse
import datetime
import json
import mimetypes
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import webbrowser
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
SEED = ROOT / 'seed' / 'atlas.sqlite3'
DOCS = ROOT / 'docs'
DEFAULT_DB = ROOT / 'var' / 'atlas.sqlite3'
VENDORS = ('OpenAI', 'Anthropic', 'Google')
STATUSES = ('讨论分档', '暂定', '专项暂定', '内部候选', '实验配置', '传闻预测', '下沿', '上沿', 'G5 标杆')
LIMITS = {'tier': 7, 'vendor': 16, 'name': 120, 'status': 16, 'date': 10, 'record': 300, 'note': 2000}
DEFAULT_STATUS = '讨论分档'
HOST = '127.0.0.1'


class Conflict(Exception):
    """保存前需要用户处理的数据冲突。"""


def initialize(path):
    """首次启动安装种子数据，独立的工作库保留本机后续修改。"""
    if path.resolve() == SEED.resolve() or (path.exists() and path.samefile(SEED)):
        raise ValueError('请将工作库放在种子库之外')
    if DOCS.resolve() in path.resolve().parents:
        raise ValueError('请将工作库放在静态网站目录之外')
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent) as tmp:
            with SEED.open('rb') as seed:
                shutil.copyfileobj(seed, tmp)
            tmp.flush()
            os.fsync(tmp.fileno())
            try:
                os.link(tmp.name, path)
            except FileExistsError:
                pass  # 另一个进程已完成初始化
    with closing(sqlite3.connect(path)) as db:
        if not db.execute('SELECT revision, updated FROM meta WHERE id=1').fetchone():
            raise ValueError('数据库缺少版本信息')


def tier_rank(tier):
    match = re.fullmatch(r'G([1-9][0-9]{0,2})(\.5)?([+-]?)', tier)
    if not match:
        raise ValueError('请使用 G6、G6.5、G6+ 或 G6.5- 等档位格式')
    generation, half, offset = match.groups()
    return 6 * int(generation) + (3 if half else 0) + {'-': -1, '': 0, '+': 1}[offset]


def validate(payload):
    if not isinstance(payload, dict) or set(payload).difference(LIMITS, {'revision', 'id'}):
        raise ValueError('请求字段有误')
    if type(payload.get('revision')) is not int or payload['revision'] < 0:
        raise ValueError('版本号有误，请刷新网页')
    identity = payload.get('id')
    if identity is not None and (type(identity) is not int or not 0 < identity < 2 ** 63):
        raise ValueError('条目编号有误')
    row = {}
    for key, size in LIMITS.items():
        value = payload.get(key, '')
        if not isinstance(value, str) or len(value) > size or re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]', value):
            raise ValueError(f'{key} 字段须为至多 {size} 字的文本')
        row[key] = value.strip()
    row['tier'] = row['tier'].upper().replace('−', '-')
    row['status'] = row['status'] or DEFAULT_STATUS
    tier_rank(row['tier'])
    if row['vendor'] not in VENDORS or row['status'] not in STATUSES:
        raise ValueError('请选择有效的厂商和定位')
    if not row['name'] or not row['name'].isprintable():
        raise ValueError('请输入单行模型名称')
    if row['date']:
        try:
            if datetime.date.fromisoformat(row['date']).isoformat() != row['date']:
                raise ValueError()
        except ValueError:
            raise ValueError('请填写有效日期，格式为 YYYY-MM-DD') from None
    return row


def save(path, payload):
    row = validate(payload)
    identity = payload.get('id')
    with closing(sqlite3.connect(path)) as db, db:
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('BEGIN IMMEDIATE')
        revision, = db.execute('SELECT revision FROM meta WHERE id=1').fetchone()
        if revision != payload['revision']:
            raise Conflict('其他窗口已更新数据库，请先保留本次输入，再刷新页面')
        if db.execute('SELECT 1 FROM models WHERE name=? COLLATE NOCASE AND id<>?',
                      (row['name'], identity or 0)).fetchone():
            raise Conflict('模型名称已经存在，请编辑已有条目或补充配置名称')
        db.execute('INSERT OR IGNORE INTO tiers(tier, rank) VALUES (?,?)',
                   (row['tier'], tier_rank(row['tier'])))
        if identity is None:
            cursor = db.execute('''INSERT INTO models(tier,vendor,name,status,date,record,note)
                VALUES (:tier,:vendor,:name,:status,:date,:record,:note)''', row)
            identity = cursor.lastrowid
        else:
            cursor = db.execute('''UPDATE models SET tier=:tier, vendor=:vendor, name=:name,
                status=:status, date=:date, record=:record, note=:note WHERE id=:id''',
                                dict(row, id=identity))
            if not cursor.rowcount:
                raise Conflict('条目已变更，请刷新页面')
        db.execute('UPDATE meta SET revision=revision+1, updated=? WHERE id=1',
                   (datetime.date.today().isoformat(),))
    return identity


def snapshot(path, local=True):
    with closing(sqlite3.connect(path)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute('BEGIN')
        updated, revision = db.execute('SELECT updated, revision FROM meta WHERE id=1').fetchone()
        tiers = {key: [] for key, in db.execute('SELECT tier FROM tiers ORDER BY rank')}
        for item in db.execute('SELECT id,tier,vendor,name,status,date,record,note FROM models ORDER BY id'):
            model = {k: item[k] for k in ('vendor','name','status','date','record','note') if item[k]}
            if local:
                model['id'] = item['id']
            elif model['status'] == DEFAULT_STATUS:
                del model['status']
            tiers[item['tier']].append(model)
    result = {'updated': updated, 'tiers': tiers}
    if local:
        result['revision'] = revision
    return result


def javascript(path, local=True):
    data = json.dumps(snapshot(path, local), ensure_ascii=False, indent=None if local else 2)
    data = data.replace('<', r'\u003c').replace('\u2028', r'\u2028').replace('\u2029', r'\u2029')
    return ('window.ATLAS = ' + data + ';\n').encode('utf-8')


def export(path, outfile):
    data = javascript(path, local=False)
    with tempfile.NamedTemporaryFile(dir=outfile.parent, delete=False) as stream:
        stream.write(data)
    os.replace(stream.name, outfile)


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def answer(self, code, data, mime='application/json; charset=utf-8'):
        if isinstance(data, dict):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    def allowed(self):
        host = self.headers.get('Host')
        port = self.server.server_port
        return (host in {f'{HOST}:{port}', f'localhost:{port}'}
                and self.headers.get('Origin', f'http://{host}') == f'http://{host}'
                and self.headers.get('Sec-Fetch-Site') not in ('cross-site', 'same-site'))

    def do_GET(self):
        if not self.allowed():
            return self.answer(403, {'error': '请从本机地址访问'})
        url = unquote(self.path.split('?', 1)[0])
        if url == '/data.js':
            try:
                return self.answer(200, javascript(self.server.database), 'application/javascript; charset=utf-8')
            except sqlite3.Error:
                return self.answer(503, {'error': '读取数据库失败'})
        if url == '/':
            url = '/index.html'
        if re.fullmatch(r'/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?:html|css|js|webp|png|svg|woff2)', url):
            file = (self.server.docs / url[1:]).resolve()
            if self.server.docs in file.parents and file.is_file():
                mime = mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
                return self.answer(200, file.read_bytes(), mime)
        return self.answer(404, {'error': '找不到该资源'})

    do_HEAD = do_GET

    def do_POST(self):
        if not self.allowed():
            return self.answer(403, {'error': '只允许本机同源写入'})
        if self.path != '/api/models':
            return self.answer(404, {'error': '路径有误'})
        if self.headers.get_content_type() != 'application/json':
            return self.answer(415, {'error': '请使用 JSON 提交'})
        try:
            size = self.headers.get('Content-Length', '')
            if not re.fullmatch('[0-9]{1,5}', size) or int(size) > 32768:
                return self.answer(413, {'error': '请求长度有误'})
            body = json.loads(self.rfile.read(int(size)).decode('utf-8'))
            self.answer(200, {'id': save(self.server.database, body)})
        except Conflict as exc:
            self.answer(409, {'error': str(exc)})
        except (UnicodeError, json.JSONDecodeError, RecursionError):
            self.answer(400, {'error': 'JSON 格式有误'})
        except ValueError as exc:
            self.answer(400, {'error': str(exc)})
        except sqlite3.Error:
            self.answer(503, {'error': '写入失败，请检查数据库权限及占用情况'})


def make_server(path, port, docs=DOCS):
    httpd = ThreadingHTTPServer((HOST, port), Handler)
    httpd.database = path
    httpd.docs = docs.resolve()
    return httpd


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--open', action='store_true', help='启动后打开默认浏览器')
    parser.add_argument('--port', type=int, default=8765, help='本机端口，默认 8765')
    parser.add_argument('--db', type=Path, default=DEFAULT_DB, help='SQLite 工作库路径')
    parser.add_argument('--export', action='store_true', help='将全部记录及备注导出至 docs/data.js')
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error('端口范围为 0 到 65535')
    try:
        initialize(args.db)
        if args.export:
            export(args.db, DOCS / 'data.js')
            print('已导出 docs/data.js，包含所有模型及其备注。')
            return
        with make_server(args.db, args.port) as httpd:
            print(f'Model Atlas  http://{HOST}:{httpd.server_port}/', flush=True)
            print(f'工作库  {args.db.resolve()}  （按 Ctrl+C 退出）', flush=True)
            if args.open:
                webbrowser.open(f'http://{HOST}:{httpd.server_port}/')
            httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    except (sqlite3.Error, OSError, ValueError) as exc:
        sys.exit(f'操作失败，请检查工作库或端口。{exc}')


if __name__ == '__main__':
    main()
