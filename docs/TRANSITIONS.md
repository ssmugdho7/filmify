# Transitions

All are *entry* transitions: the incoming clip animates over whatever is below it, during `transitionDuration`
(default 0.5 s). `p` is progress 0→1 eased with ease-out unless noted. Reference implementation:
`Chalchitra/Features/Effects/Transitions.swift`.

| id | Effect |
|---|---|
| crossfade | opacity p |
| slideLeft / slideRight / slideUp / slideDown | translate from off-canvas by (1−p)·canvas |
| zoomBlur | radial zoom blur amount 40·(1−p), opacity min(2p,1) |
| whipPan | horizontal motion blur 60·(1−p) + translate 0.6·width·(1−p) |
| glitch | red channel offset ±40·(1−p) flipping every 1/30 of the progress, additive at 0.5·(1−p) |
| lightLeak | warm orange screen overlay, alpha 0.6·(1−p) |
| lightLeakPink / lightLeakBlue | radial pink (top-left) / blue (bottom-right) leak, radius grows as it fades |
| filmBurn | flickering orange-white radial bloom + brightness 0.35·(1−p) |
| wipeLeft / wipeRight / wipeUp / wipeDown | reveal rectangle growing from one edge |
| doors | reveal strip growing from the centre outwards |
| blinds | 8 horizontal bands each revealing bottom-up |
| iris | circular reveal from the centre |
| zoomIn / zoomOut | scale 0.5→1 / 1.6→1 with opacity 1.5p |
| spin | rotate −π·(1−p), scale p, opacity 2p |
| swirl | twirl distortion angle 6·(1−p) |
| blurIn | gaussian blur σ 30·(1−p) |
| pixelate | pixel size 80·(1−p) |
| flash | white overlay alpha 1−p (linear) |
| dipBlack | RGB multiplied by p |
| cube | perspective: left edge enters from the right, 18 % shorter, shaded 0.55→1 |
| flip | horizontal scale p |
| rgbSplit | R/G/B channels offset ±30·(1−p), recombined |
| bounceIn | ease-out-back scale (overshoot 1.70158) |
| rollIn | rotate ½π·(1−p) while sliding in from the left |
