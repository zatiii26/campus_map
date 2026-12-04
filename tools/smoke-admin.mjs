// Smoke-test the rendered production build through headless Chrome CDP.
// Usage: node tools/smoke-admin.mjs [baseUrl]
import assert from 'node:assert/strict'

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4173'
const routes = [
  { path: '/admin?role=admin', expected: ['运营概览', '生效公告', '最近更新的公开设施'] },
  { path: '/admin/facilities?role=admin', expected: ['设施台账', '信息核验', '新增设施'] },
  {
    path: '/admin/feedback?role=admin',
    expected: ['反馈处理', '审核核验', '每次处理均写入结构化事件'],
  },
  { path: '/admin/announcements?role=admin', expected: ['临时通行公告', '生效中', '绕行建议'] },
  { path: '/admin/stats?role=admin', expected: ['反馈与可信度数据', '反馈事件趋势', '指标口径与当前值'] },
  { path: '/?role=user', expected: ['校园无障碍设施地图', '南门无障碍通道临时关闭', '绕行建议'] },
]

const targets = await (await fetch('http://127.0.0.1:9333/json/list')).json()
const page = targets.find((target) => target.type === 'page')
if (!page) throw new Error('no headless Chrome page target')

const socket = new WebSocket(page.webSocketDebuggerUrl)
const pending = new Map()
let sequence = 0
let errors = []
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message.result ?? message.error)
    pending.delete(message.id)
  } else if (message.method === 'Runtime.exceptionThrown') {
    errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text)
  } else if (
    message.method === 'Runtime.consoleAPICalled' &&
    message.params.type === 'error'
  ) {
    errors.push(message.params.args.map((arg) => arg.description ?? arg.value ?? '').join(' '))
  }
})
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++sequence
    pending.set(id, resolve)
    socket.send(JSON.stringify({ id, method, params }))
  })

await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
await send('Runtime.enable')
await send('Page.enable')

for (const route of routes) {
  errors = []
  await send('Page.navigate', { url: `${baseUrl}${route.path}` })
  await new Promise((resolve) => setTimeout(resolve, 1800))
  const result = await send('Runtime.evaluate', {
    expression: 'document.body.innerText',
    returnByValue: true,
  })
  const text = result.result?.value ?? ''
  for (const expected of route.expected) {
    assert.ok(text.includes(expected), `${route.path} missing text: ${expected}`)
  }
  assert.equal(errors.length, 0, `${route.path} runtime errors:\n${errors.join('\n')}`)
  console.log(`PASS ${route.path}`)
}

socket.close()
