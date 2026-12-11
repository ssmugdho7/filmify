/* Capture the real editor in an isolated Electron profile. FFmpeg assembly is handled separately. */
const { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { createServer } = require('node:http')
const { _electron } = require('playwright-core')

const appDir = resolve(__dirname, '../..')
const media = resolve(process.argv[2])
const out = resolve(process.argv[3])
const from = process.argv[4] ?? 'workspace'
const until = process.argv[5]
mkdirSync(out, { recursive: true })
const files = ['01 Wide.webm', '02 Pour.webm', '03 Cup.png'].map((name) => join(media, name))
const originalVoice = join(media, 'Narration.wav')
const working = mkdtempSync(join(tmpdir(), 'filmify-tutorial-'))

async function main() {
  const app = await _electron.launch({
    cwd: appDir,
    args: ['.', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    env: { ...process.env, CHALCHITRA_FAKE_CAPTURE: '1', CHALCHITRA_USER_DATA: working }
  })
  const model = createServer(async (incoming, response) => {
    for await (const _chunk of incoming) { /* discard the example prompt */ }
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
      edits: [{ op: 'title', text: 'Brew better coffee', at: 0, duration: 2 }], message: 'Add an opening title.'
    }) } }] }))
  })
  try {
    await new Promise((ready) => model.listen(0, '127.0.0.1', ready))
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 850 })
    page.setDefaultTimeout(4800)
    const pick = (id) => page.getByTestId(id)
    const click = (id, options) => pick(id).click(options)
    const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
    const evalState = (code, data) => page.evaluate(([fn, arg]) => new Function('s','arg',`return (${fn})(s,arg)`)(window.__editor.getState(), arg), [code, data])
    const dialogs = async (open, save = join(media, 'Brew better coffee.filmify'), folder = media) => {
      await app.evaluate(({ dialog }, [list, name, directory]) => {
        dialog.showOpenDialog = async (_window, options) => ({
          canceled: false, filePaths: options?.properties?.includes('openDirectory') ? [directory] : list
        })
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: name })
      }, [open, save, folder])
    }
    const clock = (time) => evalState('(s, t) => {s.setPlaying(false); s.seek(t)}', time)
    const pause = (ms = 160) => page.waitForTimeout(ms)
    const section = (name) => pick('inspector').locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) }).first()
    const show = async (locator) => { await locator.scrollIntoViewIfNeeded(); return locator }
    let chapter = ''
    const savedShots = join(out, 'shots.json')
    const shots = (from !== 'workspace' || until) && existsSync(savedShots) ? JSON.parse(readFileSync(savedShots, 'utf8')) : {}

    const capture = async (step, area = null, before = 160, take = 0) => {
      await pause(before)
      const key = `${chapter}-${step}`
      const locator = typeof area === 'string' ? pick(area).first() : area
      const bounds = locator ? await locator.boundingBox({ timeout: 1000 }).catch(() => null) : null
      if (take === 0) shots[key] = []
      const target = join(out, `${key}-${take}.png`)
      await page.screenshot({ path: target, animations: 'disabled' })
      ;(shots[key] ??= [])[take] = bounds
      writeFileSync(join(out, 'shots.json'), JSON.stringify(shots))
    }
    const playback = async (step, times) => {
      for (let i = 0; i < times.length; i++) {
        await clock(times[i])
        await capture(step, null, 80, i)
      }
    }
    const first = pick('clip').filter({ hasText: '01 Wide.webm' }).first()
    const second = pick('clip').filter({ hasText: '02 Pour.webm' }).first()
    const inspector = pick('inspector')
    const panel = async (name) => {
      const tool = pick(`tool-${name}`)
      if (!await tool.isVisible()) await click('more-tools')
      if (await tool.getAttribute('aria-pressed') !== 'true') await tool.click()
      await pick(`panel-${name}`).waitFor()
    }
    const at = async (item, time, dbl = false) => {
      await (dbl ? item.dblclick() : item.click())
      if (time !== undefined) await clock(time)
    }
    const move = async (locator, x, y, destX, destY) => {
      const b = await locator.boundingBox()
      if (!b) throw Error('No bounds for pointer drag')
      await page.mouse.move(b.x+b.width*x, b.y+b.height*y)
      await page.mouse.down()
      await page.mouse.move(b.x+b.width*destX, b.y+b.height*destY, { steps: 9 })
      await page.mouse.up()
    }
    const caption = async () => {
      await panel('captions')
      await pick('panel-captions').getByRole('button', { name: 'Add line at playhead' }).click()
      await pick('caption-input').fill('Pour in slow circles.')
      await pick('caption-input').press('Tab')
    }
    const title = async () => {
      await panel('text')
      await click('add-text')
      await pick('text-input').fill('A better cup at home')
    }
    const addVoice = async () => {
      await panel('voice')
      await dialogs([originalVoice])
      await click('voice-import')
      await pick('clip').filter({ hasText: 'Narration.wav' }).waitFor()
    }

    await pick('editor').waitFor()
    await page.evaluate(() => {
      localStorage.setItem('lang', 'en')
      localStorage.setItem('tour.editor', 'skipped')
      for (const tool of ['speed', 'zoom', 'transitions', 'text', 'stickers', 'effects', 'audio', 'voice', 'captions', 'filters', 'canvas', 'background', 'hooks'])
        localStorage.setItem(`tip.${tool}`, '1')
    })
    await page.reload()
    await pick('editor').waitFor()
    await page.getByRole('textbox', { name: 'Project name' }).fill('Brew better coffee')
    chapter = 'workspace'
    await capture('empty', page.getByRole('textbox', { name: 'Project name' }))
    await dialogs(files)
    await click('empty-import')
    await pick('clip').filter({ hasText: '03 Cup.png' }).waitFor()
    await click('timeline-fit')
    await clock(0.8)
    await capture('import', 'media-import')
    await click('editor-view')
    await capture('view', 'editor-view')
    await page.keyboard.press('Escape')
    await click('help-btn')
    await pick('editing-question').fill('How do I zoom in for two seconds?')
    await pick('editing-question').press('Enter')
    await capture('help', 'editing-help')
    await page.keyboard.press('Escape')
    const baseline = await evalState('(s) => s.saveText()')
    const reset = async (clipProject = baseline) => {
      await evalState('(s, project) => { s.loadProject(project, null); s.setPanel(null); s.seek(0.8) }', clipProject)
      if (await pick('hide-dock').isVisible()) await click('hide-dock')
      if (await pick('more-tools').getAttribute('aria-expanded') !== 'true') await click('more-tools')
      await click('timeline-fit')
      await pause()
    }

    const jobs = {
      source: async () => {
        await pick('media-search').fill('Pour')
        await click('media-card')
        await capture('library', 'media-actions')
        await click('media-source')
        await capture('source', 'source-monitor')
        const v = pick('source-monitor').locator('video')
        await v.evaluate((n) => n.currentTime = 1)
        await click('source-in')
        await capture('mark', 'source-in')
        await v.evaluate((n) => n.currentTime = 4.5)
        await click('source-out')
        await capture('mark', 'source-out', 160, 1)
        await capture('mark', 'source-insert', 160, 2)
        await click('source-insert')
        await pick('media-search').fill('')
      },
      'rough-cut': async () => {
        await at(first, 2)
        await capture('rough', page.locator('.ruler'))
        await click('tool-split')
        await capture('split', pick('clip').filter({ hasText: '01 Wide.webm' }).last())
        await page.keyboard.press('Delete')
        const last = pick('clip').filter({ hasText: '03 Cup.png' }).first()
        const handle = last.locator('.handle').last()
        if (await handle.count()) await move(handle, 0.5, 0.5, -30, 0.5)
        await capture('trim', last)
        await click('tool-undo')
        await capture('undo', 'tool-undo')
        await click('tool-redo')
      },
      tracks: async () => {
        await title()
        await clock(4.3)
        await panel('effects')
        await click('graphic-arrow')
        await capture('linked', 'timeline')
        await pick('track-lock').first().click()
        await capture('lock', pick('track-lock').first())
        await pick('track-lock').first().click()
        await pick('clip').filter({ hasText: 'A better cup at home' }).dblclick()
        await click('layer-front')
        await capture('order', 'layer-front')
        await pick('clip').filter({ hasText: /arrow/i }).first().click({ modifiers: ['ControlOrMeta'] })
        await capture('group', 'timeline-multi')
        await capture('group', 'timeline-group', 160, 1)
        await click('timeline-group')
        await capture('group', 'timeline-ungroup', 160, 2)
      },
      transform: async () => {
        await at(first, 1, true)
        const e = pick('resize-right')
        await capture('handles', e)
        await move(e, 0.5, 0.5, -4, 0.5)
        await capture('handles', 'resize-bottom', 160, 1)
        const widths = inspector.getByRole('spinbutton')
        await widths.first().fill('85')
        await widths.first().press('Enter')
        await capture('inspector', inspector.locator('section').first())
        await dialogs([files[2]])
        await button('Replace').click()
        await capture('replace', 'clip-bar')
      },
      titles: async () => {
        await title()
        await capture('add', 'text-input')
        const box = inspector.getByRole('checkbox', { name: /box|background/i }).first()
        if (await box.count()) await box.check()
        await capture('style', inspector.locator('section').filter({ has: pick('text-input') }).first())
        await panel('text')
        await click('anim-typewriter')
        await playback('animate', [0.81, 1.05, 1.3, 1.65, 2.03, 2.4, 2.9])
      },
      graphics: async () => {
        await at(second, 7)
        await panel('effects')
        await click('graphic-arrow')
        await capture('motion', 'graphic-arrow')
        const arrow = pick('clip').filter({ hasText: /arrow/i }).first()
        await at(arrow, 7.5, true)
        await capture('shape', 'inspector')
        await panel('stickers')
        await pick('panel-stickers').locator('[data-testid^=emoji-]').first().click()
        await capture('sticker', 'panel-stickers')
      },
      assets: async () => {
        await panel('templates')
        await pick('template-library').locator('button[data-testid^=template-]').first().click()
        await capture('templates', 'template-details')
        await click('library-motion')
        await capture('motion', 'library-motion')
        await panel('hooks')
        await pick('hook-topic').fill('Better coffee at home')
        await capture('hooks', 'hook-topic')
        await click('media-open-skills')
        await capture('skills', 'skill-library')
      },
      'asset-workbench': async () => {
        await panel('templates')
        await click('library-graphics')
        await pick('template-library').locator('button[data-testid^="template-"]').first().click()
        await capture('graphic', 'template-use')
        await click('template-use')
        await panel('templates')
        await click('library-motion')
        await pick('template-library').locator('.asset-entry').first().click()
        await pick('motion-title').fill('Coffee at home')
        await capture('motion', await show(pick('motion-title')))
        await capture('motion', await show(pick('motion-insert')), 160, 1)
        await click('library-audio')
        await pick('panel-templates').getByRole('checkbox', {name: 'Included with Filmify'}).check()
        await pick('template-library').locator('.asset-entry').first().click()
        await click('asset-listen')
        await pick('asset-audio-preview').waitFor()
        await capture('audio', await show(pick('asset-listen')))
        await click('library-showcase')
        await pick('template-library').locator('.asset-entry').first().click()
        await capture('showcase', await show(pick('showcase-start-motion')))
      },
      annotations: async () => {
        await at(second, 7)
        await panel('annotate')
        await click('ink-arrow')
        await capture('tools', 'ink-tools')
        await move(pick('ink-surface'), 0.85, 0.28, 0.62, 0.55)
        await capture('draw', 'preview-canvas')
        await at(second, 7.3)
        await click('clip-freeze')
        await capture('freeze', 'timeline', 650)
      },
      sound: async () => {
        await at(first, 1)
        await panel('audio')
        await click('clip-mute')
        await capture('volume', 'clip-mute')
        await click('clip-mute')
        await click('detach-audio')
        await click('clip-fade')
        await capture('detach', 'clip-fade')
        const music = pick('panel-audio').locator('[data-testid^=sound-]').last()
        await music.scrollIntoViewIfNeeded()
        await capture('library', music)
        await addVoice()
        await panel('audio')
        await click('auto-duck')
        await capture('duck', 'auto-duck')
      },
      voice: async () => {
        await at(first, 1)
        await addVoice()
        await capture('voice', 'voice-import')
        const auto = pick('panel-voice').getByRole('checkbox', { name: /^Clean up automatically/ })
        if (await auto.count()) await auto.uncheck()
        await click('voice-record')
        await pick('voice-stop').waitFor({ timeout: 10000 })
        await capture('record', 'voice-stop', 560)
        await click('voice-stop')
        await pick('clip').filter({ hasText: 'Narration.wav' }).first().click()
        await panel('voice')
        await click('fx-clean')
        await capture('clean', 'fx-apply')
        await pick('panel-voice').getByRole('button', {name:/make a voice-over from text/i}).click()
        await pick('voice-text').fill('Pour the water in small, slow circles.')
        const voice = pick('voice-select')
        const system = voice.locator('option').filter({hasText: 'Samantha'}).first()
        await system.waitFor({state:'attached'})
        await voice.selectOption(await system.getAttribute('value'))
        await capture('generate', 'voice-select')
        await capture('generate', 'voice-generate', 160, 1)
        await click('voice-generate')
        await pick('voice-text').waitFor({state:'hidden', timeout:20000})
      },
      captions: async () => {
        await clock(7)
        await panel('captions')
        await click('auto-captions')
        await capture('auto', page.getByRole('dialog'))
        await page.keyboard.press('Escape')
        await caption()
        await pick('caption-clip').dblclick()
        await capture('edit', 'caption-input')
        await capture('edit', pick('caption-properties').getByRole('spinbutton').first(), 160, 1)
        await capture('edit', pick('caption-properties').locator('.chips'), 160, 2)
        await panel('captions')
        await button('Color Bar').click()
        await capture('style', button('Color Bar'))
      },
      zoom: async () => {
        await at(second, 6.55)
        await capture('zoom', second)
        await panel('zoom')
        await capture('zoom', 'tool-zoom', 160, 1)
        await pick('zoom-hold').fill('2')
        await pick('zoom-hold').press('Enter')
        await capture('zoom', 'zoom-hold', 160, 2)
        await click('zoom-here')
        await capture('target', 'zoom-here')
        const canvas = await pick('preview-canvas').boundingBox()
        await page.mouse.click(canvas.x + canvas.width * 0.63, canvas.y + canvas.height * 0.54)
        await clock(7.5)
        await capture('target', pick('preview-canvas'), 160, 1)
        await playback('return', [6.2, 6.5, 6.7, 6.95, 7.2, 7.6, 8, 8.5, 8.9, 9.15, 9.4, 9.65, 9.95, 10.35, 10.75, 11.5])
      },
      keyframes: async () => {
        await at(first, 0.8, true)
        await click('add-keyframe')
        await capture('first', 'add-keyframe')
        await clock(3.5)
        await click('add-keyframe')
        const scale = inspector.locator('label').filter({ hasText: /^Scale/ }).locator('input[type=range]')
        await scale.focus()
        for (let i=0;i<4;i++) await scale.press('PageUp')
        await capture('second', scale)
        await playback('play', [0.5, 0.8, 1.0, 1.3, 1.6, 1.9, 2.3, 2.7, 3, 3.3, 3.55, 4])
      },
      precision: async () => {
        await title()
        const timing = await show(section('Timing'))
        const start = timing.getByRole('spinbutton').first()
        await start.fill('1.25')
        await start.press('Enter')
        await capture('timing', timing)
        const fade = await show(section('Fade in / Fade out'))
        await fade.getByRole('spinbutton').first().fill('0.4')
        await fade.getByRole('spinbutton').first().press('Enter')
        await capture('fades', fade)
        await click('help-btn')
        await click('help-shortcuts')
        await capture('keys', 'shortcuts')
        await page.keyboard.press('Escape')
      },
      speed: async () => {
        await at(second, 7)
        await panel('speed')
        await click('speed-2')
        await capture('speed', 'speed-2')
        const ramp = pick('panel-speed').locator('button[title*="→"]').nth(1)
        await ramp.click()
        await capture('ramp', ramp)
        await addVoice()
        await pick('clip').filter({ hasText: 'Narration.wav' }).click()
        await panel('speed')
        await click('speed-0.5')
        await capture('audio', 'speed-0.5')
      },
      transitions: async () => {
        await pick('cut-btn').first().click()
        await click('transition-crossfade')
        await capture('cut', 'transition-crossfade')
        await pick('transition-duration').press('End')
        await capture('duration', 'transition-duration')
        await playback('preview', [5.6,5.8,6.01,6.14,6.28,6.42,6.56,6.7,6.84,7.05,7.2,7.4])
      },
      color: async () => {
        await at(second, 7)
        await panel('filters')
        await click('look-transfer')
        await capture('filter', 'look-transfer')
        const brightness = pick('panel-filters').locator('label').filter({ hasText: /^Brightness/ }).locator('input[type=range]')
        await brightness.press('ArrowRight')
        await brightness.press('ArrowRight')
        await capture('correct', brightness)
        await pick('panel-filters').getByRole('button', { name: /reset/i }).click()
        await capture('reset', 'look-none')
      },
      background: async () => {
        await panel('background')
        await pick('panel-background').getByRole('button', {name: /gradient/i}).click()
        await capture('canvas', 'panel-background')
        await dialogs([join(media, 'Green screen tip.png')])
        await click('media-import')
        const card = pick('media-card').filter({ hasText: 'Green screen tip.png' })
        await card.waitFor()
        const overlay = page.locator('.track.visual:not(.main) .lane').first()
        await card.dragTo(overlay, { targetPosition: { x: 70, y: 20 } })
        const green = pick('clip').filter({ hasText: 'Green screen tip.png' }).first()
        await green.dblclick()
        await capture('key', 'chroma-toggle', 380)
        await click('chroma-toggle')
        await capture('clean', 'chroma-toggle', 380)
      },
      'imported-layers': async () => {
        await addVoice()
        const items = await evalState('(s) => ({image: s.project.media.find(m => m.kind === "image").id, audio: s.project.media.find(m => m.kind === "audio").id})')
        await evalState('(s, items) => s.edit(p => {const seed = p.tracks[0].clips[0]; p.tracks.find(t => t.name === "Overlay").clips.push({...seed, id:"learn-logo", start:0, duration:4, content:{logo:{_0:{mediaID:items.image, corner:"topRight", size:0.2, margin:0.04, opacity:1, intro:"pop",outro:"fade"}}}}, {...seed, id:"learn-carousel", start:4,duration:4,content:{carousel:{_0:{imageIDs:[items.image,items.image,items.image],layout:"ring",secondsPerTurn:6}}}}, {...seed, id:"learn-viz",start:8,duration:4,content:{visualizer:{_0:{audioID:items.audio,style:"bars",color:{r:0.5,g:0.9,b:0.65,a:1}}}}}); const media=p.media.find(m => m.id === seed.content.media._0); media.cursor={samples:[{t:0,x:0.63,y:0.42},{t:3,x:0.66,y:0.5}],clicks:[{id:"learn-click",t:1.2,x:0.65,y:0.45,zoomEnabled:true}]}})', items)
        await click('timeline-fit')
        const overlay = page.locator('.track.visual:not(.main)').first().getByTestId('clip')
        await at(overlay.nth(0),1,true)
        await capture('logo', await show(pick('logo-corner')))
        await at(overlay.nth(1),5,true)
        await capture('carousel', await show(inspector.locator('section').filter({hasText:/cover flow/i}).first()))
        await at(overlay.nth(2),9,true)
        await capture('visualizer', await show(inspector.locator('section').filter({hasText:/wave/i}).first()))
        await at(first,1.3,true)
        const cursor = inspector.getByRole('checkbox',{name:/cursor/i})
        await cursor.check()
        await capture('cursor', await show(cursor))
      },
      assist: async () => {
        await panel('aiEdit')
        await pick('ai-edit-prompt').fill('Add an opening title that says Brew better coffee.')
        await capture('ai', 'ai-edit-prompt')
        await click('ai-edit-setup')
        await capture('settings', page.getByRole('dialog'), 300)
        await page.keyboard.press('Escape')
        await page.evaluate((port) => window.api.saveAISettings({
          tokenSaver: true, configs: { openAICompatible: { baseURL: `http://127.0.0.1:${port}/v1`, models: { text: 'tutorial-example' } } }
        }), model.address().port)
        await click('tool-aiEdit')
        await click('tool-aiEdit')
        await pick('ai-edit-prompt').fill('Add an opening title that says Brew better coffee.')
        await click('ai-edit-generate')
        await pick('ai-edit-review').waitFor()
        await capture('review', 'ai-edit-review')
        await click('ai-edit-apply')
      },
      settings: async () => {
        await click('help-btn')
        await click('help-ai-settings')
        await capture('route', 'route-text')
        await capture('token', 'settings-token-saver')
        await click('settings-modules')
        await capture('storage', await show(pick('modules-panel')))
        await page.keyboard.press('Escape')
      },
      script: async () => {
        await evalState('(s) => s.newProject()')
        await button('Script to Video').click()
        await capture('new', 'script-text')
        await pick('script-text').fill('Brew better coffee at home.\n\nPour in slow circles.\n\nTake a moment and enjoy your coffee.')
        const voices = pick('voice-select')
        await voices.getByRole('option', { name: /Samantha/ }).waitFor({state:'attached'})
        const system = await voices.locator('option').filter({hasText: 'Samantha'}).first().getAttribute('value')
        await voices.selectOption(system)
        await capture('script', 'voice-select')
        await click('script-create')
        await pick('script-create').waitFor({ state: 'hidden', timeout: 55_000 })
        await capture('timeline', 'timeline', 600)
      },
      format: async () => {
        await title()
        await click('project-settings')
        await capture('project', 'project-fps')
        await panel('canvas')
        await click('aspect-portrait9x16')
        await capture('vertical', 'aspect-portrait9x16')
        await click('preview-focus')
        await capture('safe', 'preview-canvas')
        await click('preview-exit')
      },
      delivery: async () => {
        await title()
        await clock(6.8)
        await addVoice()
        await clock(7)
        await caption()
        await panel('audio')
        const song = pick('panel-audio').locator('[data-testid^=sound-]').last()
        await clock(0)
        await song.click()
        await click('auto-duck')
        await pick('cut-btn').first().click()
        await click('transition-crossfade')
        await clock(0.85)
        await dialogs([])
        await click('project-save')
        await capture('save', 'project-save')
        await click('export')
        await page.getByRole('checkbox', {name: /youtube.*short/i}).first().check()
        await capture('export', page.getByRole('dialog'))
        await click('export-go')
        await pick('export-close').waitFor({ timeout: 100_000 })
        await capture('check', page.getByRole('dialog'))
        await click('export-close')
      },
      handoff: async () => {
        await clock(2)
        await dialogs([], join(media,'Coffee still.png'))
        await capture('frame', button('Export Frame'))
        await button('Export Frame').click()
        await caption()
        await panel('captions')
        const subtitles = pick('panel-captions').getByRole('button', {name:'Export SRT', exact:true})
        await capture('srt', await show(subtitles))
        await click('export')
        await page.getByRole('checkbox', {name: /youtube.*short/i}).first().check()
        await capture('reframe', await show(page.getByRole('dialog').locator('select').first()))
        await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click()
      }
    }
    const start = Object.keys(jobs).indexOf(from)
    for (const [index, id] of Object.keys(jobs).entries()) {
      if (index < start) continue
      chapter = id
      await reset()
      try {
        await jobs[id]()
        console.log(`Captured ${id}`)
        if (id === until) break
      } catch (error) {
        await page.screenshot({path: join(out, 'failed.png')})
        throw new Error(`${id}: ${error.message}`, { cause: error })
      }
    }
  } finally {
    model.close()
    await app.close()
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1 })
