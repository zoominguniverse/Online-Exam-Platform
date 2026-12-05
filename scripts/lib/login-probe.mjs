// Runs inside an isolated client container, so the TCP source is real.
import { Api } from './http.mjs'
const [origin, username, count = '1', forged = ''] = process.argv.slice(2)
const api = new Api(origin)
const statuses = []
for (let i = 0; i < Number(count); i++) {
  const csrf = await api.get('/auth/csrf')
  const response = await api.raw('POST', '/auth/login', { username, password: process.env.PROBE_PASSWORD }, {
    [csrf.headerName]: csrf.token,
    ...(forged ? { 'X-Forwarded-For': forged, Forwarded: `for=${forged}`, 'X-Real-IP': forged } : {}),
  })
  statuses.push(response.status)
}
console.log(JSON.stringify(statuses))
