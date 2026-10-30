"""Loopback OTLP test sink: scans in memory; persists only counts/hashes/booleans.

No payload, credential, cookie, token or manuscript is written to disk/stdout.
A separate negative-control channel proves the detector without clearing evidence.
"""
import gzip
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import sys

CANARIES = [b'SYNTHETIC_OFFLINE_MANUSCRIPT_CANARY_304', b'SYNTHETIC_PRIVATE_TITLE_304',
            b'synthetic offline passphrase']
CANARIES += [os.environ[key].encode() for key in ['IWRITE_DEMO_AUTOR_A_PASSWORD', 'IWRITE_DEMO_AUTOR_B_PASSWORD'] if os.environ.get(key)]
state = {'signals': {}, 'leaks': 0, 'negative_control_detected': False,
         'auth_login_span': False, 'offline_preparation_span': False, 'sha': os.environ['IWRITE_TEST_SHA']}
path = Path(sys.argv[2])

def save():
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(state, indent=2) + '\n')
    temporary.replace(path)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_GET(self):
        body = json.dumps(state).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        size = int(self.headers.get('Content-Length', '0'))
        if size > 8 * 1024 * 1024:
            self.send_error(413)
            return
        body = self.rfile.read(size)
        if self.headers.get('Content-Encoding') == 'gzip':
            body = gzip.decompress(body)
        matches = sum(canary in body for canary in CANARIES)
        if self.path == '/negative-control':
            state['negative_control_detected'] = matches >= 3
        elif self.path in ['/v1/traces', '/v1/logs', '/v1/metrics']:
            signal = self.path.rsplit('/', 1)[-1]
            previous = state['signals'].get(signal, {'batches': 0, 'bytes': 0})
            state['signals'][signal] = {'batches': previous['batches'] + 1, 'bytes': previous['bytes'] + len(body),
                                       'last_sha256': hashlib.sha256(body).hexdigest()}
            state['leaks'] += matches
            if signal == 'traces':
                state['auth_login_span'] |= b'/api/auth/login' in body
                state['offline_preparation_span'] |= b'/api/scenes/' in body and b'/offline' in body
        else:
            self.send_error(404)
            return
        save()
        self.send_response(200)
        self.send_header('Content-Type', 'application/x-protobuf')
        self.end_headers()

save()
HTTPServer(('127.0.0.1', int(sys.argv[1])), Handler).serve_forever()
