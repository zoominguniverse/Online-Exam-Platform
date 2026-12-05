# 安全与修复证据

本目录为第一天支撑记录。JSON 使用 UTC，报告日期为北京时间 2026-12-05。代码基线 `059923d`；改动尚在 `codex/harden-release-security` 工作区。`security.json` 记录提交、工作区、源码与配置摘要；修改源码后须重新执行，旧结果不自动覆盖新代码。

命令（仓库根目录，Node 22.22.2、Docker Compose v2，允许访问官方依赖与公告服务）：

```sh
node scripts/check-security.mjs
node scripts/test-security-controls.mjs
node scripts/test.mjs
npm --prefix web run build
```

第一条默认执行完整安全验证，风险或缺失检查都非零退出；当前 Spring 公告阻断原因见 `../handoff.md`。`--steps=npm,maven,secrets` 等目标运行标记为 TARGETED，不能代替完整结论。安全回归指定真实 JUnit 方法并验证执行计数，依赖每次重新解析、查询；密钥扫描检查 Git 历史和拟交付文件，所有输出脱敏。

专项与升级复跑：先保留真实 V13 镜像，再构建新镜像：

```sh
mkdir -p tmp/v13-backend
git archive 059923d backend | tar -x -C tmp/v13-backend
docker build -t exam-v13:verification tmp/v13-backend/backend
docker build -t exam-hardening:local backend
node scripts/test-hardening.mjs --previous-image=exam-v13:verification
```

红色复现将 `--image=exam-v13:verification --baseline --case=grades,proxy,scores --output=reports/security/reproduced-baseline.json` 传给同一专项脚本，预期退出 1。本次原始基线镜像名为 `online-exam-java:dev`，不要求其他机器已有这个本地标签。专项脚本只操作随机命名的测试资源，完成后清理。

证据索引：

| 文件 | 含义 |
| --- | --- |
| `baseline.json`、`baseline-scores.json` | 原始失败；早期 `commit` 字段表示 Docker 镜像标识；`sourceSha256` 是当时工作区/测试工具摘要，不代表旧镜像的源码散列。旧镜像源码基线以 059923d 及镜像标识核对 |
| `hardening.json` | 补丁后的四组真实容器验证、镜像 ID、Java/PostgreSQL 版本、旧迁移记录与观察值 |
| `verification.json` | 28 项 Java、6 项 Node、两个 Web 构建、13 个旧迁移逐字节未变 |
| `negative-controls.json` | 断言/扫描器/公告判据反例和真实 Gitleaks 合成密钥命中，退出 1 为预期 |
| `security.json`、`regression.json` | 完整安全入口及其实际目标回归 |
| `maven-osv.json`、`npm-audit.json` | 当前扫描的公告与版本、适用范围、严重度和处理依据 |
| `secrets-worktree.json`、`secrets-history.json` | 脱敏密钥结果 |
| `before-patches/` | 更新依赖前扫描，包含 23 个 Maven 公告命中和文档占位符误报；属于历史失败，不代替当前结果 |

Gitleaks v8.30.1 的官方镜像摘要固定在脚本中，已实际拉取并核对版本。`.gitleaks.toml` 只豁免指定文件、指定规则的完整示例占位符行；负向控制在同一文件生成合成密钥确认仍失败。未扫描被 Git 忽略的本地 `.env`、缓存和临时目录，不把本地机密写入证据。

依赖判据保留 OSV 的严重度，核对公告详情中的 Maven 包及版本区间；未知严重度和无法判断的区间阻断。Spring 官方与 OSV 评级存在差异时在交接中并列记录，不自行降低评级换取绿色结果。
