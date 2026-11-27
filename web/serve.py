#!/usr/bin/env python3
"""Static server with the cross-origin isolation headers that WebAssembly threads need.

Binds to 127.0.0.1 only. Usage: serve.py <dir> [port] [--no-isolation]

--no-isolation leaves the headers out, like GitHub Pages, so the service worker has to add them.
"""
import functools
import http.server
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".js": "text/javascript",
        ".wasm": "application/wasm",
        ".data": "application/octet-stream",
        ".gltf": "model/gltf+json",
    }

    isolation = True

    def end_headers(self):
        if self.isolation:
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    Handler.isolation = "--no-isolation" not in sys.argv
    root = args[0]
    port = int(args[1]) if len(args) > 1 else 8000
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=root))
    print(f"serving {root} on http://127.0.0.1:{port} (isolation headers {'on' if Handler.isolation else 'off'})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
