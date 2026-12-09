# 项目报告 · 在线考试平台项目组

**项目**　在线考试平台（Online-Exam-Platform）<br>
**成员与分工**　chai2333（Git 署名 chai quangeng）负责后端基础、年级初始化、代理限流与大分值计分修复。[加固提交](https://github.com/zoominguniverse/Online-Exam-Platform/commit/e2d0c5ef7a5d1e04be726dddc781f3442c268cc4)<br>
zhengyi 负责开始答卷、草稿保存，以及学生作答页和接口用例。[作答与草稿提交](https://github.com/zoominguniverse/Online-Exam-Platform/commit/c63f6e9de010493f8c4856189087a4fbf52ef4a6)<br>
zoominguniverse 负责双端 Web 交付、一键部署、持续集成、演示数据和验收归档。[部署工作流](.github/workflows/delivery.yml) · [验收记录](reports/day3/handoff-checks.md)<br>
**仓库地址**　[GitHub 项目仓库](https://github.com/zoominguniverse/Online-Exam-Platform) · [Day 3 报告分支](https://github.com/zoominguniverse/Online-Exam-Platform/tree/codex/day3-acceptance)<br>
**演示视频下载地址**　[北大网盘 · 在线考试平台演示录屏](https://disk.pku.edu.cn/link/AR0F06B2EC76624A5AB2E12FD215E93AC6)<br>
**使用的 Harness**　Codex（GPT-6）　　**支撑记录目录**　[reports/](reports/)　　**报告提交日期**　2026 年 12 月 9 日<br>
**验收版本**　被测代码 [07926ae](https://github.com/zoominguniverse/Online-Exam-Platform/tree/07926ae10a4be2775ec4c3ef7dc91c1c39ffbaa1)，回退版本 [e2d0c5e](deploy/previous-release.txt)。

## 1 一句话介绍

在线考试平台面向按年级组织考试的教师和学生，让教师用同一套题库组卷、下发任务，让学生在浏览器里续答、交卷和回看成绩，解决教师分头发卷、收卷和核对成绩的问题。[业务场景](docs/changes/build-online-exam-platform/scenarios.md)

## 2 AI 写了什么

团队使用 Codex 编写代码、规约和文档，并把验收判据写成可复跑的用例。

- **规则与用例。** 七类核查清单规定检查手段。接口用例验证输入和授权，浏览器用例覆盖断网、刷新和跨窗口编辑。[核查清单](docs/security-review-checklist.md) · [接口用例](backend/src/test/java/com/onlineexam/platform/IdentityIntegrationTest.java) · [浏览器用例](web/e2e/attempt-saving.spec.ts)
- **审核与三查。** 审核记录保留修复前后的结果，高风险三查逐项给出操作、断言与复跑命令，见第 3、4 节。[支撑记录](reports/)
- **交付与演示。** 压测脚本模拟学生负载，门禁校验证据版本，部署脚本完成构建与启动，种子脚本生成演示账号和试卷。[压测](scripts/capacity.mjs) · [平台门禁](scripts/gate.mjs) · [部署](scripts/deploy.mjs) · [启动说明](README.md) · [演示数据](scripts/seed-high-school.mjs)

| 类别 | 核查问题 | 检查手段 |
| --- | --- | --- |
| 接口入口 | 多余字段会被接收吗？ | 发送含额外字段的请求，断言接口拒绝。 |
| 业务逻辑 | 重复交卷会再次计分吗？ | 再次提交同一答卷，比对两次响应及结果行数。 |
| 数据库 | 一批写入中途失败会留下什么？ | 中断写入，检查版本、答卷和结果表。 |
| 公共函数 | 单题合法时，总分还能精确表示吗？ | 用满分大卷核对总分及接口返回的小数位数。 |
| 错误处理 | 断库后服务怎样告知调用者？ | 断库、复连，各查一次存活与就绪端点。 |
| 安全 | 资源访问是否越权？交付物安全吗？ | 跨账号读取资源，检查依赖与密钥扫描的退出码。 |
| 性能 | 全年级同时交卷会超时吗？ | 固定会话数及时长，按操作比较 P95 与阈值。 |

## 3 审核记录

| 手段 | 检查对象 | 判据 | 结果 |
| --- | --- | --- | --- |
| AI 对照部署配置，脚本启动空库并实际注册 | 正式环境首次启用年级、重复初始化 | 首次注册能选年级，重启保留已有学生与年级的关联，错误配置整批拒绝 | 基线年级列表为空。改为整体校验后在事务内初始化，首次注册成功，原关联保留，七组非法配置均被拒绝。[审核 01](reports/review-01.md) |
| AI 核对代理信任设置，两个独立客户端经 Nginx 登录 | 同一代理背后的账号和来源限流 | 一个客户端触发限流后，另一个客户端用自己的正确账号仍应得到 200 | 基线中第二人也收到 429。修复后第二人登录成功，第一人仍受限，同一受限账号更换来源仍收到 429。[审核 02](reports/review-02.md) |
| AI 比对字段范围，脚本经真实接口交卷并读回 | 逐题计分、整卷累计和数据库迁移 | 每题 999999.99 分，200 题的累计值须准确 | 基线仅 22 道满分题就发生整数溢出。扩大累计字段后，200 道题实得 199999998.00 分，学生端与管理端一致。升级保留 13 条旧迁移的校验和。[审核 03](reports/review-03.md) |
| 人工确认升级路线，脚本复核 | 公开版 Spring 修复渠道及 MyBatis 兼容性 | 团队可取得修复，且迁移后原有数据访问和接口回归通过 | 团队确认没有商业支持，选用公开补丁。升级后部署、安全两项 CI 检查通过。[依赖清单](backend/pom.xml) · [候选 CI](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47912482729) |

## 4 高风险三查

**并发。** 学生在两个窗口同时开始同一张卷，两次请求应指向同一答卷。随后两边修改同一版本的草稿，预期只有一方写入，另一方收到 409 并保留本地输入，两项均通过。手动交卷与截止处理同时发生时，数据库最终也只有一份结果。服务端与浏览器分别用 `node scripts/test.mjs` 和 `node scripts/test-browser.mjs` 复跑。[并发记录](reports/risk-concurrency.md) · [草稿冲突截图](reports/day3/version-conflict.png)

**事务。** 在交卷写结果表时让数据库主动报错，随后同时检查学生可见的答卷和数据库里的提交记录。接口返回 503，原草稿及其版本仍在，失败请求没有占用幂等键，同键重试只冻结一次。另两处测试分别中断试卷发布和主观题自评，失败后原有发布状态未变，成绩与错题记录也一起回滚。[事务记录](reports/risk-transaction.md)

**权限。** 分别以管理员、答卷所有者和另一名学生登录。学生调用管理接口返回预期的 403，访问别人的答卷、私有题图或其他年级的试卷返回预期的 404。即使是答卷所有者，在交卷冻结前也看不到解析。改密后原会话失效，日常业务用的数据库账号可以提交答卷，但没有建表权限。[权限记录](reports/risk-authz.md)

## 5 门禁与演示

**部署与验证。** 准备 Node 22.22.2、Git、tar 和 Docker Compose v2，在干净检出中执行 `git switch --detach 07926ae`，然后运行 `node scripts/deploy.mjs`。脚本生成本机配置、构建镜像、迁移数据库并初始化管理员和年级，最后检查两个 Web 入口、版本与数据库就绪状态。首次演练曾因 Windows 换行导致 Nginx 启动失败。修正导出方式后，空数据卷部署成功，同一实例再次部署也通过。[部署失败](reports/day2/deployment-red.json) · [空卷通过](reports/day2/deployment-green.json) · [候选部署](reports/day3/deployment.json)

核心回归通过 7 项 Node 和 28 项 Java 测试。真实 Chromium 通过 10 项测试，覆盖管理端和学生端共 45 条入口，并按三种窗口宽度检查。按复跑清单生成运维及变异记录后，`node scripts/gate.mjs --scope platform` 和 `node scripts/check-security.mjs` 均以 0 退出。门禁按候选和回退提交匹配证据。故意填错预期版本时，对照测试实际以 1 退出。合入主分支要求部署和安全两项检查通过，并取得至少一位审核人批准。[复跑命令与结果](reports/day3/handoff-checks.md) · [失败对照](reports/day3/negative-control.json) · [合并规则记录](reports/day2/main-rules.json)

**性能与恢复。** `node scripts/test-operations.mjs` 在本机用 100 个学生会话连续作答 600 秒，每人每 5 秒保存一次。试卷列表 6000 次、保存 12000 次、交卷 100 次，成功率均为 100%。三类操作的 P95 分别为 5.266、11.192、292.250 毫秒，阈值依次为 500、1000、1000 毫秒。另测 100 份到期答卷，全部完成后台处理。恢复演练在独立库重建数据和附件，重新登录后核对历史成绩与私有图片，旧会话被拒绝。备份到发起恢复间隔为 13.374 秒，恢复服务耗时 13.463 秒，均在 24 小时、2 小时的各自目标内。[参数、阈值与原始结果](reports/bench.md)

**演示。** 三分钟演示先介绍用户，展示部署和验证的终端结果，再从教师端切到学生端。演示库有三个年级、300 名学生、27 个任务和 81 套卷。用教师账号 `hs-math-lead` 查看已发布的数学任务，再用高一学生 `hs1-001` 选卷、保存、刷新续答、交卷并回看成绩。刷新前后应显示同一份草稿，交卷后可查看成绩。[演示步骤](reports/demo.md) · [分角色登录记录](reports/day3/demo-smoke.json)

## 6 复盘

返工范围最大的是 Spring 升级。旧版已能部署并通过业务回归，安全检查却在 Maven 运行依赖中命中 3 条公告，其中 2 条按项目策略判为严重。由于团队使用公开补丁，这次需要跨主版本迁移，同时调整 Web、安全配置和 JSON 解析，并复验 MyBatis 的数据访问。[升级前失败运行](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47908208973) · [升级改动](https://github.com/zoominguniverse/Online-Exam-Platform/commit/fd0c044d190bcd8406303a2ba207ed7373f838c6)

最终采用 Spring Boot 4.0.10、Spring Framework 7.0.11 和 MyBatis Spring Boot Starter 4.0.1，保留了原接口对 JSON 字段的校验行为。复验扫描了 89 个 Maven 运行时依赖，公告命中从 3 条降为 0 条。切回上一版后，浏览器也能打开历史答卷并显示学生原答案。下次选框架版本时，先核实补丁渠道，再拿一张旧卷验证登录、读卷和查分，尽早发现升级对已有数据的影响。[安全扫描](reports/day3/security.json) · [候选 CI](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47912482729) · [回退后答卷](reports/day3/rollback-historical-answer.png)
