# 高风险三查 1 并发

候选提交 `07926ae10a4be2775ec4c3ef7dc91c1c39ffbaa1`。验证使用独立 Compose 项目中的真实 HTTP 与 PostgreSQL。每个并发用例由两个请求或两个会话竞争同一资源，随后核对数据库中的结果行。

| 手段 | 检查对象 | 判据 | 第三天结果 |
| --- | --- | --- | --- |
| 集成用例 `startsFrozenTaskPapersOnceAcrossIndependentWebSessions` | 同一学生的独立会话同时开始同一任务卷 | 同键返回同一答卷，持久化只有一个开始结果 | 通过 |
| 集成用例 `savesWholeAnswerSetWithVersionAndDeadlineChecks` | 两个会话基于同一版本写入整份草稿 | 成功方提交完整答案，冲突方收到 409，无混合草稿 | 通过 |
| 集成用例 `concurrentManualSubmissionsReturnOneResultWithoutDuplicatingScores`、`serializesManualDeadlineCompetitionAndRecoversOverdueDrafts` | 并发交卷、手动交卷与截止处理竞争 | 同一答卷只有一个终态与一份结果，重复请求读回同一结果 | 通过 |
| Chromium 用例 ET02-B | 两个独立浏览器会话编辑同一草稿 | 服务端保存胜出的内容，冲突端仍保留本地草稿供处理 | 通过 |

执行 `node scripts/test.mjs` 与 `node scripts/test-browser.mjs`。可按下面的命令单独复跑服务端并发断言。

```sh
node scripts/test.mjs '--java-test=IdentityIntegrationTest#startsFrozenTaskPapersOnceAcrossIndependentWebSessions+savesWholeAnswerSetWithVersionAndDeadlineChecks+concurrentManualSubmissionsReturnOneResultWithoutDuplicatingScores+serializesManualDeadlineCompetitionAndRecoversOverdueDrafts'
```

[Java 用例](../backend/src/test/java/com/onlineexam/platform/IdentityIntegrationTest.java) · [浏览器用例](../web/e2e/attempt-saving.spec.ts) · [本轮通过记录](day3/verification.json)
