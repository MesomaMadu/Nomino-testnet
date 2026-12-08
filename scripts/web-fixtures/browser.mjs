
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
const moduleName = process.env.NOMINO_PLAYWRIGHT_MODULE ?? 'playwright'
const { chromium } = await import(isAbsolute(moduleName) ? pathToFileURL(moduleName).href : moduleName)
const [base] = process.argv.slice(2)
const relayOnly = process.env.NOMINO_TEST_RELAY_ONLY === '1'

async function verifyRelayedAudio(page, participant) {
  // Only count a route after its selected pair stays relayed while RTP bytes and playback advance.
  const sample = () => page.evaluate(async () => {
    const pc = window.nominoTestPeer
    if (!pc) return null
    const stats = await pc.getStats()
    const records = [...stats.values()]
    const id = records.find(r => r.type === 'transport' && r.selectedCandidatePairId)?.selectedCandidatePairId
    const pair = stats.get(id)
    if (pair?.state !== 'succeeded') return null
    const local = stats.get(pair.localCandidateId)
    const remote = stats.get(pair.remoteCandidateId)
    if (local?.candidateType !== 'relay' || remote?.candidateType !== 'relay') return null
    const incoming = records.find(r => r.type === 'inbound-rtp' && r.kind === 'audio')
    const outgoing = records.find(r => r.type === 'outbound-rtp' && r.kind === 'audio')
    if (!incoming || !outgoing) return null
    return { pair: pair.id, seconds: document.querySelector('audio')?.currentTime ?? 0,
      sent: outgoing.bytesSent, received: incoming.bytesReceived, protocol: local.relayProtocol }
  })
  let previous
  for (let i = 0; i < 12; i++) {
    const next = await sample()
    if (previous && next && next.pair === previous.pair && next.seconds > previous.seconds &&
        next.sent > previous.sent && next.received > previous.received) {
      console.log(`${participant}: relay to relay over ${next.protocol ?? 'TURN'}, audio +${next.sent - previous.sent} bytes sent / +${next.received - previous.received} received`)
      return
    }
    previous = next
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  throw Error(participant + ' did not sustain bidirectional audio on a selected relay pair')
}

const browser = await chromium.launch({
  executablePath: process.env.NOMINO_BROWSER_PATH,
  headless: true,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    ...(process.env.NOMINO_TEST_LOOPBACK_TURN === '1' ? ['--allow-loopback-in-peer-connection'] : []),
  ],
})
try {
  async function open(user) {
    const ctx = await browser.newContext({ permissions: ['microphone'] })
    if (relayOnly) await ctx.addInitScript(() => {
      const NativePeer = window.RTCPeerConnection
      window.RTCPeerConnection = class extends NativePeer {
        constructor(configuration) {
          super({ ...configuration, iceTransportPolicy: 'relay' })
          window.nominoTestPeer = this
          console.info('TURN test relay configured', configuration.iceServers.some(server =>
            [server.urls].flat().some(url => /^turns?:/.test(url))))
          this.addEventListener('icegatheringstatechange', () => console.info('TURN test gathering', this.iceGatheringState))
          this.addEventListener('icecandidateerror', e => console.info('TURN test ICE error', e.errorCode))
          this.addEventListener('icecandidate', e => {
            if (e.candidate) console.info('TURN test local candidate', e.candidate.type)
          })
        }
      }
    })
    const page = await ctx.newPage()
    if (relayOnly) page.on('console', msg => {
      if (msg.text().startsWith('TURN test ')) console.log(user, msg.text())
    })
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    cdp.on('Network.webSocketHandshakeResponseReceived', ({response}) => {
      if(response.status!==101)console.error('Signaling upgrade returned',response.status)
    })
    page.setDefaultTimeout(12000)
    page.on('websocket', ws => ws.on('socketerror', reason => console.error('Signaling socket:', reason.replace(/ticket\.[a-zA-Z0-9-]+/g,'ticket.[redacted]'))))
    page.on('pageerror', (error) => console.error('browser fixture:', error.message))
    const connected = page.waitForEvent('websocket')
    await page.goto(base + '/web/fixture/'+user)
    await connected
    return page
  }
  const a = await open('caller'),
    b = await open('callee')
  for (const [name, path] of [['Account', 'account'], ['Wallet', 'wallet'], ['Calls', 'calls'], ['Overview', 'dashboard']]) {
    await a.getByRole('navigation').getByRole('button', { name, exact: true }).click()
    await a.waitForURL('**/app/' + path)
    await a.getByRole('heading', { name, exact: true, level: 1 }).waitFor()
  }
  await a.goBack()
  await a.getByRole('heading', { name: 'Calls', exact: true, level: 1 }).waitFor()
  await a.getByRole('button', { name: 'New call', exact: true }).click()
  await a.getByLabel('Who do you want to call?').fill('@callee_b')
  await a.getByRole('dialog').getByRole('button', { name: 'Call', exact: true }).click()
  await b.getByRole('button', { name: 'Answer', exact: true }).click()
  for (const page of [a, b]) {
    await page.getByText('In call', { exact: true }).waitFor({ timeout: 15000 })
    await page.waitForFunction(() => {
      const audio = document.querySelector('audio')
      const stream = audio?.srcObject
      return stream?.getAudioTracks()[0]?.readyState === 'live' && !!audio && audio.currentTime > 0
    })
  }
  if (relayOnly) await Promise.all([verifyRelayedAudio(a, 'Caller'), verifyRelayedAudio(b, 'Recipient')])
  await a.getByRole('button', { name: 'Hang up', exact: true }).click()
  for (const page of [a, b]) await page.getByRole('heading', { name: 'Completed', exact: true }).waitFor()
} finally {
  await browser.close()
}
