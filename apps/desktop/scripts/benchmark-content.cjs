/* Run the Create Content workflow against an isolated, offline Filmify profile. Set FILMIFY_BENCH_APP to
 * a packaged executable, or run npm run build first to use out/. Videos and report stay in a temp folder.
 */
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdtempSync, mkdirSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { _electron } = require('playwright-core')

const dir = mkdtempSync(join(tmpdir(), 'filmify-content-bench-'))
const appDir = resolve(__dirname, '..')
const appPath = process.env.FILMIFY_BENCH_APP
const baseline = process.env.FILMIFY_BENCH_BASELINE === '1'
const cases = [
  {
    id: 'howto-en', lang: 'en', genre: 'howto', seconds: 30, export: true, title: 'Three checks for a pour-over',
    notes: [
      'Is your pour-over bitter? Check these three things before you change the beans.',
      'Start with the grind. If the water pools and drains slowly, try a slightly coarser setting.',
      'Rinse the paper filter first, then discard the rinse water before adding the grounds.',
      'Keep the pour even. Taste it as it cools, and write down which change helped.'
    ]
  },
  {
    id: 'islamic-bn', lang: 'bn', genre: 'islamic', seconds: 30, export: true, title: 'কৃতজ্ঞতার ছোট অভ্যাস',
    notes: [
      'আজ কে আপনার দিনটা একটু সহজ করে দিয়েছেন?',
      'হয়তো কেউ আপনার জন্য দরজা খুলে ধরেছেন। হয়তো একজন বন্ধু আপনার কথা মন দিয়ে শুনেছেন।',
      'রাতে তার নামটা মনে করুন। কীভাবে তিনি সাহায্য করেছেন, সেটাও মনে করুন।',
      'তারপর তাকে সরাসরি ধন্যবাদ জানান। ছোট কাজের মূল্য বোঝা থেকেই কৃতজ্ঞতার অভ্যাস শুরু হয়।'
    ]
  },
  {
    id: 'story-bn', lang: 'bn', genre: 'storytelling', seconds: 120, export: true, title: 'স্টেশনের শেষ বাতি',
    notes: [
      'মীরা সেদিন ঠিক করেছিল আর অপেক্ষা করবে না। বারো বছর আগে যে ছোট স্টেশনে সে বাবার সঙ্গে শেষবার এসেছিল, সেখানে এখন দিনে মাত্র দুটি ট্রেন থামে। সে ভেবেছিল, পুরোনো টিকিটটা ফেরত দিয়ে সন্ধ্যার মধ্যেই বাড়ি ফিরবে।',
      'প্ল্যাটফর্মের এক কোণে হলুদ একটা বাতি তখনও জ্বলছিল। পাশে কাঠের বেঞ্চ, তার নিচে বৃষ্টির পানি। স্টেশন মাস্টার টিকিটটা হাতে নিয়ে নম্বর দেখলেন। তারপর জানালার পাশ থেকে একটা পাতলা খাতা টেনে বের করলেন।',
      'খাতার পাতায় নানা তারিখ। কোনো পাতায় কে কোন ট্রেনে এসেছিল, কোনো পাতায় কার ছাতা বেঞ্চে পড়ে ছিল। এক পাতায় মীরার বাবার নাম। নামের পাশে মাত্র একটি বাক্য লেখা, মীরা ফেরার দিন এই বাতিটা জ্বালিয়ে রাখবেন।',
      'মীরা প্রথমে ভেবেছিল, বাবা বুঝি জানতেন সে আজ আসবে। স্টেশন মাস্টার মাথা নাড়লেন। তিনি বললেন, বাবার কথাটা কোনো নির্দিষ্ট দিনের জন্য ছিল না। যে দিনই আসুক, ভিড়ের মধ্যে যেন সে পুরোনো জায়গাটা চিনতে পারে।',
      'ট্রেনের বাঁশি শোনা গেল। মীরা উঠে দাঁড়াল, কিন্তু টিকিটটা ফেরত দিল না। খাতার ফাঁকা পাতায় সে নিজের নাম লিখল। নিচে লিখল, আগামী শুক্রবার আবার আসব। এবার সঙ্গে চা নিয়ে আসব।',
      'পরের শুক্রবার মীরা একা আসেনি। পাশের বাড়ির ছোট ছেলেটি কখনও ট্রেন দেখেনি বলে তাকেও এনেছিল। বেঞ্চটা তখন শুকনো। ছেলেটি ট্রেন গুনছিল আর মীরা দুটো কাপে চা ঢালছিল। হলুদ বাতিটা নিভিয়ে দিতে বললে সে মাথা নেড়ে বলল, আর একটু থাক।',
      'সেদিন ফেরার পথে সে বুঝল, কিছু জায়গায় ফিরে যাওয়া মানে পুরোনো দিন খুঁজে পাওয়া নয়। কখনও একটা নতুন দিনের জন্য সেখানে আবার বসতে হয়। টিকিটটা সে খাতার ভেতরে রেখে এল, যাতে আরেকদিন ফিরে এসে প্রথম পাতাটা আবার খুলতে পারে।'
    ]
  },
  {
    id: 'sparse-medium-en', lang: 'en', genre: 'storytelling', seconds: 120, export: false, title: 'The bus I missed',
    notes: ['I missed the last bus.', 'A neighbor gave me a ride. We still talk about that night.']
  }
]

function stats(project) {
  const scenes = project.tracks[0].clips
  const voice = project.tracks.find((track) => track.name === 'Voice').clips
  const total = scenes.at(-1).start + scenes.at(-1).duration
  const speech = voice.reduce((sum, clip) => sum + clip.duration, 0)
  const holds = voice.map((clip, index) => (voice[index + 1]?.start ?? total) - clip.start - clip.duration)
  const cards = project.tracks.find((track) => track.name === 'Text').clips.map((clip) => clip.content.text?._0.text).filter(Boolean)
  const captions = project.captions.flatMap((cue) => cue.words.map((word) => word.text)).join(' ')
  const round = (n) => Number(n.toFixed(2))
  return {
    seconds: round(total), scenes: scenes.length, speechSeconds: round(speech), speechPercent: round(100 * speech / total),
    longestGapSeconds: round(Math.max(...holds)), firstSceneSeconds: round(scenes[0].duration), captions, cards
  }
}

async function main() {
  mkdirSync(join(dir, 'data'))
  const app = await _electron.launch({
    ...(appPath ? { executablePath: appPath } : { args: ['.'], cwd: appDir }),
    env: { ...process.env, CHALCHITRA_USER_DATA: join(dir, 'data') }
  })
  try {
    await app.evaluate(({ app: electron, session }, path) => {
      electron.setPath('videos', path)
      globalThis.benchmarkNetworkAttempts = 0
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, reply) => {
        globalThis.benchmarkNetworkAttempts += 1
        reply({ cancel: true })
      })
    }, dir)
    const page = await app.firstWindow()
    await page.getByTestId('home').waitFor()
    const timings = []
    for (const task of cases) {
      await page.evaluate((lang) => {
        const editor = globalThis.__editor.getState()
        editor.newProject()
        editor.setLang(lang)
        editor.setPage('home')
        localStorage.setItem('tour.editor', 'skipped')
        localStorage.setItem('tour.quickStart', 'skipped')
      }, task.lang)
      await page.getByTestId('nav-content').click()
      await page.getByTestId('content-genre-' + task.genre).click()
      await page.getByTestId('content-format').selectOption(task.seconds <= 60 ? 'reel' : 'medium')
      await page.getByTestId('content-duration').selectOption(String(task.seconds))
      await page.getByTestId('content-title').fill(task.title)
      await page.getByTestId('content-notes').fill(task.notes.join('\n'))
      await page.waitForFunction((lang) => {
        const select = document.querySelector('[data-testid=voice-select]')
        return select?.value && select.selectedOptions[0].textContent.includes('(' + lang)
      }, task.lang, { timeout: 10000 })
      assert.equal(await page.getByTestId('voice-engine').inputValue(), '')
      const start = performance.now()
      await page.getByTestId('content-create').click()
      const error = page.getByTestId('content-studio').getByRole('alert')
      await page.getByTestId('editor').or(error).first().waitFor({ timeout: 90000 })
      const buildMs = Math.round(performance.now() - start)
      if (await error.isVisible()) {
        const message = await error.textContent()
        assert.ok(!baseline && task.id === 'sparse-medium-en' && message.includes('Keep exact length'), `${task.id}: ${message}`)
        timings.push({ id: task.id, buildMs, error: message })
        console.log(task.id, message)
        continue
      }
      const built = await page.evaluate(() => globalThis.__editor.getState().project)
      const report = { id: task.id, buildMs, ...stats(built) }
      if (!baseline) {
        assert.notEqual(task.id, 'sparse-medium-en', 'A sparse brief became a padded medium video')
        assert.equal(report.captions, task.notes.join(' '), `${task.id}: narration text changed`)
        assert.ok(report.longestGapSeconds <= (task.seconds <= 60 ? 2 : 3), `${task.id}: pacing gap was too long`)
      }
      if (task.export) {
        const path = join(dir, task.id + '.mp4')
        await app.evaluate(({ dialog }, file) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: file }) }, path)
        await page.getByTestId('export').click()
        const startExport = performance.now()
        await page.getByTestId('export-go').click()
        await page.getByTestId('export-close').waitFor({ timeout: 180000 })
        report.exportMs = Math.round(performance.now() - startExport)
        assert.equal(await page.locator('.jobs .error').count(), 0)
        const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_name,width,height', '-of', 'json', path], { encoding: 'utf8' }))
        assert.ok(probe.streams.some((stream) => stream.codec_name === 'aac'))
        assert.ok(probe.streams.some((stream) => stream.width === (task.seconds <= 60 ? 1080 : 1920)))
        assert.ok(Math.abs(Number(probe.format.duration) - report.seconds) < 0.2)
        report.probe = probe
        await page.getByTestId('export-close').click()
      }
      timings.push(report)
      console.log(task.id, Object.fromEntries(Object.entries(report).filter(([key]) => !['captions', 'cards', 'probe'].includes(key))))
    }
    const networkAttempts = await app.evaluate(() => globalThis.benchmarkNetworkAttempts)
    assert.equal(networkAttempts, 0)
    writeFileSync(join(dir, 'report.json'), JSON.stringify({ networkAttempts, cases: timings }, null, 2) + '\n')
    console.log('Report and exports:', dir)
  } finally { await app.close() }
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
