# 交付核查清单

适用于 `harden-release-security`。AI 自审用于发现问题；通过结论必须对应实际命令和记录。人工业务确认、CI 门禁及性能复测分别由真实组员、第二天和第三天接续，不补写历史批准。

| 类别 | 核查问题与方法 | 判据和代码/用例入口 |
| --- | --- | --- |
| 接口入口 | 检查允许字段、分页、身份来源及认证入口；运行 HTTP 反例 | 多余字段拒绝、身份由会话决定。`backend/src/main/java/com/onlineexam/platform/domain/Contracts.java`、`backend/src/test/java/com/onlineexam/platform/IdentityIntegrationTest.java` |
| 业务逻辑 | 核对交卷、自评和任务状态；AI 对照规格，运行状态与计分边界 | 幂等提交不重复计分，合法最高总分准确，任务完成只在批改完成后。`backend/src/main/java/com/onlineexam/platform/service/AttemptLifecycle.java`、`backend/src/main/java/com/onlineexam/platform/service/LearningService.java` |
| 数据库 | 复核事务、锁顺序、约束、迁移和最小权限；注入失败及执行升级 | 无部分写入，旧迁移不改，运行账号不能 DDL。`backend/src/main/resources/db/migration/`、`backend/src/test/java/com/onlineexam/platform/RuntimeAccessIntegrationTest.java` |
| 公共函数 | 检查金额转换、JSON 边界、摘要和复用请求工具 | 分数用整数累计及两位小数字符串；摘要无明文凭据。`backend/src/main/java/com/onlineexam/platform/domain/Paper.java`、`backend/src/main/java/com/onlineexam/platform/domain/Contracts.java`、`scripts/lib/http.mjs` |
| 错误处理 | 运行非法输入、依赖故障和事务失败，核对状态码与日志 | 不泄露 SQL、密码和令牌，失败可关联 requestId，安全扫描未完成返回非零。`backend/src/main/java/com/onlineexam/platform/controller/ApiErrorAdvice.java`、`backend/src/main/java/com/onlineexam/platform/configuration/RequestLoggingConfiguration.java` |
| 安全 | 运行身份、资源授权、CSRF、撤销、可信代理反例及依赖/密钥扫描 | 越权失败；伪造转发头不能改变来源；高危、密钥或扫描未完成阻断。`backend/src/main/java/com/onlineexam/platform/security/WebSecurityConfiguration.java`、`deploy/nginx/default.conf.template`；本轮命令及实际结果见根目录 `reports/` |
| 性能 | 检查索引、分页、资源上限与容量脚本；第三天按固定环境复测 | 不接受仅由代码推断的吞吐量结论，记录并发数、分位延迟、错误率及机器资源。`scripts/capacity.mjs`、`deploy/compose.prod.yml`；新性能报告待第三天完成 |

统一安全入口在本 change 实施后为 `node scripts/check-security.mjs`。完整回归为 `node scripts/test.mjs`。执行环境和证据以 `reports/handoff.md` 为准；第二天将安全入口接入真实 GitHub Actions 与 main 保护，并保留红到绿记录。
