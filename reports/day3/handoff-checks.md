# 第三天复跑与门禁证据

验收代码 `07926ae10a4be2775ec4c3ef7dc91c1c39ffbaa1`，镜像回退基线 `e2d0c5ef7a5d1e04be726dddc781f3442c268cc4`。第三天文档提交为同一代码上的证据归档。命令从被测提交的干净完整检出执行；Java 21 和 PostgreSQL 17.11 由固定镜像提供，前端使用 Node 22.22.2。

## 复跑顺序

需要 Git、tar、Docker Compose v2、Node 22.22.2 和 OpenSpec CLI。浏览器用例有真实后台切换场景，需桌面环境，Linux 可在 Xvfb 下执行。完整门禁会读取本次运维与变异报告，先运行下列准备和证据命令，再运行平台门禁。

```sh
npm --prefix web ci
npx --prefix web playwright install chromium
node scripts/test-operations.mjs
node scripts/test-mutations.mjs
node scripts/gate.mjs --scope platform
node scripts/check-security.mjs
```

## 部署、功能与规约

| 命令 | 判据 | 结果与记录 |
| --- | --- | --- |
| `node scripts/deploy.mjs` | 迁移成功、运行镜像匹配、双端与版本可访问，数据库就绪 | 第三天重跑已有验收实例通过。最终候选 CI 也从空卷成功部署并重跑。[第三天部署](deployment.json) · [空卷 CI](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47912482729) |
| `node scripts/test.mjs` | 全部 Node 与 Java 断言通过 | 7/7 Node、28/28 Java。并发、事务、权限均使用真实 PostgreSQL 和 HTTP。[执行结果](verification.json) |
| `node scripts/test-browser.mjs` | 真实 Chromium 通过，并检查必需证据 | 10/10，通过 45 条入口的三种宽度验证、35 项网络或错误恢复、16 项空态、14 项写入故障。[浏览器汇总](verification.json) · [作答冲突图](version-conflict.png) · [历史回看图](workflow-graded-review.png) |
| `npm --prefix web run build`、`node scripts/check-contracts.cjs`、`openspec validate build-online-exam-platform --strict` | 双端构建、契约与场景引用及严格规格校验成功 | 结果为退出 0，73 条接口与 73 个路由对齐，30 项需求和 71 个场景可追踪。管理端构建提示主包超过 Vite 的 500 kB 告警线，构建成功。[执行结果](verification.json) · [契约](../../docs/changes/build-online-exam-platform/openapi.yaml) · [场景索引](../../docs/changes/build-online-exam-platform/scenarios.md) |

## 第三天门禁结果

| 命令 | 退出结果 | 记录 |
| --- | --- | --- |
| `node scripts/gate.mjs --scope platform` | 0。核心、浏览器、构建、契约、严格规约、容量、回退恢复和断言检查均通过。 | [平台门禁](platform-gate.json) |
| `node scripts/check-security.mjs` | 0。运行完整四步，89 个 Maven 运行时依赖无公告命中。 | [完整安全门禁](security.json) |
| `node scripts/test-security-controls.mjs` | 0。扫描器拦截合成凭据，合法示例通过。 | [安全控制结果](security.json) |
| `node scripts/test.mjs --negative-control --java-test=VersionIntegrationTest` | 1。故意设置错误预期版本，引发一条真实 JUnit 断言失败。 | [失败证据](negative-control.json) |
| `node scripts/test-mutations.mjs` | 0。客观计分与答卷所有者两项变异均被常驻断言挡住，各自底层测试退出 1。 | [变异证据](mutations.json) |

## 真实红绿证据

- 首轮生产样式部署，初始化后仍因 Windows 导出 CRLF 使 Nginx 入口脚本报错，就绪探针超时。保留失败报告，固定 Git 导出的换行后复跑空卷通过。[原部署失败](../day2/deployment-red.json) · [修复后的空卷通过](../day2/deployment-green.json)
- Spring 旧版安全检查在 GitHub Actions 的 Maven 扫描步骤退出 1，`main` 当时要求两个检查通过。升级后两个检查在最终候选均通过。回归、npm、Maven 和密钥四个步骤均保留结果。[失败运行](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47908208973) · [最终候选通过](https://github.com/zoominguniverse/Online-Exam-Platform/actions/runs/47912482729) · [生效规则](https://github.com/zoominguniverse/Online-Exam-Platform/rules/28944498)
