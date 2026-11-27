// 通过 Chrome DevTools Protocol 截图（支持真实移动端视口与整页高度）
// 用法： node tools/shot.mjs <url> <out.png> [width] [height] [dpr] [fullPage:0|1]
// 需要先启动： chrome --headless=new --remote-debugging-port=9333
import { writeFileSync } from 'node:fs'

const [, , url, out, w = '390', h = '844', dpr = '2', full = '1'] = process.argv
const width = Number(w)
const height = Number(h)
const deviceScaleFactor = Number(dpr)
const fullPage = full === '1'

const list = await (await fetch('http://127.0.0.1:9333/json/list')).json()
const page = list.find((t) => t.type === 'page')
if (!page) throw new Error('no page target')

const ws = new WebSocket(page.webSocketDebuggerUrl)
const pending = new Map()
let seq = 0
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg.result ?? msg.error)
    pending.delete(msg.id)
  }
})
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++seq
    pending.set(id, resolve)
    ws.send(JSON.stringify({ id, method, params }))
  })

await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }))
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', {
  width,
  height,
  deviceScaleFactor,
  mobile: deviceScaleFactor > 1,
})
await send('Page.navigate', { url })
await new Promise((r) => setTimeout(r, 2600))

/* 可选：截图前在页面里执行一段脚本（用于点开抽屉等交互） */
const evalScript = process.argv[8]
if (evalScript) {
  await send('Runtime.evaluate', { expression: evalScript, awaitPromise: true })
  await new Promise((r) => setTimeout(r, 900))
}

if (fullPage) {
  const metrics = await send('Page.getLayoutMetrics')
  const size = metrics.cssContentSize ?? metrics.contentSize
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height: Math.ceil(size.height),
    deviceScaleFactor,
    mobile: deviceScaleFactor > 1,
  })
  await new Promise((r) => setTimeout(r, 400))
}

const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage })
writeFileSync(out, Buffer.from(shot.data, 'base64'))
console.log(`saved ${out} (${width}x${height} @${deviceScaleFactor}x, full=${fullPage})`)
ws.close()
