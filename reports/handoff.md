# 第一天交接：安全加固与审核

更新时间：2026-12-05（北京时间）。负责人：第一天任务由当前操作者与 Codex 实施；真实成员姓名和人工评审人在交付报告中填写，尚无人工批准记录。

## 当前版本与结论

分支 `codex/harden-release-security`，HEAD 基线 `059923d4b6840b0ce91f5600ef6d96971994da29`。本 change 为未提交的工作区改动，尚未推送或合并；准确源码及配置摘要、工作区状态见 `reports/security/security.json`。交接给队友前须提交这批改动，队友从已审核提交继续，不能只拿本地镜像当代码版本。

本轮修复生产年级初始化、可信代理登录来源和累计分数溢出，新增 V14；原 V1–V13 逐字节保持。真实专项验证四组通过、Java 28 项和 Node 6 项通过、两个 Web 构建通过，证据见 `reports/security/hardening.json`、`reports/security/verification.json`。七类清单在 `docs/security-review-checklist.md`，三份独立审核在 `reports/review-01.md` 至 `reports/review-03.md`，三项均由本轮 AI 自审发现并运行复现。

**发布仍受依赖安全检查阻断。第一天任务完成不等于可以发布。** 当前保留 Spring Framework 6.2.19 的三个 OSV 公告命中，其中 OSV 将两项评为 CRITICAL；安全命令须非零退出，不能手动将结果改绿。

## 下一步首先处理的安全项

已完成兼容更新并回归：Tomcat 10.1.55 → 10.1.59，Jackson BOM 2.21.4 → 2.21.7，PostgreSQL JDBC 42.7.11 → 42.7.12，Log4j 2.24.3 → 2.25.5。最新运行依赖和原始适用范围见 `reports/security/maven-osv.json`，更新前扫描保留在 `reports/security/before-patches/`。

| 剩余公告 | OSV 判据 | 官方信息及处理 |
| --- | --- | --- |
| GHSA-pc63-qcmh-9cmg / CVE-2026-47884 | spring-webmvc 6.2.19，CRITICAL，命中版本范围 | [Spring 官方公告](https://spring.io/security/cve-2026-47884/)评为 MEDIUM；6.2.20 为商业支持补丁，公开修复为 7.0.9。当前不降低扫描评级 |
| GHSA-j9f9-w8pj-32f8 / CVE-2026-47890 | spring-webmvc 6.2.19，CRITICAL，命中版本范围 | [Spring 官方公告](https://spring.io/security/cve-2026-47890/)评为 LOW；6.2.20 为商业支持补丁，公开修复为 7.0.9。当前不降低扫描评级 |
| GHSA-549f-4rpc-3rw9 / CVE-2026-59281 | spring-web 6.2.19，MEDIUM | 保留公告并复核实际使用路径，不能因为前两项未解决而漏记 |

按本 change 设计，大版本升级另作决策：下一位负责人先提出并审核兼容方案（例如升级与 Spring 7 配套的 Boot/MyBatis 等，或提供合法可用的 6.2.20 支持渠道），再实施并重跑完整回归。仅凭 REST 接口没有使用相关视图的静态推断，不能消除本轮严格门禁的版本命中；若要采用可达性评估，必须先变更已批准规约、保留证据及真实业务确认。

前端 npm 留有 ECharts 5.6.0 的中危与 KaTeX 0.16.47 的低危公告，官方建议的修复为主版本变更；本轮记录风险，不强制自动升级。详见 `reports/security/npm-audit.json`。密钥扫描的历史示例占位符采用指定文件、规则和完整行的精确豁免；合成密钥反例仍失败，详见 `negative-controls.json`。

## 环境与复跑

Node **22.22.2**、Docker Compose v2；Java 21 及 PostgreSQL 17.11 由固定镜像提供。首次运行需要访问 Maven Central、npm、OSV 和 Gitleaks 官方镜像。扫描查询或工具失败会阻断，不能拿历史成功替代。

```sh
node scripts/test.mjs
npm --prefix web run build
node scripts/test-security-controls.mjs
node scripts/check-security.mjs
openspec validate harden-release-security --strict
git diff --check
```

前两项退出 0；负向控制本身退出 0，内部合成密钥扫描预期退出 1；完整安全命令目前因 Spring 公告退出 1。完整与目标扫描分别输出 `security.json` 和 `security-targeted.json`，只有 FULL 可作为完整结果。真实镜像专项验证及基线构建命令见 `reports/security/README.md`。

生产配置新增 `EXAM_INITIAL_GRADES_JSON`，使用稳定 UUID 和实际年级名称；`EXAM_REQUIRE_GRADES=true` 已在生产迁移中启用。代理固定网段、外层 HTTPS 信任规则及 V14 的回退限制见 `deploy/README.md`。本轮只操作随机命名的隔离测试资源，现有本地部署未升级到此工作区版本。

## 按顺序交给队友

1. **第二天负责人**：先解决上述 Spring 安全阻断的方案和实现，再接一键部署、实际 GitHub Actions 与 main 分支保护。将 `node scripts/check-security.mjs` 接入 CI，保留真实红→绿和阻止合并的证据。绑定代码/镜像/报告版本，修正旧运维文档的 c63f6e9 版本描述；回退测试使用两个不同且兼容的真实版本，核对 bigint 数据及备份恢复。自动化部署录屏最终须展示一条命令完成。
2. **第三天负责人**：复跑完整功能、授权/事务/并发三查及性能，分别写 `reports/risk-*.md`；按教师模板写根目录 `report.md`，列实际路径和可执行命令。报告中的 Harness、至少三类非代码/规格产物、七类核查、三份审核及门禁记录都引用真实证据。
3. **第四天全组**：从最终受控提交跑报告命令，录制三分钟内视频，展示验证、单命令自动化部署与核心业务；上传网盘并把下载链接填入 report.md。准备五分钟汇报，按报告顺序解释安全、功能、性能和复盘。成员姓名、最终视频链接及真实人工评审不能由 AI 编造。

本轮未完成的交付项：公网 HTTPS 发布、CI/main 保护、实际版本回退、最终三查及性能报告、根目录 report.md、录屏上传及答辩，按上述顺序接续。旧 change 的归档与主规格整理在最终交付时统一处理。
