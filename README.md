# WallFit

See a picture frame at its real size on a photo of your own wall, including photos taken from one side.

WallFit is a web page and an embeddable widget. It is for people choosing a print, poster, frame or mirror who want to know which size suits their wall, and for shops that want fewer wrong-size orders. You add a photo, mark one object whose size you know, and the frame is drawn at the right size and angle. The photo stays in your browser.

- **Try it:** [open the page](https://ragnar-lothbrok.github.io/wallfit/) and choose "Try the sample room", or add a photo of your own.
- **For shops:** see the [sample product page](https://ragnar-lothbrok.github.io/wallfit/shop.html) that uses the widget.
- **Documentation:** the pages in [`docs/`](docs/) give an overview, the widget reference and the geometry reference. They are built into the site under `/docs/`.
- **Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md).

![A framed print and its measurements drawn on the sample room](docs/preview.jpg)

## Features

- **Camera angle corrected.** Mark four corners of a door, a picture or a sheet of paper. That gives both the scale and the angle of the wall.
- **A plain range with every size**, such as "24 in wide, give or take 1 in". It grows as the frame moves away from what you marked.
- **Warnings for poor marks:** corners nearly in a line, an object that is too small in the photo, or width and height that look swapped.
- **Several frames at once**, with the gaps between them and their height above a floor or sofa line.
- **Sizes in inches or centimetres**, preset or typed, with four frame finishes, an optional mat and your own artwork.
- **Compare up to four sizes** side by side, and save the picture with the sizes written on it. Saved pictures carry no location or camera details.
- **Touch, mouse and keyboard.** Handles have a magnifier, and everything that drags also moves with arrow keys and on-screen buttons.
- **A shop widget** in one script, which tells your page which size was chosen.
- **The geometry as its own module**, with no page code and no dependencies.
- **No server.** Nothing is uploaded, there is no account and no tracking.

## How it works

1. **Photo.** Add a photo of the wall. It must show one flat thing on that wall with a known size, such as a door, a large picture or a sheet of A4 paper.
2. **Scale.** Drag four handles onto the corners of that object and enter its size. This gives both the scale and the camera angle. If the photo was taken square to the wall, you can mark two points a known distance apart instead.
3. **Frames.** Pick a size, artwork, frame and mat, then drag the frame along the wall. Add more frames to see the gaps between them. Mark the floor or the top of the sofa to see how high they hang.
4. **Compare.** See up to four sizes side by side and save the preview as a picture with the sizes written on it.

Handles and frames also move with the arrow keys (hold Shift for bigger steps) and with on-screen buttons.

## Add it to a shop

Get `wallfit.js` from the [latest release](https://github.com/ragnar-lothbrok/wallfit/releases/latest), or build it. Building needs Node 22.18 or later:

```sh
git clone https://github.com/ragnar-lothbrok/wallfit.git
cd wallfit
npm ci
npm run build
```

This writes `dist/wallfit.js`. Copy that one file to your own site. It has no dependencies and keeps its styles apart from yours.

Then add a button and the script to your product page:

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">

<button type="button" id="try">See it on your wall</button>

<script src="wallfit.js"></script>
<script>
  document.querySelector('#try').addEventListener('click', () => {
    WallFit.open({
      artwork: 'art/hills.svg',
      sizes: ['12x18 in', { id: 'sku-2436', width: 24, height: 36, unit: 'in' }],
      onSelect: (choice) => console.log(choice),
    })
  })
</script>
```

To try exactly this, save it as `dist/try.html` after the build, run `node scripts/serve.ts` and open http://127.0.0.1:4173/try.html. The build puts the sample artwork in `dist/art`. Building again clears `dist`.

### Options

All of them are optional.

| Option | Default | Meaning |
|---|---|---|
| `artwork` | none | Address of the artwork image. Without it, a plain panel is shown |
| `sizes` | none | List of `'24x36 in'`, `'50x70 cm'`, `'A3'` or `{ id, label, width, height, unit }`. Without it, people can type any size and add their own artwork, but there is no choose button |
| `onSelect(choice)` | none | Called when the customer presses the choose button. **Needs `sizes`**: without them it is never called |
| `onClose()` | none | Called when the window closes, also after a choice. `open` only |
| `units` | unit of the first size, or `'in'` | `'in'` or `'cm'`, for measurements on screen and for sizes that do not name a unit |
| `sizeIs` | `'print'` | `'print'` if sizes describe the print, `'outside'` if they describe the outside of the frame |
| `frameStyle` | `'black'` | First style shown: `'black'`, `'white'`, `'oak'`, `'walnut'` or `'none'` |
| `frameStyles` | all five | List of styles on offer. Include `frameStyle` in it |
| `frameEdgeMm` | `20` | Width of the visible frame edge, in millimetres |
| `matMm` | `0` | Width of the mat, in millimetres |
| `title` | `'See it on your wall'` | Heading of the window. `open` only |
| `chooseLabel` | `'Choose this size'` | Text of the choose button |
| `artworks` | none | Artworks to pick from: `[{ url, name }]`. The picker only appears when `sizes` is left out |
| `sampleRoom` | none | Adds a "Try the sample room" button. See below |

`sampleRoom` is a photo with the marks already placed:

```js
sampleRoom: {
  url: 'sample-room.png',
  width: 82, height: 204, unit: 'cm', // real size of the marked object, here a door
  corners: [ // where its corners are, in pixels from the top left of the photo
    { x: 43, y: 302 },  // top left
    { x: 365, y: 327 }, // top right
    { x: 383, y: 980 }, // bottom right
    { x: 77, y: 1035 }, // bottom left
  ],
}
```

Keep this photo to 2000 pixels or less on its long side. Larger photos are reduced first, and the corners would no longer match.

### What `onSelect` gets

This is the result for `'12x18 in'` with a landscape artwork:

```js
{
  size: { id: '12x18 in', label: '18 × 12 in', width: 18, height: 12, unit: 'in' },
  frameStyle: 'black',
  outerMm: { width: 497.2, height: 344.8 }, // outside of the frame
  matMm: 0,
  widthPlusMinusMm: 4.9, // how far off the drawn width could be; depends on the marks
}
```

**Sizes can come back turned.** WallFit turns each size to match the artwork, so 12 × 18 becomes 18 × 12 here. `size.width`, `size.height`, `outerMm` and the automatic label are all as hung on the wall. `size.id` never changes, so use it to find the product. A size written as text has that text as its id. `widthPlusMinusMm` describes the preview, not the product.

### What `open` and `mount` return

- `WallFit.open(options)` shows a window over the page and returns `{ view, close }`. `close()` closes it. It also closes when a size is chosen.
- `WallFit.mount(element, options)` puts WallFit inside an element, given as the element or a CSS selector, and returns the `view`. It stays open after a choice.

The `view` has:

- `getState()`: the current step, marks and frames.
- `openPhoto(file)`: opens a photo from a `File` or `Blob`.
- `exportImage('preview')` or `exportImage('comparison')`: a promise of the saved picture as a JPEG `Blob`. Use it once a frame has been placed. For the comparison, open the Compare step first.
- `destroy()`: removes it from the page.

**Artwork on another domain.** Browsers do not let a page save a picture that includes an image from another site, unless that site allows it. The preview still works and the customer is told why saving does not. To allow saving, serve the image with an `Access-Control-Allow-Origin` header.

If your site has a content security policy, allow `blob:` in `img-src` and inline styles.

## Accuracy

The maths is exact when the corners are exact. In practice the error comes from how well the corners are placed, and it grows with distance from the object you marked.

`npm run e2e` draws a room with a known camera, adds it to the page in Chrome, drags the corners and a 24 × 36 in frame into place with the mouse, and measures the picture that comes out against the true position. Results on 2000 × 1500 photos:

| Marked | Camera turned | Worst corner mark | Width off by | Height off by |
|---|---|---|---|---|
| Door, 82 × 204 cm | 4° | 1.3 px | 0.32 in | 0.22 in |
| Door | 25° | 1.4 px | 0.07 in | 0.07 in |
| Door | 40° | 1.6 px | 0.20 in | 0.12 in |
| A4 sheet | 4° | 0.2 px | 0.25 in | 0.27 in |
| A4 sheet | 25° | 0.2 px | 0.26 in | 0.18 in |
| A4 sheet | 40° | 0.2 px | 0.38 in | 0.53 in |

The A4 marks were placed while zoomed in on crisp drawn edges, which is better than most people will manage on a real photo. With random slips of about one pixel, the sheet does much worse than the door. `npm run slips` works this out from the geometry alone, without the page: it moves each corner at random (1 pixel standard deviation, left or right and up or down) 20,000 times and measures the frame's width each time. Camera turned 25°:

| Marked | Size in the photo | Width: half within | Width: 95 in 100 within |
|---|---|---|---|
| Door | 417 × 939 px | 0.2 in | 0.7 in |
| A4 sheet | 68 × 110 px | 2.2 in | 6.6 in |

So mark something large if you can. With a sheet of paper, stand close and hang the frame near it.

**The range on screen.** WallFit nudges each mark by about a pixel in every direction, measures again, combines the changes and doubles them. In the tests, 94 to 95 in 100 simulated tries fall inside that range. It covers corner placement only.

## Limits

- Everything must be on one flat wall: the object you mark and the frame. A sofa or shelf that stands out from the wall cannot be measured this way.
- Lens distortion is not corrected. Avoid wide-angle (0.5x) photos. The range does not include this.
- A wrong measurement makes every size wrong by the same share. WallFit warns if width and height look swapped, but cannot spot a small mistake.
- Two-point mode is only right for photos taken square to the wall. The range does not include the camera angle.
- Frames are drawn on top of the photo, so they cover anything in front of the wall. Room light is not matched.
- Photos are reduced to 2000 pixels on the long side.
- The checks above use drawn rooms. It has not been tested against a tape measure on real walls.
- Automated checks run in Chrome only. Firefox, Safari and screen readers have not been tested.

## Use the geometry on its own

`src/geometry.ts` and `src/units.ts` have no page code and no dependencies. The build also writes them as `dist/wallfit-geometry.js`, and each release has that file.

```js
import { calibrateQuad, project } from './wallfit-geometry.js'

const wall = calibrateQuad(corners, 210, 297) // photo pixels, then millimetres
project(wall.toWall, { x: 900, y: 420 })      // where that pixel is on the wall
```

Every function is listed in [`docs/geometry.html`](docs/geometry.html).

## Run it yourself

You need:

- Node 22.18 or later (the scripts and tests are TypeScript that Node runs directly)
- Google Chrome, only for the browser check (`npm run e2e`)

```sh
git clone https://github.com/ragnar-lothbrok/wallfit.git
cd wallfit
npm ci
npm run dev
```

`npm run dev` builds into `dist/` and serves it at http://127.0.0.1:4173. The documentation pages are at http://127.0.0.1:4173/docs/. To use another port, run `npm run build` and then `node scripts/serve.ts 4180`.

There is nothing to configure: no environment variables, no keys and no database. The shop widget is set up through the [options](#options) you pass to it.

## Tests

```sh
npm run typecheck  # TypeScript, no output files
npm test           # geometry, units, and documentation against the code
npm run e2e        # builds, then runs the page in Chrome
npm run slips      # prints the second accuracy table
```

- `npm test` has 29 tests. They cover the mapping on known views with exact answers, unit conversion, bad and nearly bad corners, the error range, and whether the documentation lists every option and function in the code.
- `npm run e2e` runs seven checks in Chrome: measured accuracy on drawn rooms, touch dragging at phone width, keyboard and move buttons, photo rotation and metadata, the widget, artwork from another site, and the README example and documentation pages. `node test/e2e.ts accuracy` or `node test/e2e.ts page` runs half of them, after a build.
- The same commands run on every push in GitHub Actions, which then publishes `dist/` to GitHub Pages.

## Project layout

| Path | What is in it |
|---|---|
| `src/geometry.ts`, `src/units.ts` | The measuring maths and unit handling. No page code |
| `src/widget.ts`, `src/draw.ts`, `src/style.ts` | The steps, the drawing on the photo, and the styles |
| `src/index.ts` | `WallFit.open` and `WallFit.mount` |
| `site/` | The page, the sample shop page and the sample artworks |
| `docs/` | Documentation pages (plain HTML, no build step) and the README picture |
| `scripts/build.ts`, `scripts/serve.ts` | Build into `dist/`, and a small local server |
| `scripts/room.ts` | Draws the sample room, and the test rooms with a known camera |
| `scripts/slips.ts`, `scripts/preview.ts` | The slip table, and the README picture |
| `test/` | Unit tests (`*.test.ts`) and the browser check (`e2e.ts`) |

## Sample material

The sample room and the three artworks are drawn in code. The shop page is made up and sells nothing. No photographs, real products or real customer data are used, and the accuracy figures come from drawn rooms, not from real walls.

## Licence

[MIT](LICENSE)
