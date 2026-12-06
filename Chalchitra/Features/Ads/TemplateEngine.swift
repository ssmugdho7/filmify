import Foundation
import AVFoundation
import CoreImage
import ImageIO

/// Turns a storyboard + template + brand into a finished, editable timeline.
/// Layout adapts to the canvas shape and keeps text inside platform safe zones; every scene
/// lasts as long as its voice line (or its `seconds`), and music ducks under the voice.
struct AdRequest {
    var storyboard: AdStoryboard
    var template: AdTemplate
    var brand = BrandKit()
    var brandLogo: URL? = nil
    var aspect: AspectPreset = .portrait9x16
    var customSize: CGSizeCodable? = nil
    var images: [URL] = []
    /// Speak each scene's `voice` line with this provider/voice. nil = no generated voice.
    var voice: (provider: VoiceProvider, option: VoiceOption)? = nil
    /// The user's own recorded or imported voice-over for the whole ad (overrides `voice`).
    var recordedVoice: URL? = nil
    /// The user's music; nil uses the template's generated music bed. `useMusic = false` for none.
    var music: URL? = nil
    var useMusic = true
    var captions: Bool? = nil
}

enum TemplateEngine {
    static let voiceTrack = "Voice", sfxTrack = "SFX", textTrack = "Text"

    struct Layout {
        let size: CGSize
        var portrait: Bool { size.height > size.width * 1.15 }
        var landscape: Bool { size.width > size.height * 1.15 }
        /// Type scale relative to a 1080 px short side.
        var k: Double { min(size.width, size.height) / 1080 }
        /// Vertical safe area (fraction of height) clear of platform buttons and captions.
        var safeTop: Double { portrait ? 0.13 : 0.08 }
        var safeBottom: Double { portrait ? 0.70 : 0.9 }
    }

    static func build(_ req: AdRequest, progress: @escaping (Double) -> Void = { _ in }) async throws -> Project {
        var p = Project()
        p.name = req.storyboard.title
        p.aspect = req.aspect
        p.customSize = req.customSize
        p.tracks.append(Track(kind: .visual, name: textTrack))
        p.tracks.append(Track(kind: .audio, name: voiceTrack))
        p.tracks.append(Track(kind: .audio, name: sfxTrack))
        let ti = (bg: 0, img: 1, music: 2, text: p.tracks.firstIndex { $0.name == textTrack }!,
                  voice: p.tracks.firstIndex { $0.name == voiceTrack }!, sfx: p.tracks.firstIndex { $0.name == sfxTrack }!)
        let L = Layout(size: p.canvasSize)
        let tpl = req.template, brand = req.brand, sb = req.storyboard

        let images = req.images.map { MediaItem(url: $0, kind: .image, duration: 5) }
        p.media += images

        // 1. Voice: per-scene lines, or one recorded track spread over the scenes.
        var sceneVoice: [MediaItem?] = Array(repeating: nil, count: sb.scenes.count)
        var recorded: MediaItem?
        if let rec = req.recordedVoice {
            let d = try await AVURLAsset(url: rec).load(.duration).seconds
            recorded = MediaItem(url: rec, kind: .audio, duration: d)
        } else if let v = req.voice {
            for (i, s) in sb.scenes.enumerated() {
                guard let line = s.voice?.trimmingCharacters(in: .whitespacesAndNewlines), !line.isEmpty else { continue }
                let url = try await v.provider.synthesize(line, voice: v.option, rate: 1)
                let d = try await AVURLAsset(url: url).load(.duration).seconds
                sceneVoice[i] = MediaItem(url: url, kind: .audio, duration: d)
                progress(0.7 * Double(i + 1) / Double(sb.scenes.count))
            }
        }

        // 2. Scene lengths.
        var lengths = sb.scenes.enumerated().map { i, s -> Double in
            let base = s.seconds ?? defaultSeconds(s)
            if let v = sceneVoice[i] { return max(v.duration + 0.5, min(base, v.duration + 1.5), 1.2) }
            return base
        }
        if let rec = recorded {
            // Share the recording's length among scenes by how much each scene says.
            let weights = sb.scenes.map { Double(max(($0.voice ?? $0.headline).count, 8)) }
            let total = weights.reduce(0, +)
            let span = rec.duration + 0.6
            lengths = weights.map { max(span * $0 / total, 1.2) }
        }

        // 3. Scenes.
        var t = 0.0, words: [CaptionWord] = []
        for (i, scene) in sb.scenes.enumerated() {
            let len = lengths[i]
            let image = scene.imageIndex.flatMap { images.isEmpty ? nil : images[$0 % images.count] }
            addBackground(&p, track: ti.bg, tpl: tpl, brand: brand, scene: scene, image: image, start: t, length: len, first: i == 0)
            addScene(&p, L: L, ti: (ti.img, ti.text), tpl: tpl, brand: brand, scene: scene, image: image, bangla: sb.isBangla,
                     start: t, length: len)
            if let v = sceneVoice[i] {
                p.media.append(v)
                p.tracks[ti.voice].clips.append(Clip(content: .media(v.id), start: t + 0.15, duration: v.duration))
                words += ScriptToVideoEngine.estimateWordTimings(scene.voice ?? "", start: t + 0.15, duration: v.duration)
            } else if recorded != nil, let line = scene.voice, !line.isEmpty {
                words += ScriptToVideoEngine.estimateWordTimings(line, start: t, duration: len)
            }
            if i > 0, let sfx = tpl.sceneSFX, let url = try? sfx.url() {
                let d = (try? AVAudioFile(forReading: url)).map { Double($0.length) / $0.fileFormat.sampleRate } ?? 0.5
                let item = MediaItem(url: url, kind: .audio, duration: d)
                p.media.append(item)
                p.tracks[ti.sfx].clips.append(Clip(content: .media(item.id), start: max(t - 0.1, 0), duration: d, volume: 0.5))
            }
            t += len
        }
        let total = t
        if let rec = recorded {
            p.media.append(rec)
            p.tracks[ti.voice].clips.append(Clip(content: .media(rec.id), start: 0.3, duration: rec.duration))
        }

        // 4. Logo for the whole ad, and the brand's contact line on the last scene.
        if let logo = req.brandLogo {
            let item = MediaItem(url: logo, kind: .image, duration: 5)
            p.media.append(item)
            let lt = p.logoTrackIndex()
            var layer = LogoLayer(mediaID: item.id, corner: L.portrait ? .topLeft : .topRight, size: 0.13)
            layer.intro = .pop; layer.outro = .fade
            p.tracks[lt].clips.append(Clip(content: .logo(layer), start: 0, duration: total))
        }
        if !brand.contactLine.isEmpty, let last = sb.scenes.last, last.kind == .cta || last.kind == .endCard {
            var c = textClip(brand.contactLine, L: L, size: 40, color: brand.color(.light), anim: .fadeUp,
                             font: brand.bodyFont, y: L.portrait ? 0.66 : 0.88, start: total - lengths.last! + 0.8, end: total)
            c.baseTransform.opacity = 0.9
            p.tracks[ti.text].clips.append(c)
        }

        // 5. Music bed under everything, ducked while the voice speaks.
        if req.useMusic {
            let url = try req.music ?? MusicBed.url(sb.musicMood, seconds: total + 1)
            let item = MediaItem(url: url, kind: .audio, duration: total)
            p.media.append(item)
            p.tracks[ti.music].clips.append(Clip(content: .media(item.id), start: 0, duration: total,
                                                volume: sceneVoice.contains { $0 != nil } || recorded != nil ? 0.8 : 0.9,
                                                fadeIn: 0.4, fadeOut: 1.5))
            p.duckLevel = 0.22
            if tpl.showVisualizer {
                var viz = Clip(content: .visualizer(VisualizerLayer(audioID: (recorded ?? sceneVoice.compactMap { $0 }.first ?? item).id,
                                                                    style: .wave, color: brand.color(.secondary))), start: 0, duration: total)
                viz.baseTransform = Transform(x: 0.5, y: L.portrait ? 0.55 : 0.62)
                p.tracks[ti.img].clips.append(viz)
            }
        }

        // 6. Captions from the voice lines (word timings are estimated; Auto Caption can refine them).
        if (req.captions ?? tpl.captions), !words.isEmpty {
            p.captionStyle = tpl.captionStyle
            p.captions = CaptionChunker.cues(from: words, maxWords: CaptionStyle.style(tpl.captionStyle).maxWordsPerLine)
        }
        progress(1)
        return p
    }

    static func defaultSeconds(_ s: AdScene) -> Double {
        switch s.kind {
        case .countdown: return 1
        case .endCard, .greeting, .quote: return 4
        case .feature where (s.bullets?.count ?? 0) > 0: return 3.5
        default: return 3
        }
    }

    // MARK: Background

    static func backgroundColors(_ tpl: AdTemplate, _ brand: BrandKit) -> [RGBA] {
        switch tpl.background {
        case .brandGradient: return [brand.color(.dark), brand.color(.primary)]
        case .dark: return [RGBA(r: 0.05, g: 0.05, b: 0.08), RGBA(r: 0.14, g: 0.12, b: 0.2)]
        case .light: return [RGBA(r: 0.97, g: 0.96, b: 0.94), RGBA(r: 0.88, g: 0.9, b: 0.95)]
        case .warm: return [RGBA(r: 0.35, g: 0.12, b: 0.08), RGBA(r: 0.85, g: 0.45, b: 0.2)]
        case .festive(let a, let b): return [a, b]
        case .image: return [RGBA(r: 0.05, g: 0.05, b: 0.07), RGBA(r: 0.1, g: 0.1, b: 0.12)]
        }
    }

    static func isLight(_ tpl: AdTemplate) -> Bool { tpl.background == .light }

    static func addBackground(_ p: inout Project, track: Int, tpl: AdTemplate, brand: BrandKit, scene: AdScene, image: MediaItem?,
                              start: Double, length: Double, first: Bool) {
        var bg: Clip
        if tpl.background == .image, let image {
            // Full-bleed photo with a slow push-in and a dark gradient so text reads.
            bg = Clip(content: .media(image.id), start: start, duration: length)
            bg.keyframes = [Keyframe(time: 0, transform: Transform(scale: 1.35)), Keyframe(time: length, transform: Transform(scale: 1.5), easing: .linear)]
            bg.color.brightness = -0.12
        } else {
            var colors = backgroundColors(tpl, brand)
            if scene.kind == .after || scene.kind == .cta { colors.reverse() }
            bg = Clip(content: .gradient(GradientLayer(colors: colors, angle: 100 + Double(Int(start * 37) % 60), drift: 5)),
                      start: start, duration: length)
        }
        bg.transitionIn = first ? .crossfade : tpl.transition
        bg.transitionDuration = 0.45
        p.tracks[track].clips.append(bg)
    }

    // MARK: Scene content

    static func textClip(_ text: String, L: Layout, size: Double, color: RGBA, anim: TextAnimation, font: String,
                         x: Double = 0.5, y: Double, wrap: Double? = nil, box: RGBA? = nil, stroke: RGBA? = nil,
                         start: Double, end: Double) -> Clip {
        var tl = TextLayer(text: text)
        tl.fontName = font; tl.fontSize = size * L.k; tl.color = color; tl.animation = anim
        tl.background = box; tl.wrap = wrap ?? (L.landscape ? 0.8 : 0.86)
        if let stroke { tl.stroke = stroke; tl.strokeWidth = 5 * L.k }
        var c = Clip(content: .text(tl), start: start, duration: max(end - start, 0.2))
        c.baseTransform = Transform(x: x, y: y)
        c.fadeOut = min(0.25, c.duration / 3)
        return c
    }

    static func addScene(_ p: inout Project, L: Layout, ti: (img: Int, text: Int), tpl: AdTemplate, brand: BrandKit, scene: AdScene,
                         image: MediaItem?, bangla: Bool, start: Double, length: Double) {
        let end = start + length
        let light = isLight(tpl)
        let ink = light ? brand.color(.dark) : RGBA.white
        let accent = brand.color(.secondary)
        let head = brand.headingFont, body = brand.bodyFont
        let caps = tpl.caps && !bangla
        func up(_ s: String) -> String { caps ? s.uppercased() : s }

        // Image placement: beside the text in landscape, above it otherwise.
        let showImage = image != nil && tpl.background != .image
        // Box the image may fill (fractions of the canvas), then the scale that fits the picture into it.
        let box: (x: Double, y: Double, w: Double, h: Double) = L.landscape ? (0.27, 0.52, 0.44, 0.7) : L.portrait ? (0.5, 0.42, 0.7, 0.3) : (0.5, 0.45, 0.6, 0.5)
        let imgScale = image.map { fitScale($0.url, canvas: L.size, box: (box.w, box.h)) } ?? 0.5
        let imgPos = (x: box.x, y: box.y, s: imgScale)
        let textX = L.landscape && showImage ? 0.69 : 0.5
        let wrap = L.landscape && showImage ? 0.52 : nil
        let ys: (head: Double, sub: Double, extra: Double)
        if showImage {
            ys = L.landscape ? (0.3, 0.47, 0.66) : L.portrait ? (0.17, 0.63, 0.67) : (0.1, 0.78, 0.86)
        } else {
            ys = L.portrait ? (0.36, 0.48, 0.58) : (0.36, 0.52, 0.66)
        }

        if tpl.background == .image {
            var shade = Clip(content: .gradient(GradientLayer(colors: [RGBA(r: 0, g: 0, b: 0, a: 0.75), RGBA(r: 0, g: 0, b: 0, a: 0)], angle: 90, drift: 0)),
                             start: start, duration: length)
            shade.transitionIn = .crossfade; shade.transitionDuration = 0.3
            p.tracks[ti.img].clips.append(shade)
        }
        if showImage, let image {
            if tpl.accentBlob {
                let d = min(box.w * L.size.width, box.h * L.size.height) * 1.15
                var blob = Clip(content: .shape(ShapeLayer(kind: .circle, size: CGSizeCodable(width: d, height: d),
                                                           fill: RGBA(r: accent.r, g: accent.g, b: accent.b, a: 0.35))),
                                start: start, duration: length)
                blob.baseTransform = Transform(x: imgPos.x, y: imgPos.y)
                blob.transitionIn = .zoomIn; blob.transitionDuration = 0.5
                p.tracks[ti.img].clips.append(blob)
            }
            var c = Clip(content: .media(image.id), start: start + 0.1, duration: length - 0.1)
            c.keyframes = [Keyframe(time: 0, transform: Transform(x: imgPos.x, y: imgPos.y, scale: imgPos.s)),
                           Keyframe(time: length, transform: Transform(x: imgPos.x, y: imgPos.y - 0.01, scale: imgPos.s * 1.08), easing: .linear)]
            c.transitionIn = scene.kind == .after ? .wipeRight : .bounceIn
            c.transitionDuration = 0.55
            c.fadeOut = 0.2
            p.tracks[ti.img].clips.append(c)
        }

        var clips: [Clip] = []
        switch scene.kind {
        case .countdown where scene.headline.count <= 3:
            clips.append(textClip(scene.headline, L: L, size: 420, color: accent, anim: .slam, font: head, y: 0.45, start: start, end: end))
        case .price:
            let hasOld = scene.oldPrice != nil
            let oldY = showImage && L.portrait ? 0.615 : ys.sub - 0.06
            let priceY = showImage && L.portrait ? (hasOld ? 0.675 : 0.65) : ys.sub + 0.04
            clips.append(textClip(up(scene.headline), L: L, size: 84, color: ink, anim: tpl.subAnim, font: head, x: textX, y: ys.head, wrap: wrap, start: start, end: end))
            if let old = scene.oldPrice {
                clips.append(textClip(old, L: L, size: 64, color: RGBA(r: ink.r, g: ink.g, b: ink.b, a: 0.55), anim: .fadeUp, font: body,
                                      x: textX, y: oldY, wrap: wrap, start: start + 0.3, end: end))
                var slash = Clip(content: .shape(ShapeLayer(kind: .line, size: CGSizeCodable(width: 260 * L.k, height: 20), fill: RGBA(r: 0.95, g: 0.2, b: 0.2))),
                                 start: start + 0.6, duration: length - 0.6)
                slash.baseTransform = Transform(x: textX, y: oldY, rotation: -0.12)
                slash.transitionIn = .wipeRight; slash.transitionDuration = 0.3
                clips.append(slash)
            }
            if let price = scene.price {
                clips.append(textClip(price, L: L, size: 150, color: accent, anim: .slam, font: head, x: textX, y: priceY, wrap: wrap,
                                      stroke: light ? nil : RGBA.black, start: start + 0.5, end: end))
            }
        case .cta, .endCard:
            let y = L.portrait ? 0.45 : 0.45
            clips.append(textClip(up(scene.headline), L: L, size: 110, color: ink, anim: tpl.headlineAnim, font: head, y: y - 0.1, start: start, end: end))
            if let sub = scene.subhead {
                clips.append(textClip(sub, L: L, size: 52, color: ink, anim: tpl.subAnim, font: body, y: y + 0.02, start: start + 0.35, end: end))
            }
            let label = scene.kind == .cta ? (brand.cta.isEmpty ? scene.headline : ctaButton(brand.cta, bangla: bangla)) : nil
            if let label, label != scene.headline {
                clips.append(textClip(label, L: L, size: 64, color: brand.color(.light), anim: .bounce, font: head, y: y + 0.12,
                                      box: brand.color(.accent), start: start + 0.6, end: end))
            }
        case .testimonial, .quote:
            clips.append(textClip(scene.headline, L: L, size: 92, color: ink, anim: tpl.headlineAnim, font: tpl.headlineAnim == .typewriter ? body : head,
                                  y: 0.42, wrap: 0.8, start: start, end: end))
            if let sub = scene.subhead {
                clips.append(textClip(sub, L: L, size: 50, color: accent, anim: .fadeUp, font: body, y: 0.56, start: start + 0.8, end: end))
            }
            if scene.kind == .testimonial {
                clips.append(textClip("★★★★★", L: L, size: 70, color: RGBA(r: 1, g: 0.8, b: 0.1), anim: .popIn, font: "HelveticaNeue-Bold",
                                      y: 0.3, start: start + 0.2, end: end))
            }
        default:
            let headY = tpl.background == .image ? (L.portrait ? 0.6 : (scene.bullets?.isEmpty == false ? 0.6 : 0.72)) : ys.head
            let isLower = tpl.id == "lower-thirds"
            if isLower {
                clips.append(textClip(scene.headline, L: L, size: 64, color: .white, anim: .slideIn, font: head, x: L.landscape ? 0.3 : 0.5,
                                      y: L.portrait ? 0.62 : 0.8, wrap: 0.5, box: brand.color(.primary), start: start + 0.3, end: end))
                if let sub = scene.subhead {
                    clips.append(textClip(sub, L: L, size: 44, color: brand.color(.dark), anim: .slideIn, font: body, x: L.landscape ? 0.3 : 0.5,
                                          y: L.portrait ? 0.67 : 0.87, wrap: 0.5, box: brand.color(.light), start: start + 0.5, end: end))
                }
                break
            }
            let size: Double = scene.kind == .hook || scene.kind == .title || scene.kind == .greeting ? 120 : 96
            let box: RGBA? = scene.kind == .before ? RGBA(r: 0.85, g: 0.2, b: 0.2) : scene.kind == .after ? RGBA(r: 0.1, g: 0.65, b: 0.3) : nil
            clips.append(textClip(up(scene.headline), L: L, size: size, color: ink, anim: tpl.headlineAnim, font: head,
                                  x: textX, y: headY, wrap: wrap, box: box,
                                  stroke: tpl.background == .image ? RGBA.black : nil, start: start, end: end))
            if !showImage, tpl.background != .image, box == nil {
                // Accent bar under the headline so text-only scenes still feel designed.
                var bar = Clip(content: .shape(ShapeLayer(kind: .roundedRect, size: CGSizeCodable(width: 180 * L.k, height: 16 * L.k), fill: accent)),
                               start: start + 0.25, duration: length - 0.25)
                bar.baseTransform = Transform(x: textX, y: headY + (L.portrait ? 0.06 : 0.1))
                bar.transitionIn = .wipeRight; bar.transitionDuration = 0.4
                clips.append(bar)
            }
            if let sub = scene.subhead {
                clips.append(textClip(sub, L: L, size: 56, color: tpl.background == .image ? .white : ink, anim: tpl.subAnim, font: body,
                                      x: textX, y: (tpl.background == .image ? headY + 0.08 : ys.sub + (showImage ? 0 : 0.03)), wrap: wrap, start: start + 0.4, end: end))
            }
        }
        // Bullet points appear one by one.
        for (k, b) in (scene.bullets ?? []).prefix(3).enumerated() {
            let first = tpl.background == .image ? (L.portrait ? 0.71 : 0.74) : showImage ? ys.extra : ys.sub + 0.06
            let y = first + Double(k) * (L.portrait ? 0.045 : 0.075)
            clips.append(textClip("✓  " + b, L: L, size: 52, color: ink, anim: .slideIn, font: body, x: textX, y: min(y, L.safeBottom),
                                  wrap: wrap, start: start + 0.5 + Double(k) * 0.35, end: end))
        }
        p.tracks[ti.text].clips += clips
    }

    /// Scale for a media clip so the picture (which the renderer first fits to the canvas) fills `box` at most.
    static func fitScale(_ url: URL, canvas: CGSize, box: (w: Double, h: Double)) -> Double {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
              let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
              var w = (props[kCGImagePropertyPixelWidth] as? NSNumber)?.doubleValue,
              var h = (props[kCGImagePropertyPixelHeight] as? NSNumber)?.doubleValue, w > 0, h > 0 else { return 0.5 }
        if let o = (props[kCGImagePropertyOrientation] as? NSNumber)?.intValue, o >= 5 { swap(&w, &h) }
        let fit = min(canvas.width / w, canvas.height / h)          // what the renderer does
        let want = min(box.w * canvas.width / w, box.h * canvas.height / h)
        return want / fit
    }

    static func ctaButton(_ cta: String, bangla: Bool) -> String {
        // Brand CTAs can hold both languages separated by "·"; pick the matching half.
        let parts = cta.components(separatedBy: "·").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        guard parts.count > 1 else { return cta }
        let isBn = { (s: String) in s.unicodeScalars.contains { (0x0980...0x09FF).contains($0.value) } }
        return parts.first { isBn($0) == bangla } ?? parts[0]
    }
}
