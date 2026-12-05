# 审核 03：累计分数超出 32 位整数

日期：2026-12-05（证据时间使用 UTC）。发现方式：本轮 AI 对比单题合法范围、题量和累计类型，再运行真实 HTTP 交卷。基线 `059923d`，分支 `codex/harden-release-security`，改动待提交。人工复核人：尚未填写。

对象：`AttemptLifecycle.freeze`、`LearningService.confirm`、`AttemptRepository`、`LearningRepository` 及累计分数字段。判据：最高每题 999999.99 分、最多 200 题均能交卷、自评与读取，API 保持两位小数字符串；旧答卷能继续完成，非法评分和幂等保证保持。

红色复现：`node scripts/test-hardening.mjs --image=online-exam-java:dev --baseline --case=scores --output=reports/security/baseline-scores.json`，退出 1。22 道最高分题的交卷失败；`integerOverflowObserved=true` 来自运行中容器日志。未处理的内部异常最终在基线 HTTP 错误分发中表现为 401；这里不将它误写成 500 或凭据失效。

修复：累计分数贯通 Long/long 和检查式累加，新增 `backend/src/main/resources/db/migration/V14__widen_aggregate_scores.sql`，三列累计值转 bigint。逐题分数仍是 int，原 V1–V13 字节与校验和保持。未采用限制已有合法试卷分值的方案。

绿色验证：`node scripts/test-hardening.mjs --previous-image=online-exam-java:dev`，退出 0；`reports/security/hardening.json` 的 scores、migration 通过。22 客观题总分 21999999.78；24 题混合卷含一道空答案，总分 22999999.77；200 题总分 199999998.00。重复交卷与自评、学生/管理端列表及详情读取一致，四类非法评分拒绝。完整 Java 回归另覆盖评分失败时错题和任务进度不部分更新，见 `reports/security/verification.json`。

升级验证在真实 V13 数据库上先完成普通 1.00 分答卷并开始高总分答卷，升级后普通成绩保持、高总分旧答卷可继续完成，13 个旧迁移记录的校验和一致，三列均为 bigint。

后续规则：不得把单题可表达范围当成累计范围。产生超过 int 上限的总分后，旧镜像读取不兼容；回退使用支持 bigint 的版本，升级前暂停写入并备份。第二天须验证实际发布/回退镜像组合，不能将同一镜像换名作为版本回退。
