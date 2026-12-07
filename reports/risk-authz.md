# 高风险三查 3 权限

候选提交 `07926ae10a4be2775ec4c3ef7dc91c1c39ffbaa1`。验证使用独立 PostgreSQL 与不同学生、管理员的真实 HTTP 会话，按资源归属、角色及会话状态核对响应。

| 手段 | 检查对象 | 判据 | 第三天结果 |
| --- | --- | --- | --- |
| 集成用例 `validatesRegistrationAndKeepsCredentialsOutOfResponsesAndLogs` | CSRF 与低权限调用管理员用户接口 | 缺 CSRF 被拒绝，学生读取或创建管理员资源返回 403，日志与响应不泄露凭据 | 通过 |
| 集成用例 `startsOnlyEligibleOrdinaryPapersAndFreezesSafeSnapshots`、`startsFrozenTaskPapersOnceAcrossIndependentWebSessions` | 跨年级开始试卷、未入快照的学生、查看他人答卷 | 非目标账号收到 404，管理员代走学生答卷写入收到 403 | 通过 |
| 集成用例 `authorizesSnapshotImagesOnlyForTheOwnerAndHidesExplanationsUntilFrozen` | 私有图片、答题前后的解析 | 所有者按业务状态读取，他人收到 404，冻结前不返回解析 | 通过 |
| 集成用例 `expiresIdleSessionsAndRevokesAllWebSessionsOnPasswordChange`、`RuntimeAccessIntegrationTest` | 会话撤销、业务数据库账号 | 过期与撤销会话不可继续使用。运行账号无建表权限，正常业务仍可提交 | 通过 |

执行 `node scripts/test.mjs`。可按下面的命令单独复跑权限断言。

```sh
node scripts/test.mjs '--java-test=IdentityIntegrationTest#validatesRegistrationAndKeepsCredentialsOutOfResponsesAndLogs+startsOnlyEligibleOrdinaryPapersAndFreezesSafeSnapshots+startsFrozenTaskPapersOnceAcrossIndependentWebSessions+authorizesSnapshotImagesOnlyForTheOwnerAndHidesExplanationsUntilFrozen+expiresIdleSessionsAndRevokesAllWebSessionsOnPasswordChange,RuntimeAccessIntegrationTest'
```

[Java 用例](../backend/src/test/java/com/onlineexam/platform/IdentityIntegrationTest.java) · [数据库角色用例](../backend/src/test/java/com/onlineexam/platform/RuntimeAccessIntegrationTest.java) · [本轮通过记录](day3/verification.json)
