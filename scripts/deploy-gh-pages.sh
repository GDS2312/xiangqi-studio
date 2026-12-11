#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

echo "1/3 构建生产包..."
npm run build
touch dist/.nojekyll

REPO_URL="$(git remote get-url origin)"
echo "2/3 增量推送静态站点到 gh-pages 分支 ($REPO_URL)..."

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

# Clone only gh-pages tip (depth 1) so future deploys only upload tiny JS/CSS diffs!
if git clone --depth 1 --branch gh-pages "$REPO_URL" "$TMP_DIR" 2>/dev/null; then
  find "$TMP_DIR" -mindepth 1 -maxdepth 1 ! -name '.git' -exec rm -rf {} +
else
  git init -q "$TMP_DIR"
  git -C "$TMP_DIR" checkout -b gh-pages -q
fi

cp -R dist/. "$TMP_DIR/"

cd "$TMP_DIR"
git add -A
if git diff --cached --quiet; then
  echo "无文件变更，跳过推送。"
else
  git commit -q -m "Deploy xiangqi-studio $(date '+%Y-%m-%d %H:%M:%S')"
  git push "$REPO_URL" gh-pages
fi

echo "3/3 部署完成！永久访问地址：https://gds2312.github.io/xiangqi-studio/"
