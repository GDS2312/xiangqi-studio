#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

echo "1/3 构建生产包..."
npm run build

# Ensure GitHub Pages serves dotfiles cleanly (no Jekyll interference)
touch dist/.nojekyll

REPO_URL="$(git remote get-url origin)"
echo "2/3 推送静态站点到 gh-pages 分支 ($REPO_URL)..."

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
cp -R dist/. "$TMP_DIR/"

cd "$TMP_DIR"
git init -q
git checkout -b gh-pages -q
git add -A
git commit -q -m "Deploy xiangqi-studio $(date '+%Y-%m-%d %H:%M:%S')"
git push -f "$REPO_URL" gh-pages

echo "3/3 部署完成！永久访问地址：https://gds2312.github.io/xiangqi-studio/"
