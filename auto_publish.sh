#!/usr/bin/env bash
# auto_publish.sh — 每日管线自动发布（主站 Cloudflare Pages + 备站 GitHub Pages）
#
# 设计：
#   - 令牌从 myblog/.env 读取（CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID / GITHUB_PAT），
#     不把 PAT 拼进命令行、不写日志，避免泄露进命令历史。
#   - 「有新内容」判据：content/posts/ 存在未提交 git 变更，或本地有未推送 commit。
#     无新内容则跳过发布（用户决策：无新案件跳过发布）。
#   - 有新内容：hugo 构建 → 发主站 → commit + push 走镜像触发备站 → 线上自检。
#   - 敏感变动也自动发布（用户决策：不卡人工确认），因此本脚本不含人工门禁。
#   - GITHUB_PAT 可选：缺失时主站照常发布，仅备站跳过并标注「未同步」（用户 2026-11-24 裁定）。
#
# 用法：
#   ./auto_publish.sh              # 正式发布
#   ./auto_publish.sh --dry-run    # 只检测+构建，不部署、不推送（PAT 未到位时验证逻辑用）
set -euo pipefail
cd "$(dirname "$0")"

DRY_RUN=0
for a in "$@"; do [ "$a" = "--dry-run" ] && DRY_RUN=1; done
log() { echo "[auto-publish/$1] $2"; }

# ---------- 1. 加载令牌 ----------
[ -f .env ] || { log ERROR "缺少 .env，无法发布"; exit 1; }
set -a; . ./.env; set +a
: "${CLOUDFLARE_API_TOKEN:?缺少 CLOUDFLARE_API_TOKEN，请在 .env 配置}"
: "${CLOUDFLARE_ACCOUNT_ID:?缺少 CLOUDFLARE_ACCOUNT_ID，请在 .env 配置}"
# GITHUB_PAT 可选：缺失时主站照常发布，仅备站跳过（用户 2026-11-24 裁定）
HAS_PAT=0
if [ -n "${GITHUB_PAT:-}" ]; then
  HAS_PAT=1
else
  log WARN "缺少 GITHUB_PAT → 备站将跳过、主站照常发布（补齐 PAT 后重跑即可同步备站）"
fi

# ---------- 2. 检测是否有新内容 / 未推送提交 ----------
# 判据（不依赖 origin/main 引用，因为 push 走镜像 URL 不会更新它）：
#   a) content/posts/ 有未提交变更；
#   b) 或 HEAD 与 .last_pushed 记录的上次成功推送 commit 不同（覆盖主题等所有已提交改动）。
CHANGES=$(git status --porcelain -- content/posts/ | wc -l | tr -d ' ')
LAST=""
[ -f .last_pushed ] && LAST=$(cat .last_pushed 2>/dev/null | tr -d ' ')
HEAD_SHA=$(git rev-parse HEAD 2>/dev/null || echo "")
UNPUSHED=0
if [ -n "$HEAD_SHA" ] && [ "$LAST" != "$HEAD_SHA" ]; then
  UNPUSHED=1
fi

if [ "$CHANGES" -eq 0 ] && [ "$UNPUSHED" -eq 0 ]; then
  log INFO "posts 无变更、无待推送提交（HEAD 与上次推送一致）→ 无新内容，跳过发布"
  exit 0
fi
log INFO "posts 变更=$CHANGES，待推送=$UNPUSHED → $([ "$DRY_RUN" -eq 1 ] && echo '[dry-run] 预演' || echo '开始发布')"

# ---------- 3. 构建 ----------
if command -v hugo >/dev/null 2>&1; then HUGO=hugo; elif [ -x ./node_modules/.bin/hugo ]; then HUGO=./node_modules/.bin/hugo; else log ERROR "未找到 hugo"; exit 1; fi
$HUGO --gc --minify
log INFO "hugo 构建完成 → public/"

if [ "$DRY_RUN" -eq 1 ]; then
  log INFO "[dry-run] 跳过部署与推送，逻辑预演结束"
  exit 0
fi

# ---------- 4. 发主站 Cloudflare Pages ----------
if [ -x ./node_modules/.bin/wrangler ]; then WRANGLER=./node_modules/.bin/wrangler; elif command -v wrangler >/dev/null 2>&1; then WRANGLER=wrangler; else log ERROR "未找到 wrangler"; exit 1; fi
$WRANGLER pages deploy public --project-name=buginst --branch=main
log INFO "主站已部署 → https://buginst.pages.dev"

# ---------- 5. 发备站 GitHub Pages（走镜像，PAT 从 .env 读） ----------
if [ "$HAS_PAT" -eq 1 ]; then
  if [ "$CHANGES" -gt 0 ]; then
    git add -- content/posts/
    git commit -m "auto: 每日管线自动发布 $(date +%F)"
  fi
  git push "https://szlintel:${GITHUB_PAT}@gh.524444.cn/szlintel/Buginst.git" main
  git rev-parse HEAD > .last_pushed   # 记录本次成功推送的 commit，供下次判重
  log INFO "备站已推送 → 触发 GitHub Pages 构建 https://szlintel.github.io/Buginst/"
else
  log WARN "备站未同步：.env 缺少 GITHUB_PAT（主站已发布）。补齐 PAT 后重跑即可。"
fi

# ---------- 6. 线上自检 ----------
SITE=https://buginst.pages.dev
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$SITE/" || echo "000")
log INFO "主站首页 HTTP $code"
if curl -s --max-time 20 "$SITE/sitemap.xml" | grep -q "buginst.com"; then
  log WARN "sitemap 仍指向旧域名 buginst.com，请检查 baseURL"
else
  log INFO "sitemap 域名正常（pages.dev）"
fi
log INFO "发布流程结束"
