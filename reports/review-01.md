# 审核 01：生产年级初始化

日期：2026-12-05（证据时间使用 UTC）。发现方式：本轮 AI 文件级自审，再运行隔离 HTTP 验证；基线 `059923d`，实现分支 `codex/harden-release-security`，当前改动待提交。人工复核人：尚未填写，未声称组员已批准。

对象：`backend/src/main/java/com/onlineexam/platform/configuration/InitialIdentityConfiguration.java`、`deploy/compose.prod.yml`。基线仅有开发演示年级开关；生产默认关闭，且无年级创建 API。判据：空生产库按明确配置产生可注册的有效年级，重复执行不破坏引用，冲突和非法配置原子失败。

复现：`node scripts/test-hardening.mjs --image=online-exam-java:dev --baseline --case=grades,proxy,scores --output=reports/security/baseline.json`。`reports/security/baseline.json` 的 grades 为失败：期望配置年级，实际目录为空。此镜像为本次运行前的 V13 基线，镜像标识在证据中保留。

修复：`EXAM_INITIAL_GRADES_JSON` 先整体校验，再在事务内锁定初始化、补齐年级和初始化管理员。生产 `EXAM_REQUIRE_GRADES=true`；已有启用年级可继续使用。重复配置保留行、账号引用及启用状态。示例见 `deploy/.env.prod.example`，运维说明见 `deploy/README.md`。

验证：`node scripts/test-hardening.mjs --previous-image=online-exam-java:dev`，退出 0；`reports/security/hardening.json` 的 grades 为通过。真实验证首次学生注册、重复初始化后学生 ID 保持、七组非法配置被拒、失败无部分年级写入、停用年级未自动启用、空配置启动失败且未留下管理员、100 字名称可初始化。

限制与规则：这里只提供部署初始化；年级后续变更须沿受控配置或另行设计管理流程。Flyway 结构迁移与业务初始化是两个步骤，业务失败不能描述成结构迁移也回滚。后续业务确认人须核对实际年级名称与 UUID；重复部署始终复用原 UUID。
