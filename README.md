# Online-Exam-Platform

在仓库根目录运行 `node scripts/deploy.mjs` 即可在本机部署。需要 Git、tar、Node 22.22.2 和 Docker Compose v2。默认学生端为 http://127.0.0.1:8080/student/ ，管理端为 http://127.0.0.1:8080/admin/ 。首次运行生成独立密码，管理员账号为 `admin`，密码保存在 Git 忽略的 `deploy/.env.delivery-exam-delivery`。部署步骤、复跑和证据见 [第二天交接](reports/day2/handoff.md)。
在线考试平台

Java API、管理端和学生 Web按[新规约任务](openspec/changes/build-online-exam-platform/tasks.md)推进。[开发启动说明](deploy/README.md)包含 Docker、两个 Web 入口和测试命令。[构建依赖清单](docs/changes/build-online-exam-platform/dependencies.md)记录固定版本、许可证和安全公告。

接续开发先读[当前 change 交接](docs/changes/build-online-exam-platform/handoff.md)，其中区分已实现、待验收和外部条件。

当前 [Web与共用后端交付范围](docs/changes/build-online-exam-platform/web-backend-delivery.md)、[成功验收证据](docs/changes/build-online-exam-platform/evidence/2026-11-11-completion/README.md)及[生产运行/回退/恢复手册](docs/changes/build-online-exam-platform/operations.md)已整理；当前交付仅含 Web 与后端，任务已完成53/53，[收尾实现和验收记录](docs/changes/build-online-exam-platform/completion-acceptance.md)及完整平台门禁结果已整理。

`build-online-exam-platform` 是当前实施规约。[旧五项规划](openspec/changes/planning-overview.md)保留作历史参考。下文的考试演示及其测试继续独立保留，演示的浏览器本地成绩不作为平台成绩导入。功能表为项目目标，实施进度以任务清单为准。

## 运行考试演示

已提供一个免依赖的中文考试页面，支持 5 道单选题、1/5/10 分钟倒计时、答题标记、刷新恢复、到时自动交卷、成绩及答案解析。

安装 Node.js 18 或更高版本后，在项目目录执行：

```sh
npm start
```

浏览器打开 http://localhost:3000，选择练习时长后点击「开始考试」。也可直接双击 `index.html` 打开，建议使用上述本地服务以获得稳定的进度保存行为。

运行逻辑测试：`npm test`。题目在 `exam-core.js` 中维护。当前为浏览器本地演示，成绩和答案均在前端处理。

## 项目介绍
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
