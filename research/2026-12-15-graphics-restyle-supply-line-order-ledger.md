# Graphics Restyle: Supply Line ("Painted Tabletop Campaign Map") and Order Ledger ("Woodcut Almanac")

*Compiled: 2026-12-15*
*Primary sources:* W3C Filter Effects Module Level 1, W3C Media Queries Level 5, W3C WCAG 2.2 and its Understanding documents, WHATWG HTML (canvas), MDN reference pages (SVG, Canvas, `matchMedia`, `devicePixelRatio`, `OffscreenCanvas`, `ResizeObserverEntry`), web.dev articles (Paul Lewis, Thomas Steiner, Surma), Mozilla Bugzilla, Machado et al. 2009 (CVD simulation), Okabe & Ito (Color Universal Design), Paul Tol's colour notes, Warhammer Community, museum collection records (RISD Museum, MFA Boston, Yale Center for British Art, the Met, Tate), and the Maryland State Archives *Charting the Chesapeake* exhibit. Repo context taken from `src/supply-line/renderer.ts`, `src/supply-line/main.ts`, `src/kit/canvas.ts`, and `src/order-ledger/style.css`.

Where a claim rests on art or cartographic **convention** rather than a spec, it is marked **[convention]**. Where a number is my own computation, it is marked **[computed]**, and the method is given.

---

## Executive Synthesis

1. **Woodcut look in SVG comes from vector geometry, not from filters.** A woodcut is a relief print: whatever was not cut away prints solid ([Tate, "Woodcut"](https://www.tate.org.uk/art/art-terms/w/woodcut)). Solid shapes, `<pattern>` hatching ([MDN `<pattern>`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/pattern)) and a two-to-four colour palette carry the style. Use `feTurbulence` + `feDisplacementMap` ([Filter Effects §9.11](https://www.w3.org/TR/filter-effects-1/#feDisplacementMapElement), [§9.21](https://www.w3.org/TR/filter-effects-1/#elementdef-feturbulence)) once, on a shared layer, and not on each of the 25 plots: filters repaint the whole filtered element, and `feDisplacementMap` is not yet GPU-accelerated in Firefox's WebRender ([Bugzilla 1845890](https://bugzilla.mozilla.org/show_bug.cgi?id=1845890)).
2. **Painted-tabletop conventions are not specified anywhere; they are hobby practice.** Round bases, base rims, a framed map with a compass rose, and team colour shown on rims and banners are all convention. Even Games Workshop staff disagree on rim colour ([Warhammer Community, 24 Mar 2025](https://www.warhammer-community.com/en-gb/articles/rbhohtyd/the-big-debate-what-colour-should-you-paint-your-base-rims/)).
3. **Canvas static layers should be pre-rendered once and blitted each frame.** MDN recommends drawing static parts "once on an *offscreen canvas*" and copying them with one `drawImage()` per frame ([MDN, Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)). `OffscreenCanvas` has been Baseline since March 2023 and is exposed on `Window` as well as workers ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas); [WHATWG HTML §4.12.5.3](https://html.spec.whatwg.org/multipage/canvas.html#the-offscreencanvas-interface)). Rebuild the cache only when the CSS size or `devicePixelRatio` changes.
4. **Reduced motion means removing non-essential motion, not freezing the game.** Media Queries 5 defines `reduce` as a preference for an interface that "removes or replaces" motion-based animation ([MQ5 §12.1](https://www.w3.org/TR/mediaqueries-5/#prefers-reduced-motion)). JS animations need a `change` listener on the `MediaQueryList` ([web.dev](https://web.dev/articles/prefers-reduced-motion)).
5. **Supply Line's current team pair fails for deuteranopes.** Player `#bce690` against enemy `#ff9b80` drops to ΔE00 ≈ 6.6 under a deuteranopia simulation **[computed]**. A blue/vermilion or blue/orange pair stays at ΔE00 ≥ 50 for protan, deutan and tritan simulations **[computed]**. No such pair reaches the 3:1 lightness contrast that WCAG accepts as a non-colour cue ([Understanding 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)). Team identity therefore needs a shape cue as well, plus a dark ink keyline to stand out from mid-tone painted terrain.

---

## 1. Woodcut / Linocut Illustration in SVG (Order Ledger)

### 1.1 What the medium looks like (museum sources) [convention]
- **Relief process.** Tate defines a woodcut as "a method of relief printing from a block of wood cut along the grain". The raised surface is inked, and paper is pressed against it ([Tate, "Woodcut"](https://www.tate.org.uk/art/art-terms/w/woodcut)). A linocut is "a relief print produced in a manner similar to a woodcut". Linoleum "can be cut away more easily than a wood-block and in any direction (as it has no grain)" ([Tate, "Linocut"](https://www.tate.org.uk/art/art-terms/l/linocut)). *Design implication:* woodcut lines follow a grain direction, while linocut lines may curve freely. Choose one and keep hatching angles consistent.
- **Early woodcut character.** The Met's Heilbrunn essay by Wendy Thompson (Oct 2003) describes early European woodcuts (c. 1400) as having thick outlines and minimal shading, often coloured by hand afterwards. It credits Hans Burgkmair (c. 1509) with the chiaroscuro woodcut, which combines a line block with one or more tone blocks ([Met, "The Printed Image in the West: Woodcut"](https://www.metmuseum.org/essays/the-printed-image-in-the-west-woodcut)). *Note: direct fetches returned HTTP 429, so these points come from the search index's summary of the page; re-verify before quoting.* *Design implication:* use a "key block" of black linework plus one or two flat tone colours. That is a palette of three to four inks.
- **The almanac precedent.** William Nicholson's *An Almanac of Twelve Sports* (designed 1897, published 1898 by R. H. Russell/Heinemann) is a month-by-month almanac in bold woodcut. The RISD Museum lists *Golf* as "Woodcut with hand coloring", 19.8 × 19.8 cm ([RISD Museum 13.1311](https://risdmuseum.org/art-design/collection/golf-131311)). MFA Boston describes its sheets as "Woodcut, color printing and hand coloring" ([MFA Boston, *Hunting*](https://collections.mfa.org/objects/102681/an-almanac-of-twelve-sports-hunting)). The Yale Center for British Art notes that the deluxe copies were "hand-colored by Nicholson" ([YCBA](https://ycba-collections-dev.herokuapp.com/print/orbis:10089600/1/9999)). This is the closest first-party reference for an "almanac" plus "woodcut" look: square vignettes, heavy black masses, and a few flat hand-applied colours. The British Museum also holds Sebald Beham's 16th-century "Twelve Months" woodcut series, an older labours-of-the-month precedent (records P_1927-0614-56, P_1927-0614-51). *Those record pages returned HTTP 403 to automated fetch and are unverified here.*

### 1.2 Hatching with `<pattern>`
- `<pattern>` tiles content across a fill or stroke. `patternUnits` (default `objectBoundingBox`) sets the coordinate system for `x/y/width/height`, and `patternContentUnits` (default `userSpaceOnUse`) does the same for the tile's contents. `patternTransform` applies "an optional additional transformation from the pattern coordinate system onto the target coordinate system" ([MDN `<pattern>`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/pattern)).
- **Practical recipe (inference from the attributes above):** define one `userSpaceOnUse` tile, for example 6 × 6 with a single 1.5-unit line. Rotate it with `patternTransform="rotate(-35)"` and reuse it under different `id`s for shadow, mid-tone and cross-hatch (two overlaid fills at different angles). With `userSpaceOnUse`, line spacing stays constant across differently sized plots, which reads as one cutter's hand. `objectBoundingBox` would scale the hatching per element.
- The existing CSS already approximates hatching with `repeating-linear-gradient` on `.plot::before` (`src/order-ledger/style.css`). Inline SVG `<pattern>` is the vector equivalent and can follow irregular silhouettes, not just `clip-path` polygons.

### 1.3 Rough ink edges: `feTurbulence` + `feDisplacementMap`
- `feTurbulence` "creates an image using the Perlin turbulence function", useful for "artificial textures like clouds or marble" ([Filter Effects §9.21](https://www.w3.org/TR/filter-effects-1/#elementdef-feturbulence)). Its attributes are `baseFrequency`, `numOctaves` (default `1`), `seed`, `stitchTiles` (default `noStitch`) and `type` (`fractalNoise` | `turbulence`) ([MDN `feTurbulence`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/feTurbulence)).
- **Octaves cost time.** "The higher the number of octaves, the more natural the noise looks. Though more octaves also require more calculations, resulting in a negative impact on performance" ([MDN `numOctaves`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/numOctaves)). For ink wobble, 1–2 octaves are enough.
- `stitchTiles="stitch"` makes the user agent adjust the base frequency so that the subregion contains a whole number of tiles, which avoids visible seams ([MDN `stitchTiles`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/stitchTiles)). Use it for tileable paper grain.
- `feDisplacementMap` "uses the pixels values from the image from in2 to spatially displace the image from in". It computes `P'(x,y) ← P(x + scale·(XC − .5), y + scale·(YC − .5))`, and "when the value of this attribute is 0, this operation has no effect" ([Filter Effects §9.11](https://www.w3.org/TR/filter-effects-1/#feDisplacementMapElement)). A `scale` of about 1.5–3 user units roughens an edge without destroying the silhouette (inference from the formula: maximum displacement is ±scale/2).
- The filter region defaults to `x/y = -10%` and `width/height = 120%` of the bounding box ([Filter Effects §8](https://www.w3.org/TR/filter-effects-1/#FilterEffectsRegion)). That is enough padding for small displacement scales. Tighten it to save pixels when possible.

### 1.4 Paper grain
- The idiom is `feTurbulence type="fractalNoise"`, then `feColorMatrix` to drop it to a faint warm alpha, then composite under the art. MDN's `feTurbulence` example shows `type="fractalNoise"` with `stitchTiles="stitch"` filling a rect ([MDN `feTurbulence`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/feTurbulence)). `feTurbulence` works in `linearRGB` by default; set `color-interpolation-filters="sRGB"` for predictable tints (same page).

### 1.5 Performance: 25 filtered plots vs. one shared layer
- **Spec latitude.** "User agents may reduce the resolution of filter primitives on limited platform resources" ([Filter Effects §9.1](https://www.w3.org/TR/filter-effects-1/#FilterPrimitivesOverviewIntro)). Performance is better "when the filter region can be mapped directly to device pixels", so authors should "avoid rotating or skewing the user coordinate system" on filtered content ([§8](https://www.w3.org/TR/filter-effects-1/#FilterEffectsRegion)).
- **Paint cost.** "Paint is often the most expensive part of the pixel pipeline", and effects like blur take longer to paint than flat fills ([web.dev, Paul Lewis, "Simplify paint complexity"](https://web.dev/articles/simplify-paint-complexity-and-reduce-paint-areas)).
- **Engine evidence.** Firefox bug 1845890 ("Very high CPU usage when viewing SVG with animated filter", status NEW) attributes 29% of a CPU trace to `RenderTurbulence_SIMD`. A Mozilla engineer notes the SVG "uses feDisplacementMap which is not accelerated yet". Chrome 114 used about 1.5% CPU on the same file ([Bugzilla 1845890](https://bugzilla.mozilla.org/show_bug.cgi?id=1845890)). The bug blocks the WebRender SVG filter performance meta bug. *This is a single anecdotal report, not a benchmark.*
- **Cheaper alternatives, ranked (my synthesis from the sources above):**
  1. **Bake the roughness into the path data.** Hand-jitter or pre-jitter the vertices of each glyph or silhouette at build time. Then no runtime filter is needed at all, and the shapes stay crisp at any DPR.
  2. **One shared, static filtered layer.** Put paper grain in a single full-panel SVG (or a one-time rasterised background) behind the grid, so it is filtered once and never repaints when a plot's state changes.
  3. **One filter definition referenced by `<use>`.** If displacement is wanted on the art, define each terrain glyph once in `<defs>` and instance it with `<use>`. `<use>` deep-clones referenced nodes "into a non-exposed DOM" ([MDN `<use>`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/use)). This saves markup, but each instance is still filtered and painted separately. Never animate a filtered element (for example, `harvest-pop` must not sit on a filtered node).
  4. **Avoid** 25 separate `filter="url(#rough)"` elements that change state on click. Each state change repaints the whole filtered element (see the bug above).

---

## 2. Tabletop Wargame / Campaign-Map Conventions (Supply Line) [convention]

There is no spec for these. The sources below are first-party hobby or cartographic material, and the "therefore" parts are design inference.

- **Round bases and rims.** Games Workshop staff debate rim colour in an official article. Rob favours matching the rim to the base ("looks all the more oppressive if the brown goes all the way down"). Luke prefers "a simple black" because it does not pull attention from the miniature. Andy calls Goblin Green the historically "correct" rim ([Warhammer Community, "The Big Debate – What colour should you paint your base rims?", 24 Mar 2025](https://www.warhammer-community.com/en-gb/articles/rbhohtyd/the-big-debate-what-colour-should-you-paint-your-base-rims/)). The article does **not** describe rims as a team-identity device, so using the rim for faction colour is a game-design adaptation, not a GW convention. Official base sizes for events live in the Warhammer Community event companion PDFs (for example [WH40k Event Companion](https://assets.warhammer-community.com/eng_wh40k_event_companion-pl87i44rzn-a7ieny8i9x.pdf); *not fetched*). 32 mm round is widely described as the standard infantry base by retailer guides (secondary; unverified).
- **Team identity by shape plus colour (military map symbology).** NATO and US joint symbology encode affiliation redundantly: frame shape (a friendly rectangle, a hostile diamond, a neutral square, an unknown quatrefoil) plus fill colour (blue, red, green, yellow). Colour fill provides "redundant information" about affiliation in framed symbols (MIL-STD-2525D, [jcs.mil PDF](https://www.jcs.mil/Portals/36/Documents/Doctrine/Other_Pubs/ms_2525d.pdf)). *The PDF returned HTTP 403 to automated fetch, and a direct download was blocked in this session, so these frame and colour statements rest on search-index summaries of 2525B/C/D and APP-6, not a verified read. Treat them as unverified.* It is still the clearest real-world precedent for what WCAG 1.4.1 asks: shape carries identity and colour reinforces it.
- **Compass rose.** The Maryland State Archives calls the compass rose "perhaps the most important symbol on any chart". It grew from the four-wind "rose of the winds" to 32 points by the 16th century, and modern roses add magnetic variation, "the angle between magnetic and true north" ([Maryland State Archives, *Charting the Chesapeake*, "The Language of Charts"](https://msa.maryland.gov/msa/educ/exhibits/charting/language.html)). The same page notes stippling for depth changes and arrows for current flow, both usable motifs for a painted map.
- **Borders, frames and collars.** USGS topographic quadrangles carry a collar (margin) outside the map image that holds the quadrangle name, dates, scale and a tint key ([USGS, example of the bottom map collar](https://www.usgs.gov/media/images/example-information-bottom-topographic-map-collar)). A framed map with a margin holding title, scale and legend is therefore a real cartographic convention. For Supply Line, the HUD can live in that "collar" around the painted lane.
- **Top-down terrain.** No primary source was found that defines "painted tabletop" terrain rendering. Treat this as an art-direction choice: flat painted ground, drybrushed highlights, and props with a short cast shadow on one consistent side.

---

## 3. Caching Static Canvas Layers (HiDPI, 60 Hz phones)

- **Pre-render statics.** Draw unchanging parts "once on an *offscreen canvas*… Then, in each frame, copy the result to your visible canvas with a single call to `drawImage()`, and draw only the parts that change on top of it" ([MDN, Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)). The same page recommends integer coordinates for `drawImage()` (sub-pixel drawing forces anti-aliasing), not scaling images inside `drawImage()`, layered canvases for static and dynamic content, `{ alpha: false }` when no transparency is needed, and avoiding `shadowBlur`.
- **Image sources.** `drawImage()` accepts `HTMLCanvasElement`, `ImageBitmap` and `OffscreenCanvas`, among others ([MDN `drawImage`](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/drawImage)). The `CanvasImageSource` typedef includes `OffscreenCanvas` ([WHATWG HTML, canvas](https://html.spec.whatwg.org/multipage/canvas.html)).
- **`OffscreenCanvas` support.** It is "Baseline Widely available… since March 2023" ([MDN `OffscreenCanvas`](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas)). Its 2D context, `OffscreenCanvasRenderingContext2D`, has the same Baseline date ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvasRenderingContext2D)). The IDL is `[Exposed=(Window,Worker), Transferable, SameAgentCluster]`, with "no connection to the DOM" ([WHATWG HTML §4.12.5.3](https://html.spec.whatwg.org/multipage/canvas.html#the-offscreencanvas-interface)), so it can be used on the main thread. A worker is unnecessary for a static-layer cache. `document.createElement("canvas")` works equally well and is the most conservative fallback.
- **HiDPI sizing.** MDN's pattern: set the CSS size, set `canvas.width/height = Math.floor(size * devicePixelRatio)`, then `ctx.scale(dpr, dpr)` ([MDN `devicePixelRatio`](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio)). Paul Lewis gives the same fix ([web.dev, HiDPI canvas](https://web.dev/articles/canvas-hidipi)). The repo's `sizeCanvas` in `src/kit/canvas.ts` already does this with `Math.round` and `setTransform`. **The cache canvas must use the same device-pixel dimensions.** Then blit it with `ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(cache, 0, 0)`, an integer 1:1 copy with no scaling.
- **When to re-render the cache:**
  - On CSS size change. `ResizeObserver` is already wired up (`src/supply-line/main.ts` → `renderer.resize`).
  - On DPR change, which happens with browser zoom or when a window moves between monitors. A resize does not always fire then. MDN's recipe re-arms `matchMedia(\`(resolution: ${devicePixelRatio}dppx)\`)` and listens for `change` ([MDN `devicePixelRatio`](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio)).
  - Not every frame, and not on game-state changes unless static content (for example the terrain layout for a new seed) changes.
  - `devicePixelContentBoxSize` gives exact device-pixel sizes ([web.dev, Surma](https://web.dev/articles/device-pixel-content-box)), but MDN marks it "Limited availability… not Baseline" ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserverEntry/devicePixelContentBoxSize)). Treat it as an enhancement only.
- **Frame timing.** rAF "will generally match the display refresh rate… 60hz… though 75hz, 120hz, and 144hz are also widely used". Use the timestamp for elapsed time, "otherwise, the animation will run faster on high refresh-rate screens". rAF pauses in background tabs ([MDN `requestAnimationFrame`](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)). Ambient motion (flag flutter, water shimmer) should be driven by `now`, as the existing `frame(now)` loop already allows.
- **Memory note (inference).** A full-stage cache at DPR 3 on a 390 × 844 CSS-px phone is 1170 × 2532 × 4 B ≈ 11.9 MB. One terrain cache is fine; avoid stacking several full-screen caches. Bake the map frame, terrain, roads and compass rose into a single cache.

---

## 4. `prefers-reduced-motion` for Ambient Game Animation

- **Definition.** `reduce` means the user prefers "an interface that removes or replaces the types of motion-based animation" ([W3C MQ5 §12.1](https://www.w3.org/TR/mediaqueries-5/#prefers-reduced-motion)). MDN: the feature detects a setting "to minimize the amount of non-essential motion", and it has been Baseline since January 2020. It also notes that "scaling or panning large objects can be vestibular motion triggers" and gives the OS toggles (macOS ≤15 Display, macOS 26 Motion, iOS Motion, Android "Remove animations", Windows 11 "Animation Effects") ([MDN `prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)). MDN's example *replaces* a scaling pulse with an opacity dissolve rather than deleting all animation.
- **WCAG.** SC 2.3.3 Animation from Interactions (AAA): "Motion animation triggered by interaction can be disabled, unless the animation is essential". Vestibular reactions include "dizziness, nausea and headaches". Technique C39 uses `prefers-reduced-motion` ([Understanding 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)).
- **CSS pattern.** web.dev (Thomas Steiner) recommends playing animation only for users "who are explicitly OK with animations", so browsers without support get the static version ([web.dev, prefers-reduced-motion](https://web.dev/articles/prefers-reduced-motion)). In practice, put ambient keyframes inside `@media (prefers-reduced-motion: no-preference) { … }`.
- **JS pattern.** CSS updates automatically, but JS animations must listen:
  ```js
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', () => { /* stop/start JS animations */ });
  ```
  ([web.dev](https://web.dev/articles/prefers-reduced-motion); [MDN `matchMedia`](https://developer.mozilla.org/en-US/docs/Web/API/Window/matchMedia): `addEventListener("change")` on the `MediaQueryList`, Baseline since July 2015). Supply Line already reads `reducedMotionQuery.matches` every frame (`src/supply-line/main.ts`), which picks up changes without a listener. A listener is only needed for work done once, such as rebuilding a cache that bakes in motion-dependent art.
- **What counts as non-essential in these games (inference).** Unit movement along the lane is gameplay information and is essential. Screen shake, hitstop, drifting clouds, flag flutter, water shimmer, parallax and pop-scale tweens are ambient. The existing `effects.ts` already zeroes shake under reduced motion. Extend the same flag to any new ambient layer: hold a static frame, or replace motion with an opacity change, as in MDN's example.

---

## 5. Colour-Blind-Safe Team Colours and Shape Redundancy

### 5.1 Requirements
- **SC 1.4.1 Use of Color (A).** "Color is not used as the only visual means of conveying information… or distinguishing a visual element." The guidance: "Use information in addition to color, such as shape or text." A lightness difference counts as an additional cue only if it reaches **3:1**. Relevant techniques are G111 (colour and pattern) and G14 ([Understanding 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)).
- **SC 1.4.11 Non-text Contrast (AA).** Graphical objects required to understand the content need "a contrast ratio of at least 3:1 against adjacent color(s)" ([WCAG 2.2](https://www.w3.org/TR/WCAG22/#non-text-contrast)).
- **Contrast formula.** `(L1 + 0.05) / (L2 + 0.05)`, where `L = 0.2126R + 0.7152G + 0.0722B` and the sRGB channels are linearised (threshold 0.04045) ([WCAG 2.2 glossary](https://www.w3.org/TR/WCAG22/#dfn-relative-luminance)).
- **Colour-vision guidance.** Okabe & Ito: "Do not convey information in color only. Show difference BOTH in color and shape" (solid vs dotted lines, symbols, hatching). "Thicker lines and bigger symbols make it easier to distinguish colors." Label directly rather than relying on a key. Red-green differences are the hard case ([Okabe & Ito, *Color Universal Design*, 2002/2008](https://jfly.uni-koeln.de/color/)). Paul Tol's notes (section dated 16 Aug 2026) call the Bright scheme `#4477AA/#EE6677/…` and the High-contrast scheme `#004488/#DDAA33/#BB5566` "colour-blind safe". He adds that the high-contrast scheme also works in monochrome ([Tol](https://sronpersonalpages.nl/~pault/)).

### 5.2 Numbers [computed]
**Method:** sRGB was decoded to linear RGB, multiplied by the Machado, Oliveira & Fernandes (2009) severity-1.0 matrices ([UFRGS page](https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html)), and re-encoded. Linear-RGB application follows the DaltonLens pipeline ("go from sRGB to linear RGB"; [DaltonLens](https://daltonlens.org/understanding-cvd-simulation/)). Colour difference is CIEDE2000 (ΔE00), where roughly 2 is just noticeable and above 20 is clearly different (rule of thumb). Contrast ratios use the WCAG formula. DaltonLens ranks Viénot 1999 and Brettel 1997 slightly above Machado 2009 in accuracy ([DaltonLens review](https://daltonlens.org/opensource-cvd-simulation/)), so treat these as approximate. The script is at `/private/tmp/claude-501/s/838456282185/scratchpad/cvd.py` (scratch; not committed).

| Pair | Pair contrast | ΔE00 normal | ΔE00 protan | ΔE00 deutan | ΔE00 tritan | Contrast vs dark board `#263423` | vs mid "painted grass" `#6f7f4a` | vs ink `#1b1712` |
|---|---|---|---|---|---|---|---|---|
| **Current** player `#bce690` / enemy `#ff9b80` | 1.45 | 45.9 | 15.0 | **6.6** | 43.4 | 9.30 / 6.42 | — | — |
| Okabe-Ito blue `#0072B2` / vermilion `#D55E00` | 1.34 | 49.6 | 50.0 | 56.6 | 65.7 | 2.53 / 3.40 | 1.19 / 1.13 | 3.44 / 4.61 |
| Okabe-Ito blue `#0072B2` / orange `#E69F00` | 2.30 | 55.4 | 55.7 | 62.7 | 51.4 | 2.53 / 5.84 | — | — |
| Okabe-Ito sky blue `#56B4E9` / vermilion `#D55E00` | 1.68 | — | 52.1 | 52.8 | 62.6 | 5.70 / 3.40 | 1.89 / 1.13 | 7.73 / 4.61 |
| Tol vibrant blue `#0077BB` / orange `#EE7733` | 1.68 | 50.3 | 50.3 | 58.2 | 66.2 | 2.73 / 4.58 | — | — |
| Tol high-contrast blue `#004488` / red `#BB5566` | 2.11 | 38.9 | 26.0 | 43.3 | 53.7 | 1.37 / 2.88 | — | — |
| Tol bright blue `#4477AA` / red `#EE6677` | 1.52 | 43.0 | 25.1 | 41.6 | 65.6 | 2.79 / 4.26 | — | — |
| Generic green `#2e8b57` / red `#c0392b` (control) | 1.28 | 60.4 | 15.8 | 11.3 | 62.5 | 3.10 / 2.42 | — | — |

**Readings:**
- Supply Line's current green-vs-salmon pair collapses for deuteranopes (6.6), the most common CVD type, and for protanopes (15.0). Blue-vs-orange and blue-vs-vermilion stay at 50 or above across all three simulations.
- No candidate pair reaches 3:1 *between the two teams*. Under SC 1.4.1, lightness therefore cannot be the non-colour cue, and a shape difference is required.
- On a mid-tone painted terrain, every team colour sits below 2:1. A dark ink keyline (≥ 3.4:1 against all team colours above) or a light parchment ring is needed around each base and banner to satisfy 1.4.11.

### 5.3 Shape redundancy options (design inference, grounded in Okabe & Ito and WCAG G111)
- **Base silhouette:** round base for the player and octagonal or square base for the enemy. This echoes the military-symbology precedent of friendly rectangle vs hostile diamond (unverified; see §2).
- **Rim pattern:** solid rim for the player and dashed or notched rim for the enemy (Okabe & Ito's "solid and dotted lines").
- **Banner shape:** swallowtail pennant vs square banner; chevron up vs chevron down.
- **Facing:** the lane is vertical, so travel direction is already a positional cue. Make sure the art reinforces it, with units facing up vs down.

---

## Open Items
- **Met Heilbrunn woodcut essay:** HTTP 429 on every fetch. Points are cited from the search index's summary; re-fetch to quote verbatim.
- **MIL-STD-2525D / FM 1-02.2 / APP-6 affiliation frames:** the jcs.mil PDF returned 403 to WebFetch, a direct download was blocked by this session's permission checks, and the FAS copy was too large or empty. Frame-shape and colour statements are from search-index summaries only.
- **Okabe-Ito hex values** (`#0072B2`, `#D55E00`, `#E69F00`, `#56B4E9`): the jfly page shows the palette only as an image and gives vermilion as RGB 100/32/0 %. The hex values used here are the commonly published ones (B. Wong, *Nature Methods* 8:441, 2011, `10.1038/nmeth.1618`, paywalled, not fetched).
- **British Museum Beham "Twelve Months" and MFA Nicholson object records:** 403 to automated fetch.
- **Filter Effects `feTurbulence` attribute prose** (as opposed to its algorithm) was not reached in the spec text; attribute defaults are cited from MDN.
- **SVG filter cost in Chromium and WebKit:** no first-party benchmark found. Only the Firefox bug evidence above. Profile on a real phone before shipping any per-plot filter.

## Verified Primary Source List
- W3C Filter Effects Module Level 1 — https://www.w3.org/TR/filter-effects-1/ (§8 filter region, §9.1, §9.11 `feDisplacementMap`, §9.21 `feTurbulence`)
- W3C Media Queries Level 5 — https://www.w3.org/TR/mediaqueries-5/#prefers-reduced-motion
- W3C WCAG 2.2 — https://www.w3.org/TR/WCAG22/ ; Understanding 1.4.1 — https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html ; Understanding 2.3.3 — https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html
- WHATWG HTML, canvas — https://html.spec.whatwg.org/multipage/canvas.html
- MDN: `<pattern>`, `<use>`, `feTurbulence`, `numOctaves`, `stitchTiles`, CSS `filter`, Optimizing canvas, `drawImage`, `OffscreenCanvas`, `OffscreenCanvasRenderingContext2D`, `devicePixelRatio`, `devicePixelContentBoxSize`, `requestAnimationFrame`, `matchMedia`, `prefers-reduced-motion` (URLs inline above)
- web.dev: Paul Lewis, "Simplify paint complexity" and "HiDPI canvas"; Thomas Steiner, "prefers-reduced-motion"; Surma, "devicePixelContentBox" (URLs inline above)
- Mozilla Bugzilla 1845890 — https://bugzilla.mozilla.org/show_bug.cgi?id=1845890
- Machado, Oliveira & Fernandes (2009), *IEEE TVCG* 15(6) — https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html
- DaltonLens CVD reviews — https://daltonlens.org/understanding-cvd-simulation/ , https://daltonlens.org/opensource-cvd-simulation/
- Okabe & Ito, *Color Universal Design* — https://jfly.uni-koeln.de/color/
- Paul Tol, colour schemes — https://sronpersonalpages.nl/~pault/
- Warhammer Community, base-rim debate (24 Mar 2025) — https://www.warhammer-community.com/en-gb/articles/rbhohtyd/the-big-debate-what-colour-should-you-paint-your-base-rims/
- Tate art terms: woodcut, linocut — https://www.tate.org.uk/art/art-terms/w/woodcut , https://www.tate.org.uk/art/art-terms/l/linocut
- RISD Museum, Nicholson *Golf* (13.1311) — https://risdmuseum.org/art-design/collection/golf-131311
- Maryland State Archives, *Charting the Chesapeake* — https://msa.maryland.gov/msa/educ/exhibits/charting/language.html
- USGS, topographic map collar — https://www.usgs.gov/media/images/example-information-bottom-topographic-map-collar

---

## Actionable Recommendations

### Supply Line (painted tabletop campaign map, 2D Canvas)
1. **Replace the team pair.** Swap green `#bce690` vs salmon `#ff9b80` (deutan ΔE00 6.6) for a blue/orange-family pair. Use sky blue `#56B4E9` vs vermilion `#D55E00` on the dark board, or `#0072B2` vs `#E69F00` on a lighter board. Keep the `*Dark`/`*Glow` variants derived from the new hues.
2. **Give every base and banner a dark ink keyline** (about `#1b1712`, ≥ 3.4:1 against all candidate team colours) so units clear 3:1 against mid-tone painted terrain (SC 1.4.11).
3. **Add a shape cue per team** (SC 1.4.1): round base with solid rim for the player, and an octagonal base, notched rim and swallowtail pennant for the enemy. Mention the shapes in the tutorial or help copy, not only the colours.
4. **Bake statics into one cache:** parchment frame and collar, painted terrain, the road, a 4- or 8-point compass rose in a corner, and the scale/legend in the collar. Use an `OffscreenCanvas` (fallback: a detached `<canvas>`) sized in device pixels to match `sizeCanvas`. Blit it with `setTransform(1,0,0,1,0,0)` and an integer `drawImage(cache, 0, 0)`, then draw units and effects on top.
5. **Invalidate the cache** in `renderer.resize` (already fed by `ResizeObserver`), on a re-armed `matchMedia('(resolution: Xdppx)')` change for DPR, and on a new seed if the terrain varies. Never invalidate it per frame.
6. **Gate ambient motion** (flags, water shimmer, drifting cloud shadows) on the existing `reducedMotion` flag. Under `reduce`, hold a static frame or use opacity-only change. Unit movement stays, because it is essential.
7. **Keep the per-frame cost low:** no `shadowBlur` (pre-bake soft shadows into the cache or into per-unit sprites cached at device resolution), integer blit coordinates, and `getContext('2d', { alpha: false })` on the main canvas if the frame is always opaque.

### Order Ledger (woodcut almanac, DOM + inline SVG)
1. **Use a three- or four-ink palette** in the Nicholson manner: a near-black key block, warm paper, and one or two flat tone colours per terrain. Define them as CSS custom properties so the 25 plots share them.
2. **Draw terrain as solid vector silhouettes plus `<pattern>` hatching.** Use `patternUnits="userSpaceOnUse"` and a single grain angle via `patternTransform`, defined once in a hidden `<svg><defs>` and referenced by `fill="url(#hatch-…)"`. Instance glyphs with `<use>` and colour them through inherited `fill`/`color`.
3. **Make edges rough through jittered path data at authoring time,** not a runtime `feDisplacementMap` on each plot. If a filter is used at all, apply it once to static art that never changes state, with `numOctaves` ≤ 2.
4. **Put paper grain on one shared background layer** behind the grid (a single `feTurbulence type="fractalNoise" stitchTiles="stitch"` rect, or a pre-rasterised tile), never per button.
5. **Keep the terrain-shape distinction** that `clip-path` silhouettes already provide, and add a hatching-density difference. Plot state (ordered, harvested, blocked) must be readable without colour (SC 1.4.1), for example through an ink stamp, a corner mark or a text label.
6. **Keep reduced-motion handling in CSS** by moving ambient keyframes inside `@media (prefers-reduced-motion: no-preference)` (web.dev's "explicitly OK" pattern). The existing `harvest-pop` override is fine, but never animate an element that carries an SVG filter.
7. **Check contrast** for the ink against paper (expect far above 4.5:1) and for focus outlines against the new paper tone (SC 1.4.11, 3:1). The current `#283a8e` focus outline should be rechecked against the final paper colour.
