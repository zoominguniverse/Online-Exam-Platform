# 项目报告 · 在线考试平台

- **成员与分工**　chai2333（Git 作者 chai quangeng）负责后端基础与安全加固，见 `9b2d5ab`、`e2d0c5e` 和 `reports/review-0*.md`。zhengyi 实现答卷开始和草稿保存，见 `c63f6e9`。zoominguniverse 负责 Web 交付、一键部署、CI 和演示数据，见 `059923d`、`8f08a2c`、`1c9b6ba`。第三天验收与复跑证据见 `reports/day3/`。
- **仓库与候选**　验收分支 `codex/day3-acceptance`，本地候选标签 `day3-candidate-07926ae` 指向 `07926ae10a4be2775ec4c3ef7dc91c1c39ffbaa1`，回退基线为 `e2d0c5ef7a5d1e04be726dddc781f3442c268cc4`。[项目仓库](https://github.com/zoominguniverse/Online-Exam-Platform) · [被测代码](https://github.com/zoominguniverse/Online-Exam-Platform/tree/07926ae10a4be2775ec4c3ef7dc91c1c39ffbaa1)
- **演示视频下载地址**　(https://disk.pku.edu.cn/link/AR0F06B2EC76624A5AB2E12FD215E93AC6)
- **Harness 与归档**　Codex（GPT-6），证据在 `reports/`。报告日期为 2026 年 12 月 8 日。[第 11 课要求](https://devops.hello1023.com/%E8%AF%BE%E4%BB%B6/%E7%AC%AC11%E8%AF%BE-%E8%AF%BE%E4%BB%B6-%E5%B1%95%E7%A4%BA%E4%B8%8E%E5%A4%8D%E7%9B%98/index.html) · [报告示例](https://devops.hello1023.com/%E8%AF%BE%E4%BB%B6/%E7%AC%AC11%E8%AF%BE-%E8%AF%BE%E4%BB%B6-%E5%B1%95%E7%A4%BA%E4%B8%8E%E5%A4%8D%E7%9B%98/report-template.html)

## 1 一句话介绍

在线考试平台让教师集中管理题库、试卷和年级任务，让学生在浏览器完成答题、保存草稿、交卷和回看成绩。

## 2 AI 写了什么

AI 参与生成代码、规约和文档。其他产物包括参数、授权、故障与多会话的自动化用例，记录发现和判据的三份审核，包含阈值的容量脚本和结果，编排验证、构建和部署的 GitHub Actions，以及生成三年级演示题库与任务的种子脚本。核查清单逐项列出了接口入口、业务逻辑、数据库、公共函数、错误处理、安全和性能的检查手段。[接口用例](backend/src/test/java/com/onlineexam/platform/IdentityIntegrationTest.java) · [浏览器用例](web/e2e/) · [七类清单](docs/security-review-checklist.md) · [压测脚本](scripts/capacity.mjs) · [CI 工作流](.github/workflows/delivery.yml) · [演示种子](scripts/seed-high-school.mjs) · [启动说明](README.md)

## 3 审核记录

| 手段 | 检查对象 | 判据与结果 |
| --- | --- | --- |
| AI 自审＋容器验证 | 正式部署的年级初始化 | 空库需生成可注册年级，非法配置整次拒绝。基线缺少年级，修复后通过。见 [审核 01](reports/review-01.md) |
| AI 自审＋独立客户端验证 | 代理后的登录限流 | 触发上限后拒绝该客户端，独立客户端仍可登录。基线把来源合并，修复后通过。见 [审核 02](reports/review-02.md) |
| AI 自审＋真实数据库测试 | 高分答卷累计、提交和读取 | 200 道满分题的总分须精确且保留两位小数。基线溢出，修复后通过。见 [审核 03](reports/review-03.md) |

## 4 高风险三查

`node scripts/test.mjs` 在真实 PostgreSQL 上通过。并发查同键开始、草稿竞争和并发交卷，确认每个答卷只有一份结果。事务查发布、交卷和自评中途失败，确认无部分写入。权限查学生访问管理功能和他人资源，确认分别返回 403 和 404。三份记录提供定向复跑命令。[并发](reports/risk-concurrency.md) · [事务](reports/risk-transaction.md) · [权限](reports/risk-authz.md)

## 5 门禁与演示

`node scripts/deploy.mjs` 启动并检查双端就绪。用 `node scripts/test.mjs`、`node scripts/check-security.mjs` 核对接口与安全结果，综合门禁 `node scripts/gate.mjs --scope platform` 与安全门禁均退出 0。`node scripts/test-operations.mjs` 完成 100 会话、600 秒负载，成功率 100%，完整恢复 13.46 秒。Spring 旧版第一次安全检查阻断合并，升级后同一门禁通过。演示按“一键部署 → 展示验证 → 管理员查看已发布任务 → 学生保存草稿、交卷、回看”录制。[红绿记录](reports/day3/handoff-checks.md) · [容量与恢复](reports/bench.md) · [演示数据与步骤](reports/demo.md)

## 6 复盘

返工集中在 Spring 依赖升级，涉及 Web、安全配置和测试依赖。旧版本 Maven 公告命中 **3 条**，其中 **2 条**在项目扫描策略中为 CRITICAL。升级并保留原有 JSON 接口行为后，扫描 **89 个** Maven 运行依赖，命中降为 **0 条**，旧库升级、旧答卷回看及回退通过。[失败运行](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47908208973) · [升级后运行](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47912482729)
