import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { makeQuestions, questionTypes } from './lib/high-school-questions.mjs'

const [project] = process.argv.slice(2)
if (!project || !/^[a-z0-9][a-z0-9_-]*$/.test(project) || process.argv.length !== 3) {
  console.error('用法：node scripts/seed-high-school.mjs <本机开发 Compose 项目名>')
  process.exit(2)
}

const gradeNames = ['高一', '高二', '高三']
const subjects = [
  ['cn', '语文'], ['math', '数学'], ['en', '英语'], ['phy', '物理'], ['chem', '化学'],
  ['bio', '生物'], ['pol', '政治'], ['hist', '历史'], ['geo', '地理'],
]
const studentPassword = readPassword('EXAM_SEED_STUDENT_PASSWORD')
const adminPassword = readPassword('EXAM_SEED_ADMIN_PASSWORD')

function readPassword(name) {
  const value = process.env[name]
  const length = Buffer.byteLength(value ?? '', 'utf8')
  if (length < 12 || length > 72) throw new Error(name + ' 必须为 12–72 个 UTF-8 字节')
  return value
}

function id(key) {
  const hash = createHash('sha256').update(`online-exam-high-school-demo-v1/${key}`).digest('hex')
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`
}

function literal(value) {
  if (value === null) return 'NULL'
  if (typeof value === 'number') return String(value)
  return `'${value.replaceAll("'", "''")}'`
}

function insert(table, columns, rows, conflict) {
  const statement = []
  for (let offset = 0; offset < rows.length; offset += 500) {
    const values = rows.slice(offset, offset + 500).map(row => `(${row.map(literal).join(',')})`)
    statement.push(`INSERT INTO ${table} (${columns}) VALUES\n${values.join(',\n')}\n${conflict ? `ON CONFLICT (${conflict}) DO NOTHING` : ''};`)
  }
  return statement.join('\n')
}

const grades = []
const accounts = []
const subjectRows = []
const questions = []
const versions = []
const papers = []
const paperVersions = []
const items = []
const tasks = []
const taskPapers = []

function account(username, role, grade, name) {
  accounts.push([id(`user/${username}`), username, role, grade, name])
}

for (const [code, name] of subjects) account(`hs-${code}-lead`, 'ADMIN', null, `${name}学科组长`)

for (const [gradeIndex, gradeName] of gradeNames.entries()) {
  const year = `hs${gradeIndex + 1}`
  const gradeId = id(year)
  grades.push([gradeId, gradeName])
  account(`${year}-director`, 'ADMIN', null, `${gradeName}年级主任`)
  for (let n = 1; n <= 100; n++) {
    const number = String(n).padStart(3, '0')
    account(`${year}-${number}`, 'STUDENT', gradeId, `${gradeName}学生 ${number}`)
  }

  for (const [code, name] of subjects) {
    const key = `${year}/${code}`
    const subjectId = id(key)
    const taskId = id(`${key}/task`)
    subjectRows.push([subjectId, gradeId, name, name])
    const selections = []

    for (let form = 0; form < 3; form++) {
      const paperId = id(`${key}/paper/${form}`)
      const publishedId = id(`${key}/paper/${form}/v1`)
      selections.push(paperId)
      papers.push([paperId, subjectId, 'TASK', 2, publishedId])
      paperVersions.push([publishedId, paperId, 1, `${gradeName}${name}综合练习（第 ${form + 1} 套）`, 60])
      taskPapers.push([taskId, paperId, publishedId, form + 1])
      for (const [group, [type, label, score]] of questionTypes.entries()) {
        for (let j = 0; j < 5; j++) {
          const index = ((group * 15 + form * 5 + j) * 7) % 100
          const question = id(`${key}/${type}/${index}`)
          items.push([publishedId, group * 5 + j + 1, group + 1, label, question, 1, score])
        }
      }
    }
    tasks.push([taskId, gradeId, `${gradeName}${name}综合练习任务`, `{${selections.join(',')}}`, 'PUBLISHED', 2])

    for (const [type, , score] of questionTypes) {
      const bank = makeQuestions(code, gradeIndex, type)
      if (bank.length !== 100 || new Set(bank.map(question => question.stem)).size !== 100) {
        throw new Error(`${gradeName}${name} ${type} 需要 100 道不同题干`)
      }
      for (const [i, question] of bank.entries()) {
        const questionId = id(`${key}/${type}/${i}`)
        questions.push([questionId, subjectId, 1])
        versions.push([
          questionId, 1, subjectId, type, question.difficulty, score, question.stem,
          JSON.stringify(question.options), JSON.stringify(question.answer), question.explanation,
        ])
      }
    }
  }
}

const sql = `
BEGIN;
SET LOCAL standard_conforming_strings = on;
DO $$
BEGIN
    IF current_database() <> 'exam_java_dev' OR current_user <> 'exam_migrator' OR NOT EXISTS (
        SELECT 1 FROM flyway_schema_history WHERE version = '14' AND success
    ) THEN
        RAISE EXCEPTION '需要使用已迁移的本地开发库 exam_java_dev';
    END IF;
END $$;
SELECT pg_advisory_xact_lock(hashtext('online-exam-high-school-demo-v1'));
SELECT id FROM identity_guard WHERE id = 1 FOR UPDATE;

CREATE TEMP TABLE seed_grades (id uuid PRIMARY KEY, name text) ON COMMIT DROP;
${insert('seed_grades', 'id,name', grades)}
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM seed_grades s JOIN grades g ON g.name = s.name OR g.id = s.id
        WHERE g.id <> s.id OR g.name <> s.name OR NOT g.enabled
    ) THEN
        RAISE EXCEPTION '已有同名、不同名或停用的年级与种子冲突';
    END IF;
END $$;
INSERT INTO grades (id, name) SELECT id, name FROM seed_grades ON CONFLICT (id) DO NOTHING;

CREATE TEMP TABLE seed_users (id uuid PRIMARY KEY, username text, role text, grade_id uuid, name text) ON COMMIT DROP;
${insert('seed_users', 'id,username,role,grade_id,name', accounts)}
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM seed_users s JOIN users u ON u.username_normalized = s.username OR u.id = s.id
        WHERE u.id <> s.id OR u.username_normalized <> s.username OR u.role <> s.role
              OR u.grade_id IS DISTINCT FROM s.grade_id OR u.status <> 'ENABLED'
    ) THEN
        RAISE EXCEPTION '已有账号与高中演示账号冲突';
    END IF;
END $$;
SELECT NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto') AS add_pgcrypto \\gset
\\if :add_pgcrypto
CREATE EXTENSION pgcrypto;
\\endif
SELECT quote_ident(n.nspname) AS crypto_schema
FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname = 'pgcrypto' \\gset
CREATE TEMP TABLE seed_new_users ON COMMIT DROP AS
WITH added AS (
    INSERT INTO users (id, username, username_normalized, password_hash, role, status, grade_id)
    SELECT s.id, s.username, s.username,
           :crypto_schema.crypt(CASE WHEN s.role = 'STUDENT' THEN ${literal(studentPassword)} ELSE ${literal(adminPassword)} END,
                 :crypto_schema.gen_salt('bf', 12)), s.role, 'ENABLED', s.grade_id
    FROM seed_users s WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s.id)
    RETURNING id
)
SELECT id FROM added;
\\if :add_pgcrypto
DROP EXTENSION pgcrypto;
\\endif
INSERT INTO profiles (user_id, name)
SELECT s.id, s.name FROM seed_users s JOIN seed_new_users u USING (id)
ON CONFLICT (user_id) DO NOTHING;

${insert('subjects', 'id,grade_id,name,name_normalized', subjectRows, 'id')}
${insert('questions', 'id,subject_id,current_version', questions, 'id')}
${insert('question_versions', 'question_id,version,subject_id,type,difficulty,score_minor,stem_html,options,answer,explanation_html', versions, 'question_id,version')}
${insert('papers', 'id,subject_id,type,version,published_id', papers, 'id')}
CREATE TEMP TABLE seed_paper_versions (LIKE paper_versions INCLUDING DEFAULTS) ON COMMIT DROP;
${insert('seed_paper_versions', 'id,paper_id,revision,name,duration_minutes', paperVersions)}
INSERT INTO paper_versions (id,paper_id,revision,name,duration_minutes,published_at)
SELECT id,paper_id,revision,name,duration_minutes,CURRENT_TIMESTAMP FROM seed_paper_versions ON CONFLICT (id) DO NOTHING;
${insert('paper_items', 'paper_version_id,position,group_position,group_name,question_id,question_version,score_minor', items, 'paper_version_id,position')}
CREATE TEMP TABLE seed_tasks (LIKE tasks INCLUDING DEFAULTS) ON COMMIT DROP;
${insert('seed_tasks', 'id,grade_id,name,selected_papers,state,version', tasks)}
CREATE TEMP TABLE new_tasks ON COMMIT DROP AS
WITH added AS (
    INSERT INTO tasks (id,grade_id,name,selected_papers,state,version,published_at)
    SELECT id,grade_id,name,selected_papers,state,version,CURRENT_TIMESTAMP FROM seed_tasks ON CONFLICT (id) DO NOTHING
    RETURNING id, grade_id
)
SELECT id,grade_id FROM added;
${insert('task_papers', 'task_id,paper_id,paper_version_id,position', taskPapers, 'task_id,paper_id')}
INSERT INTO task_recipients (task_id,user_id)
SELECT t.id,u.id FROM new_tasks t JOIN users u ON u.grade_id = t.grade_id
WHERE u.role = 'STUDENT' AND u.status = 'ENABLED';

CREATE TEMP VIEW seed_question_totals AS
SELECT s.grade_id,s.id,v.type,count(*) AS questions
FROM subjects s JOIN seed_grades g ON g.id = s.grade_id
JOIN questions q ON q.subject_id = s.id AND NOT q.archived
JOIN question_versions v ON v.question_id = q.id AND v.version = q.current_version AND v.subject_id = s.id
GROUP BY s.grade_id,s.id,v.type;
DO $$
BEGIN
    IF (SELECT count(*) FROM seed_question_totals WHERE questions >= 100) < 135 THEN
        RAISE EXCEPTION '题库数量校验失败';
    END IF;
    IF EXISTS (
        SELECT 1 FROM seed_tasks e JOIN tasks t USING (id)
        WHERE t.state <> 'PUBLISHED' OR t.grade_id <> e.grade_id OR t.selected_papers <> e.selected_papers
           OR (SELECT count(*) FROM task_papers tp JOIN papers p ON p.id = tp.paper_id
               JOIN paper_versions v ON v.id = tp.paper_version_id AND v.id = p.published_id
               JOIN subjects s ON s.id = p.subject_id AND s.grade_id = t.grade_id
               WHERE tp.task_id = t.id AND tp.paper_id = e.selected_papers[tp.position]
                 AND p.type = 'TASK' AND NOT p.archived AND v.published_at IS NOT NULL
                 AND (SELECT count(*) FROM paper_items pi JOIN question_versions qv
                      ON qv.question_id = pi.question_id AND qv.version = pi.question_version
                      WHERE pi.paper_version_id = v.id AND qv.subject_id = p.subject_id) = 25
                 AND (SELECT sum(score_minor) FROM paper_items WHERE paper_version_id = v.id) = 10000
              ) <> 3
           OR (SELECT count(*) FROM task_recipients r JOIN seed_users s ON s.id = r.user_id
               WHERE r.task_id = t.id AND s.role = 'STUDENT' AND s.grade_id = t.grade_id) <> 100
    ) THEN
        RAISE EXCEPTION '任务、试卷、分值或学生快照校验失败';
    END IF;
END $$;
SELECT g.name AS grade,
       (SELECT count(*) FROM seed_users u WHERE u.grade_id = g.id) AS students,
       (SELECT count(DISTINCT id) FROM seed_question_totals q WHERE q.grade_id = g.id) AS subjects,
       (SELECT sum(questions) FROM seed_question_totals q WHERE q.grade_id = g.id) AS questions,
       (SELECT count(*) FROM seed_tasks t WHERE t.grade_id = g.id) AS tasks,
       (SELECT count(*) FROM seed_tasks t JOIN task_papers tp ON tp.task_id = t.id WHERE t.grade_id = g.id) AS papers
FROM seed_grades g ORDER BY array_position(ARRAY['高一','高二','高三'], g.name);
SELECT count(*) FILTER (WHERE role = 'ADMIN') AS demo_admins,
       (SELECT count(*) FROM seed_new_users) AS new_accounts FROM seed_users;
DROP VIEW seed_question_totals;
COMMIT;
`

function docker(args, options = {}) {
  const result = spawnSync('docker', args, { encoding: 'utf8', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) {
    if (result.stderr) console.error(result.stderr.trim())
    process.exit(result.status ?? 1)
  }
  return result.stdout
}

const containers = docker([
  'ps', '--filter', `label=com.docker.compose.project=${project}`,
  '--filter', 'label=com.docker.compose.service=db', '--format', '{{.ID}}',
]).trim().split(/\s+/)
if (containers.length !== 1 || !/^[a-f0-9]{12,64}$/.test(containers[0])) {
  throw new Error(`Compose 项目 ${project} 必须有且只有一个正在运行的 db 容器`)
}

docker([
  'exec', '-i', '-e', 'PGCLIENTENCODING=UTF8', containers[0],
  'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'exam_migrator', '-d', 'exam_java_dev',
], { input: sql, stdio: ['pipe', 'inherit', 'inherit'] })
