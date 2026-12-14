# Recall 发布手册

线上固定为 https://feibeing0213.github.io/recall/ 。保持 HTTPS、主机名及目录不变。数据库 recall:/recall/，版本 1，data 存储中的 state、rev 不变。后续结构调整必须先测试向后兼容迁移。不要清除网站数据、重装 PWA 或推送私人备份。

**1.3 升级注意**　保留新版本备份和升级前备份。旧版不能读取新版完整备份或正确更新三天调度。升级后优先向前修复，不直接切回旧调度继续学习。

## 首次切换

1. 在已安装的 iPhone App 设置导出完整备份，保存在站点以外。记录卡片数及设置。无需交给开发者。
2. 先完成本地测试及提交。经所有者明确确认后，在仓库 Settings → Pages → Build and deployment → Source 选择 GitHub Actions。不要选择模板生成第二个工作流。若有环境分支限制，允许 github-pages 环境从 main 部署。切换后立即推送已确认提交，检查原网址。
3. Windows PowerShell 7 在项目根运行下列命令。最后一步把占位符换成明确批准的 40 位提交号。脚本只接受干净的 main，核对 Pages 来源与远端祖先后原子推送 main 和 v1.0.0。只读检查不需要发布授权。

```powershell
./scripts/github.ps1 check
./scripts/github.ps1 pages
git rev-parse HEAD
./scripts/github.ps1 push -ApprovedCommit <已确认的完整提交号>
./scripts/github.ps1 runs
```

Git Credential Manager 用于 Git HTTPS，GitHub CLI 用于查询 Pages 与 Actions。脚本按目标读取 Windows 系统代理，未设置时沿用进程环境，结束时恢复。不要把代理、令牌、.npmrc 或密码写进仓库。若 CLI 未登录，请在本机使用 gh auth login --web 并授权仓库与工作流访问。需要 Pages 管理权限才能修改发布来源。

## 每次开发

分析需求 → 修改源码、版本号和 CHANGELOG → npm ci → npm run check → npm test → npm run build → node compat.mjs → 设置 TEST_V1=1 后 npm run browser → 检查 git diff --cached 及敏感信息 → git commit → 展示提交并等待用户明确确认 → 用上述脚本推送 → 等待 Actions → 核实网站和 iPhone。使用完整 Git 历史运行 compat.mjs 和旧版测试。只用源码 ZIP 时跳过 compat 和 TEST_V1，运行常规浏览器测试。

工作流在 Ubuntu / Node 24 上通过 npm ci 安装锁定依赖，类型、单测、生产构建和 Chromium 升级测试全部成功后才上传 dist。部署使用 github-pages 环境，重新核对 main。并发发布串行，保留执行中的发布。手动重跑在 Actions → Recall Pages → Run workflow 选择 main。

核实 build、deploy 均为绿色，发布 SHA 等于 main。打开原网址检查入口、脚本、manifest、图标、sw.js 返回预期文件及设置中的版本号。旧 1.0 无提示，先联网打开一段时间，完全关闭同站点窗口再启动，必要时再刷新一次。后续版本可在首页或设置点击更新并重载。检查收藏、记录、设置、复习计划及飞行模式。通过后再为新稳定版创建带注释的标签，远程标签也要确认后推送。

## 故障与回滚

- NETWORK 暂时连接错误最多三次，间隔 2、4 秒。RATE_LIMIT 等限流解除。AUTH 或 PROXY_AUTH 检查对应登录与权限。TLS 检查证书，禁止关闭验证。CONFIG_OR_ACCESS 检查 CLI、仓库和访问权限。
- GIT_REJECTED 时先 fetch 和对比历史，禁止强推。若推送中途断网，重新 check、核对远端提交及 Actions，避免重复发布。所有失败均保留本地提交。
- build 失败时看对应检查、依赖、测试或构建步骤，deploy 不运行。deploy 失败时检查 Pages 来源、权限、环境审批和发布 SHA。网络异常时核对线上版本，不能仅看客户端报错。
- 常规回滚使用 git revert 对有问题的源码提交创建反向提交，更新版本和日志，重新测试，确认后推送。不要直接 revert 首次源码迁移，否则会移除工作流。
- 首次切换应急回退可从 v1.0.0 创建单独分支，例如 git branch pages-v1 v1.0.0。核对目标提交、暂停后续发布并经授权后推送该分支，在 Pages 切回 Deploy from a branch，选择 pages-v1 和 /(root)。保持原域名和路径。联网关闭再打开并核实旧版。恢复自动化时重新选择 GitHub Actions 并手动部署修正后的 main。此应急方式只适用于数据库仍兼容 v1 的情况。
