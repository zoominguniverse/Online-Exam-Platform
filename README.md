# 在线考试平台 · Online Exam Platform

面向按年级组织考试的教师和学生。教师在管理端维护题库、组卷并向年级发布任务，学生在浏览器里保存草稿、继续作答、交卷并回看成绩。两个 Web 端共用 Java API，答卷、成绩和错题记录保存在 PostgreSQL 中。

[实验报告与演示视频](https://github.com/zoominguniverse/Online-Exam-Platform/blob/codex/day3-acceptance/report.md) · [功能一览](#功能一览) · [开发与运维文档](#开发与运维文档)

## 快速开始

本机需要 **Node.js 22.22.2**、Git、tar 和已启动的 Docker（含 Compose v2）。首次构建需要联网下载镜像和依赖。

首次使用时，克隆包含一键部署脚本的交付分支，保留完整 Git 历史，以便脚本构建当前版本和回退版本。

```sh
git clone --branch codex/day3-acceptance https://github.com/zoominguniverse/Online-Exam-Platform.git
cd Online-Exam-Platform
```

已克隆该分支时，可直接在干净的仓库根目录运行部署命令。

```sh
node scripts/deploy.mjs
```

脚本生成本机配置、构建镜像、迁移数据库并初始化管理员和年级，随后检查数据库、API 和两个 Web 入口。终端显示 `Ready at` 表示两个入口已就绪。

- **学生端**使用终端打印的 `/student/` 地址，可注册并选择年级。
- **管理端**使用同一地址和端口下的 `/admin/`。默认账号为 `admin`，首次生成的密码保存在本机 `deploy/.env.delivery-exam-delivery` 的 `EXAM_BOOTSTRAP_ADMIN_PASSWORD` 字段。

默认端口由 Docker 分配。需要固定端口时，可运行 `node scripts/deploy.mjs --port 8080`。

## 测试与验收

在同一交付分支根目录运行以下命令。第一条执行 Node 和 Java 回归，覆盖并发交卷、事务回滚和资源访问权限。第二条执行安全回归、npm 与 Maven 依赖检查及密钥扫描。

```sh
node scripts/test.mjs
node scripts/check-security.mjs
```

浏览器回归、容量测试和备份恢复的环境准备、命令顺序及验收结果见[完整复跑清单](https://github.com/zoominguniverse/Online-Exam-Platform/blob/codex/day3-acceptance/reports/day3/handoff-checks.md)。

## 功能一览

下表列出学生端与管理端的功能。各项实现与验收进度见[项目任务清单](openspec/changes/build-online-exam-platform/tasks.md)。

### 学生系统功能

| 模块     | 介绍                                                     |
| -------- | -------------------------------------------------------- |
| 登录     | 用户名、密码                                             |
| 注册     | 年级、用户名、密码                                       |
| 任务中心 | 管理员发布的年级任务，每个学生只能做一次                 |
| 考试     | 题干支持文本、图片、数学公式、表格等，学生答题支持：文本 |
| 固定试卷 | 可重复练习、自行批改的试卷                               |
| 时段试卷 | 在时间限制内，可重复练习、自行批改的试卷                 |
| 考试记录 | 查看答卷记录和试卷信息                                   |
| 错题本   | 答错题目会自动进入错题本，显示题目基本信息               |
| 个人信息 | 显示学生个人资料                                         |
| 更新信息 | 修改个人资料、头像                                       |
| 个人动态 | 显示用户最近的个人动态                                   |
| 消息中心 | 用于接收管理员发送的消息                                 |

### 管理系统功能

| 模块       | 介绍                                                         |
| ---------- | ------------------------------------------------------------ |
| 登录       | 用户名、密码                                                 |
| 主页       | 试卷总数、题目总数、用户活跃度、题目月数量                   |
| 学生列表   | 显示系统所有的学生，新增、修改、删除、禁用                   |
| 管理员列表 | 显示系统所有的管理员，新增、修改、删除、禁用                 |
| 学科列表   | 学科查询、修改、删除                                         |
| 学科创编   | 创建学科                                                     |
| 试卷列表   | 试卷查询、修改、删除                                         |
| 试卷创编   | 创建的试卷为时段试卷、固定试卷、任务试卷                     |
| 题目列表   | 题目查询、修改、删除                                         |
| 题目创建   | 题目支持单选题、多选题、判断题、填空题、简答题，题干支持文本、图片、表格、数学公式 |
| 任务列表   | 任务查询、修改、删除                                         |
| 消息列表   | 显示已发送的消息，消息已读人数等信息                         |
| 消息发送   | 发送消息给多个用户                                           |
| 用户日志   | 显示所有用户日志                                             |
| 个人资料   | 显示管理员用户名、真实姓名                                   |
| 时间线     | 显示管理员创建时间                                           |
| 修改资料   | 修改姓名、手机号                                             |

## 开发与运维文档

- [开发环境](deploy/README.md)涵盖本地 API、前端开发服务和演示数据的准备步骤。
- [运行、回退与恢复手册](docs/changes/build-online-exam-platform/operations.md)说明如何检查服务状态、备份数据和恢复历史答卷。
- [交付范围](docs/changes/build-online-exam-platform/web-backend-delivery.md)与[开发交接](docs/changes/build-online-exam-platform/handoff.md)记录 Web 双端和后端的实现边界，依赖及许可证见[构建依赖清单](docs/changes/build-online-exam-platform/dependencies.md)。
- [收尾验收记录](docs/changes/build-online-exam-platform/completion-acceptance.md)汇总已完成的 53 项任务，可对照[阶段验收证据](docs/changes/build-online-exam-platform/evidence/2026-11-11-completion/README.md)和[早期规划](openspec/changes/planning-overview.md)查阅项目沿革。
- [项目报告](https://github.com/zoominguniverse/Online-Exam-Platform/blob/codex/day3-acceptance/report.md)列有三位成员的分工、审核记录，以及课堂演示视频的下载地址。
