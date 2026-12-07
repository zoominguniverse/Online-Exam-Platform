# 高中演示数据与录屏路线

代码候选是 `07926ae10a4be2775ec4c3ef7dc91c1c39ffbaa1`。第三天在独立开发 Compose 项目 `exam-day3-demo` 导入合成数据，并实测管理员和三个年级学生登录。每个年级 100 名学生、9 门学科、4,500 道题、9 个任务与 27 套试卷。三个年级合计 300 名学生、12 名演示管理员、13,500 道题、27 个任务和 81 套试卷。[导入输出](day3/demo-seed.txt) · [登录核对](day3/demo-smoke.json)

## 本机复现

从有完整 Git 历史的仓库根目录执行。需要 Node 22.22.2 和 Docker Compose v2。以下用 PowerShell 7，在专用开发库生成随机密码。凭据写在本地 Git 忽略的 `deploy/.env.day3-demo`。已有同项目配置可继续使用。

```powershell
$demoConfig = 'deploy/.env.day3-demo'
if (!(Test-Path -LiteralPath $demoConfig)) {
    $names = 'EXAM_MIGRATION_PASSWORD','EXAM_APP_PASSWORD','EXAM_BOOTSTRAP_ADMIN_PASSWORD','EXAM_SEED_STUDENT_PASSWORD','EXAM_SEED_ADMIN_PASSWORD'
    $entries = foreach ($name in $names) {
        $bytes = [byte[]]::new(24)
        [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
        "$name=$([Convert]::ToHexString($bytes).ToLowerInvariant())"
    }
    @($entries; 'EXAM_API_PORT=18393') | Set-Content -LiteralPath $demoConfig -Encoding utf8NoBOM
}
foreach ($line in (Get-Content -LiteralPath $demoConfig)) {
    $pair = $line -split '=',2
    if ($pair[0] -like 'EXAM_SEED_*') { [Environment]::SetEnvironmentVariable($pair[0],$pair[1],'Process') }
}
docker compose -p exam-day3-demo -f deploy/compose.dev.yml --env-file $demoConfig up --build -d api
node scripts/seed-high-school.mjs exam-day3-demo
npm --prefix web ci
```

在两个 PowerShell 终端启动双端界面。管理端使用 `localhost`，学生端使用 `127.0.0.1`，以分开登录 Cookie。

```powershell
$env:EXAM_API_ORIGIN = 'http://127.0.0.1:18393'
npm --prefix web run dev:admin
```

```powershell
$env:EXAM_API_ORIGIN = 'http://127.0.0.1:18393'
npm --prefix web run dev:student
```

## 录屏顺序

1. 开头说明平台的用户与用途，展示 `node scripts/deploy.mjs` 输出的版本、双端地址和就绪。该命令创建的验收库与上面的合成演示库使用独立数据。
2. 展示 `node scripts/test.mjs` 和 `node scripts/check-security.mjs` 的真实退出结果，耗时环节可快进。完整容量和恢复数据使用随报告归档的证据。
3. 用 `hs-math-lead` 登录管理端，展示高一数学的题库、已发布任务和三套卷。再用 `hs1-001` 登录学生端，打开「我的年级任务」，选择试卷、保存草稿、刷新恢复、交卷并回看。如有主观题，演示自行评分后查看最终成绩。
4. 录屏控制在三分钟以内，上传到指定网盘并实测下载后，将下载链接填写到根报告。账号初始密码分别对应配置中的 `EXAM_SEED_ADMIN_PASSWORD` 和 `EXAM_SEED_STUDENT_PASSWORD`。[管理端](http://localhost:5173/admin/login) · [学生端](http://127.0.0.1:5174/student/login)
