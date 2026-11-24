#!/bin/sh
cd "$(dirname "$0")" || exit 1

node_cmd="$(command -v node || true)"
if [ -z "$node_cmd" ] && [ -x "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" ]; then
  node_cmd="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
fi
if [ -z "$node_cmd" ]; then
  printf '%s\n' '请先安装 Node.js 24.13 或更高版本。'
  exit 1
fi
if [ ! -f frontend/dist/index.html ] || [ ! -f llm-wiki/dist/server.mjs ] || [ ! -x rag/hxrag/build/hxrag ]; then
  printf '%s\n' '请先在项目目录运行 npm ci 和 npm run build。'
  exit 1
fi
exec "$node_cmd" frontend/server/index.mjs
