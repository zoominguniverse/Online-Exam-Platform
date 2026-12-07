# 第二天交接

日期为 2026 年 12 月 8 日（香港时间）。交付分支为 `codex/day2-delivery`。仓库的默认分支 `main` 已启用部署检查、安全检查和人工审核要求。Spring 框架升级另行评审，安全检查继续阻止合并。

## 版本与验收

| 用途 | 完整提交 |
| --- | --- |
| 第一天交接、第二天演练的回退版本 | `e2d0c5ef7a5d1e04be726dddc781f3442c268cc4` |
| 第二天的起点，包含已有的高中演示数据 | `1c9b6ba11baaea1c2902bc775169b5cb2ac83c0b` |
| 第二天被测代码 | `b6ebf7e8439f57b5543d98b80ace45a9eee3ba30` |

回退版本记录在 [previous-release.txt](../../deploy/previous-release.txt)。部署脚本和运维演练从对应的 Git 提交分别构建 API、Web 和 Nginx 配置。报告记录候选与上一版的 SHA 及镜像标识。验收门禁按这两个 SHA 选择运维、容量和变异报告，过时的通过结果无法满足判据。交接提交只增加 `reports/day2/` 的材料。下表对应被测代码的完整 SHA，复跑时从该提交启动。

| 证据 | 判据与结果 |
| --- | --- |
| [第一天复跑](day1-rerun.json) | Java 28 项、Node 6 项、两个 Web 构建、严格 OpenSpec 校验和密钥反例通过。原始完整安全检查退出 1，复现 Maven 公告，同时发现 Windows 上 npm 审计启动失败。 |
| [年级、计分、迁移](day1-specialized.json)、[代理限流](day1-proxy.json) | 第一天镜像的四组专项通过。旧迁移校验和及旧分数保留，生产必须有启用年级，独立客户端限流结果符合预期，大额累计成绩通过。 |
| [空卷部署](deployment-green.json)、[同一实例重跑](deployment-repeat.json) | 默认命令从零容器、零数据卷完成迁移，初始化一个启用的管理员和一个启用年级，确认双端入口、版本、就绪及运行镜像。切到旧 API 后重跑同一命令，恢复到候选 API 并复用配置和数据卷。 |
| [回退与恢复](rollback-restore.json) | 两个提交分别构建 API 和 Web。回退后显示原答卷，恢复后保留成绩、私有图片和 `3000000000` 分值，撤销旧会话并重放删除清单。完整服务恢复用时 16.132 秒，备份到恢复发起的间隔为 15.089 秒。本轮使用 `--skip-capacity`。 |
| [候选安全复跑](candidate-verification.json) | Java 28 项、Node 7 项、npm 审计和密钥扫描通过，密钥反例连续三次通过。Maven 补丁按单独评审处理，完整安全检查退出 1。 |
| [main 规则实读](main-rules.json) | 需通过 GitHub Actions 的 `delivery-deploy`、`delivery-security`，分支需保持最新，需至少一位有权限的人批准，新提交会清除过期审核。 |

## 红绿证据

- Windows 首次部署在迁移完成后，Nginx 因 Git 导出 CRLF 导致入口脚本语法错误。失败现场与镜像见 [失败报告](deployment-red.json)。固定导出换行后得到 [空卷部署通过报告](deployment-green.json)。
- 首轮 GitHub 部署检查在回退后的浏览器断言失败。下一轮在第二个应用上下文的后台任务提前处理了测试答卷，导致告警断言偶发失败。随后关闭其他测试类的上下文，并在已经交卷的回看页断言历史答案，部署检查实测通过。[首轮失败](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47851780408) · [时序失败](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47852046845) · [修复后运行](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47853819675)
- 已有环境重跑曾把 OCI 镜像索引与容器实际运行的平台镜像直接比较。改为核对实际平台 manifest 后，进一步修正了从蓝色切回绿色时旧 HTTP 连接可能失效的问题。[镜像校验失败](deployment-repeat-red.json) · [切换探针失败](deployment-reload-red.json) · [重跑通过](deployment-repeat.json)

最终候选的首次 Actions 运行因 Maven Central 返回 HTTP 429 中断了部署检查，已对同一提交重跑。两次运行均可在 GitHub 打开，安全检查也保留自身结果。[最终候选 Actions](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47907229107)

## 部署与复跑

从有 Git 历史的干净检出执行以下命令。环境需要 Node 22.22.2、Git、tar 和 Docker Compose v2。首次构建需要访问基础镜像和项目锁定的依赖源。

```sh
git switch --detach b6ebf7e8439f57b5543d98b80ace45a9eee3ba30
node scripts/deploy.mjs
```

命令打印本机学生端地址，同端口的 `/admin/` 为管理端。默认项目为 `exam-delivery`，管理员账号为 `admin`。初始密码保存于本机 Git 忽略的 `deploy/.env.delivery-exam-delivery`。Docker 默认分配本机端口，可传 `--port 18080` 固定端口。使用独立项目时可传 `--project NAME`，如需并行运行，在项目配置里给 `EXAM_NETWORK_PREFIX` 设置不冲突的三个 IPv4 网段字段，使用现有生产手册中的可信代理规则。公开 HTTPS 发布应遵循 [运维手册](../../docs/changes/build-online-exam-platform/operations.md)。

验证入口如下。完整安全命令当前预期退出 1。部署报告生成在 `tmp/exam-delivery/deployment.json`，运维演练报告生成在 `tmp/exam-release-test-*/report.json`。

```sh
node scripts/test.mjs
node scripts/test-security-controls.mjs
node scripts/check-security.mjs
npm --prefix web ci
npx --prefix web playwright install chromium
node scripts/test-operations.mjs --skip-capacity
```

## 第三天接手

从同一候选版本开始复跑并发、事务、权限和功能验收，执行完整容量及恢复验证，整理根目录 `report.md`。运行完整容量测试时去掉运维命令的 `--skip-capacity`。若修改代码，重新生成与新候选 SHA 绑定的证据。Spring 安全门禁有两条来自 `spring-webmvc 6.2.19` 的 CRITICAL 命中，待独立升级评审解决后重新跑完整安全检查。合并还需真实人工批准。[GitHub 生效规则](https://github.com/zoominguniverse/Online-Exam-Platform/rules/28944498)
