#!/usr/bin/env python3
"""在本机浏览器中预览博客，保存文章后自动刷新。"""

import errno
import os
from pathlib import Path
import socket
import subprocess
import sys


def main():
    root = Path(__file__).resolve().parent
    os.chdir(root)
    os.environ["TZ"] = "Asia/Shanghai"
    hexo = root / "node_modules/.bin/hexo"
    if not hexo.is_file() or not (root / "node_modules/hexo-server/index.js").is_file():
        subprocess.run(["npm", "ci", "--include=dev"], check=True)

    host = "127.0.0.1"
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            probe.bind((host, 4000))
        except OSError as error:
            if error.errno != errno.EADDRINUSE:
                raise
            probe.bind((host, 0))
        port = str(probe.getsockname()[1])

    os.execv(hexo, [str(hexo), "server", "--ip", host, "--port", port, "--open"])


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print()
    except FileNotFoundError as error:
        if error.filename != "npm":
            raise
        sys.exit("请先安装 Node.js 24 或更高版本（含 npm）。")
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
