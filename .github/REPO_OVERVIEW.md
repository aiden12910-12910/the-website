# 仓库功能概览

## 项目简介
- `the-website`（页面内称 Uran1um）是一个伪装成计算器的小游戏聚合站：首页展示计算器，输入密码 `123456` 后解锁隐藏的游戏/链接区域。
- 站点提供“页面内打开”游戏（iframe）、手动邮箱登录、访问日志上报到 GitHub Issues、开发者模式面板等功能。
- 当前主站部署在 Cloudflare Workers：`https://the-website.plat1num.dpdns.org/`。

## 技术栈
- 前端：静态 HTML/CSS/原生 JavaScript（`public/index.html`、`public/css/style.css`、`public/js/app.js`），无前端构建工具。
- 后端/脚本：Cloudflare Worker（`src/index.js`，ES Module）处理 API 请求并通过 `ASSETS` 绑定提供静态资源；仓库内无 Python/Node 业务脚本。
- 部署/托管：Cloudflare Workers + Static Assets（`wrangler.jsonc`），自定义域名 `the-website.plat1num.dpdns.org`。

## 目录结构
- `public/`：前端静态资源（`index.html` 主页面、`404.html`、`css/style.css`、`js/app.js`、`js/allowed-emails.json`、图标等）。
- `src/`：Cloudflare Worker 入口 `index.js`（API 路由与静态资源转发/404 处理）。
- `.github/workflows/`：GitHub Actions（Pullfrog 代理、清理 `User-Log` Issues、Issue 上报开关、自动触发更新本概览）。
- `wrangler.jsonc`：Worker 配置（入口、静态资源目录绑定）。
- `issue-reports.json`：Issue 上报总开关（`enabled`）。
- `README.md`：使用说明、部署步骤与项目说明。
- `License/`：许可证文件。

## 核心逻辑
- `public/js/app.js`：主题切换、临时/手动登录会话（localStorage）、设备指纹与操作日志采集、每 120 秒打包发送日志、开发者模式面板与页面交互逻辑。
- `src/index.js`：提供 API
  - `POST /api/check-email`：校验邮箱格式与身份（developer/user），未知邮箱会自动写入 `public/js/allowed-emails.json` 的 `users`。
  - `POST /api/log-issue`：在 `issue-reports.json` 开启时创建 GitHub Issue（日志/留言/错误等），并按类型打标签。
  - `POST /api/trigger-clear-issues`：仅开发者邮箱可触发 `clear-issues` workflow 的 `repository_dispatch`。
  同时负责静态资源响应与 404 回退到 `public/404.html`。

## 部署方式
- 本地/手动部署：安装 Wrangler 后执行 `npx wrangler deploy`。
- Worker 需配置密钥 `MY_GITHUB_TOKEN`（用于读取仓库配置文件、创建 Issue、触发 workflow）。
- 静态资源由 `wrangler.jsonc` 的 `assets.directory = ./public` 提供，Worker 入口为 `src/index.js`。

## 自动化工作流
- `.github/workflows/pullfrog.yml`：手动触发运行 Pullfrog agent（`workflow_dispatch`）；带防御性条件，若在 Issue/评论等事件上下文中运行且内容不包含 `@pullfrog` 则不执行。
- `.github/workflows/clear-issues.yml`：在 Issue 事件、定时任务、手动触发或 `repository_dispatch`（`clear-issues`）时，关闭带 `User-Log` 标签的开放 Issue（跳过 PR）。
- `.github/workflows/toggle-issue-reports.yml`：手动切换 `issue-reports.json` 的 `enabled` 状态并提交到当前分支。
- `.github/workflows/update-repo-overview.yml`：按周定时或手动触发；用 `PAT_TOKEN` 在带 `repo-overview` 标签的追踪 Issue 下追加/创建指令，让 Pullfrog 更新本概览。带防御性条件，若在 Issue/评论等事件上下文中运行且内容不包含 `@pullfrog` 则不执行。

## 当前状态（基于最新代码）
- 仓库采用 Cloudflare Workers 架构（`src/index.js` + `public/` 静态资源），不再使用旧版根目录 `index.html` / `convert.py` / `upload.py` 结构。
- 前端支持手动邮箱登录（无密码、会话级）、120 秒日志打包上报（超 60000 字符会截断并追加 `[TRUNCATED]`）、开发者模式与留言/错误上报。
- Issue 上报受 `issue-reports.json` 的 `enabled` 开关控制；当前仓库配置为 `enabled: false`（可通过 `Toggle Issue Reports` workflow 切换）。
