# 审核 02：反向代理后的登录来源

日期：2026-12-05（证据时间使用 UTC）。发现方式：本轮 AI 对照部署配置与限流代码，再使用真实 Nginx 和两个 Docker 客户端复现。基线 `059923d`，分支 `codex/harden-release-security`，改动待提交。人工复核人：尚未填写。

对象：`backend/src/main/resources/application.yml`、`deploy/compose.prod.yml`、`deploy/nginx/default.conf.template`；业务限流位于 `IdentityService.verifyCredentials`。判据：五次失败限制同时按账号与真实 IP 生效；来源 A 触发 IP 限制后，B 的另一个账号仍可登录；伪造头不能重置限流。

基线命令与证据同 `reports/review-01.md`，见 `reports/security/baseline.json` 的 proxy。A 失败后 B 正确登录实际返回 429，期望 200；两者被计为同一个代理来源。该测试使用独立网络内的不同 TCP 来源，未用伪造 XFF 代替真实客户端。

修复：直连默认 NONE；生产启用 NATIVE，Tomcat 仅信任 Compose 中固定的边缘 IP。Nginx 用自身解析后的 `$remote_addr` 覆写 XFF 并清理其他可伪造来源头。生产 API 无发布端口，网段及代理地址配置详见 `deploy/README.md`。

绿色验证：`node scripts/test-hardening.mjs --previous-image=online-exam-java:dev`，退出 0；`reports/security/hardening.json` 的 proxy 通过，记录真实边缘 IP。A 连续五次失败后被阻断，B 的不同账号登录 200；同账号跨来源仍 429；边缘和不可信直连伪造地址仍被阻断；超过五分钟窗口后恢复 200。

依据：[Spring Boot 3.5 反向代理配置](https://docs.spring.io/spring-boot/3.5/how-to/webserver.html)。后续规则：不得用信任全部地址的正则；增加外层 HTTPS 代理前先限定该上游并复测。第二天发布人员须核对实际网络没有网段冲突，并验证最终 HTTPS 拓扑；本轮未声称公网 HTTPS 已发布。
