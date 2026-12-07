# 高风险三查 2 事务

候选提交 `07926ae10a4be2775ec4c3ef7dc91c1c39ffbaa1`。验证使用独立 PostgreSQL 库，测试在关键数据库写入处主动抛错，并比较操作前后的表状态和 HTTP 返回。

| 手段 | 检查对象 | 判据 | 第三天结果 |
| --- | --- | --- | --- |
| 故障注入 `rollsBackPublishedVersionIfUpdatingThePaperFails` | 试卷发布写入版本后，更新主记录失败 | 请求返回受控 503，原试卷与发布状态保留，无孤儿版本 | 通过 |
| 集成用例 `freezesAssignmentPapersAndEligibilityAndRollsBackIfOnePaperIsAlreadyBound` | 多套试卷绑定年级任务，其中一套已被绑定 | 批次失败，其他试卷和学生名单无部分发布 | 通过 |
| 故障注入 `submitsFinalAnswersAtomicallyAndRetriesTheFrozenResult` | 交卷时写结果表失败 | 请求返回受控 503，失败后原草稿和版本仍在，提交幂等表无残留。同键重试冻结一次 | 通过 |
| 故障注入 `confirmsSelfGradesWithAtomicMistakesAndRejectsIllegalScores` | 自评更新答卷或插入错题失败 | 成绩、答卷状态、错题和幂等记录一致回滚，随后能重试成功 | 通过 |

执行 `node scripts/test.mjs`。可按下面的命令单独复跑事务断言。

```sh
node scripts/test.mjs '--java-test=IdentityIntegrationTest#rollsBackPublishedVersionIfUpdatingThePaperFails+freezesAssignmentPapersAndEligibilityAndRollsBackIfOnePaperIsAlreadyBound+submitsFinalAnswersAtomicallyAndRetriesTheFrozenResult+confirmsSelfGradesWithAtomicMistakesAndRejectsIllegalScores'
```

[Java 用例](../backend/src/test/java/com/onlineexam/platform/IdentityIntegrationTest.java) · [本轮通过记录](day3/verification.json)
