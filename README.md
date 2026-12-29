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
- **A second-object check.** Mark another length you know on the same wall and see whether the scale holds there. This catches a wrong measurement, a slipped corner, or a lens that bends the picture.
- **Gallery wall layouts.** Set several frames out as a row, a grid or steps with the gap you choose. While you drag, frames snap to that gap and line up with their neighbours.
- **A hanging guide.** A sheet that says where each nail goes: height above the floor line, distance from the first nail, and distance from the object you marked.
- **Undo and redo** for marks, sizes, frames and lines, with buttons or Ctrl+Z.
- **Compare up to four sizes** side by side, and save the picture with the sizes written on it. Saved pictures carry no location or camera details.
- **Touch, mouse and keyboard.** Handles have a magnifier, and everything that drags also moves with arrow keys and on-screen buttons.
- **A shop widget** in one script, which tells your page which size was chosen.
- **The geometry as its own module**, with no page code and no dependencies.
- **No server.** Nothing is uploaded, there is no account and no tracking.

## How it works

1. **Photo.** Add a photo of the wall. It must show one flat thing on that wall with a known size, such as a door, a large picture or a sheet of A4 paper.
2. **Scale.** Drag four handles onto the corners of that object and enter its size. This gives both the scale and the camera angle. If the photo was taken square to the wall, you can mark two points a known distance apart instead. To test the result, choose "Check with a second object", drag C1 and C2 to the ends of another length you know, and enter it.
3. **Frames.** Pick a size, artwork, frame and mat, then drag the frame along the wall. Add more frames to see the gaps between them, or press Row, Grid or Steps to set them out with an even gap. Mark the floor or the top of the sofa to see how high they hang.
4. **Compare.** See up to four sizes side by side and save the preview as a picture with the sizes written on it. The hanging guide is on this step too: enter how far the hanger sits below the top of your frame, then read or save where the nails go.

Handles and frames also move with the arrow keys (hold Shift for bigger steps) and with on-screen buttons. Undo and Redo sit under the photo. Ctrl+Z and Ctrl+Shift+Z (Cmd on a Mac) do the same. A run of arrow presses or typed digits is undone as one step. Opening another photo starts again with nothing to undo.

## Architecture and design

WallFit has no server and no database. Everything the customer does happens in their browser. The only network traffic is the browser loading the page, the script and the artwork image.

### Architecture diagram

```mermaid
flowchart TD
  subgraph repo["Repository"]
    src["src: geometry, units, history, widget, draw, style, index"]
    site["site: page, sample shop page, sample artworks"]
    docs["docs: documentation pages"]
    build["scripts/build.ts"]
    room["scripts/room.ts"]
    tests["test: unit tests and browser check"]
  end
  subgraph out["dist, the build output"]
    bundle["wallfit.js"]
    geo["wallfit-geometry.js"]
    pages["index.html, shop.html, docs, sample-room.png"]
  end
  actions["GitHub Actions"]
  ghpages["GitHub Pages"]
  shop["A shop's own website"]
  subgraph browser["Customer's browser. The photo, the marks and the saved pictures stay here"]
    photo["Photo chosen from the device"]
    view["WallFitView: the four steps"]
    maths["Geometry and units"]
    history["History: undo and redo, in memory"]
    canvas["Canvas drawing"]
    saved["Saved JPEG pictures"]
    host["Host page callback: onSelect"]
  end
  src --> build
  site --> build
  docs --> build
  room --> build
  build --> bundle
  build --> geo
  build --> pages
  tests -->|"run against"| out
  actions -->|"type check, tests, build"| out
  actions -->|"publish dist"| ghpages
  ghpages -->|"page and script"| view
  shop -->|"its own copy of wallfit.js, and the artwork image"| view
  photo --> view
  view --> maths
  view --> history
  view --> canvas
  canvas --> saved
  view -->|"chosen size only"| host
```

- **Geometry and units** (`src/geometry.ts`, `src/units.ts`): the mapping between photo pixels and wall millimetres, the checks on the marks, the range on every measurement, layouts, snapping, nail points, and size parsing and formatting. No page code.
- **History** (`src/history.ts`): undo and redo over saved states. No page code.
- **WallFitView** (`src/widget.ts`): the four steps (Photo, Scale, Frames, Compare), the panel, pointer and keyboard handling, the hanging guide and the saved pictures. Styles are in `src/style.ts`.
- **Canvas drawing** (`src/draw.ts`): frames in perspective, measurement lines, labels and the wall grid.
- **Entry point** (`src/index.ts`): `WallFit.mount`, which puts a view in an element, and `WallFit.open`, which shows it in a window over the page.
- **The page and the sample shop** (`site/`): `index.html` with `page.js` mounts the full tool. `shop.html` with `shop.js` is a made-up product page that opens the widget. The sample artworks are in `site/art/`.
- **Documentation pages** (`docs/`): plain HTML, copied into the build as they are.
- **Build** (`scripts/build.ts`): bundles `src/index.ts` into `dist/wallfit.js` and the geometry into `dist/wallfit-geometry.js`, copies `site/` and `docs/`, and draws the sample room with `scripts/room.ts`.
- **Local server** (`scripts/serve.ts`): serves `dist/` on this machine for development and for the browser check. It is not part of the product.
- **Tests** (`test/`): unit tests for the modules without page code, a test that the documentation matches the code, and a browser check in Chrome.
- **GitHub Actions** (`.github/workflows/ci.yml`): runs the type check, the tests and the build on every push, then publishes `dist/` to GitHub Pages.
- **GitHub Pages**: hosts the static files. It receives nothing from the customer.
- **A shop's own website**: outside this project. It hosts its own copy of `wallfit.js` and its artwork images, and is told which size was chosen.

### Main flows

A customer finds out what size a frame is on their wall:

```mermaid
sequenceDiagram
  actor Customer
  participant View as WallFitView
  participant Geometry
  participant History
  participant Canvas
  Customer->>View: Add a photo
  View->>Canvas: Draw the photo, at most 2000 pixels on the long side
  Customer->>View: Drag four handles to the corners and enter the size
  View->>Geometry: checkMarks
  Geometry-->>View: Problems with the marks, if any
  View->>Geometry: calibrate
  Geometry-->>View: Mapping between photo and wall
  View->>History: commit the change
  Customer->>View: Pick a size and drag the frame
  View->>Geometry: project the frame corners, estimate the range
  Geometry-->>View: Corners in the photo, size with its range
  View->>Canvas: Draw the frame and the measurements
  Customer->>View: Save the preview
  View->>Canvas: Draw the picture with the sizes written on it
  Canvas-->>Customer: JPEG download, with no details from the photo file
```

A shop's page opens the widget and is told the chosen size:

```mermaid
sequenceDiagram
  actor Customer
  participant Shop as Shop page
  participant Entry as WallFit.open
  participant View as WallFitView
  Customer->>Shop: Press "See it on your wall"
  Shop->>Entry: open with artwork, sizes and onSelect
  Entry->>View: Create the view inside a dialog
  View->>Shop: Request the artwork image
  Shop-->>View: Artwork image
  Customer->>View: Add a photo, mark the scale, place the frame
  Customer->>View: Press "Choose this size"
  View->>Entry: Selection
  Entry->>Entry: Close the dialog
  Entry->>Shop: onSelect with the selection
  Entry->>Shop: onClose
  Note over Customer,Shop: The photo is never sent to the shop
```

### Data model

There is no database. These are the main structures the code works with:

```mermaid
classDiagram
  class Options {
    artwork
    sizes
    units
    sizeIs
    frameStyle
    frameStyles
    frameEdgeMm
    matMm
    title
    chooseLabel
    sampleRoom
    artworks
    onSelect
    onClose
  }
  class SampleRoom {
    url
    corners
    width
    height
    unit
  }
  class Size {
    id
    label
    width
    height
    unit
  }
  class WallFitView {
    step
    photo
    marks
    mode
    ref
    length
    line
    lineKind
    level
    frames
    check
    gapMm
    dropMm
    unit
    getState()
    getGuide()
    undo()
    redo()
    openPhoto()
    drawExport()
    exportImage()
    destroy()
  }
  class Frame {
    size
    cx
    cy
    style
    mat
    edge
    art
  }
  class Pt {
    x
    y
  }
  class Calibration {
    toImage
    toWall
  }
  class Issue {
    code
    level
    message
  }
  class Estimate {
    value
    plusMinus
  }
  class LengthCheck {
    measured
    difference
    plusMinus
    within
  }
  class Box {
    cx
    cy
    width
    height
  }
  class Selection {
    size
    frameStyle
    outerMm
    matMm
    widthPlusMinusMm
  }
  class History {
    commit()
    undo()
    redo()
    reset()
    rebase()
  }
  Options "1" --> "0..1" SampleRoom : sampleRoom
  Options "1" --> "*" Size : sizes, once parsed
  WallFitView "1" --> "1" Options : set up by
  WallFitView "1" --> "*" Frame : frames
  WallFitView "1" --> "2..4" Pt : marks
  WallFitView "1" --> "1" History : undo and redo
  WallFitView ..> Calibration : worked out from the marks
  WallFitView ..> Issue : from checkMarks
  WallFitView ..> LengthCheck : from the second-object check
  WallFitView ..> Selection : passed to onSelect
  Frame "1" --> "1" Size : size
  Frame ..> Box : its place on the wall
  Frame ..> Estimate : size with its range
  Selection "1" --> "1" Size : size
```

Where state is kept:

- **Memory only.** The photo, the marks, the frames, the lines and the undo history live in one `WallFitView` object. Closing or reloading the page clears them.
- **Not used:** localStorage, cookies, IndexedDB, the URL and any server.
- **Undo history** is a list of text snapshots of the marks, sizes, frames and lines, kept in memory, at most 100 per photo.
- **Worked out each time, never stored:** the calibration, the problems with the marks, every range and the hanging guide. They are computed again from the marks whenever they are needed.

Units and coordinates:

- Photo points are in pixels, x to the right and y down.
- Wall points are in millimetres, measured from the top left corner of the marked object.
- A frame's centre (`cx`, `cy`), mat and edge are in wall millimetres. A `Size` keeps the unit it was given in.

Files read and written:

| File | Direction | Format |
|---|---|---|
| The customer's photo | Read in the browser | Any image the browser can open. It is redrawn on a canvas, which honours the photo's rotation |
| Artwork | Read in the browser | Any image address or image file |
| Saved preview, comparison and hanging guide | Written as downloads | JPEG made from a canvas, so nothing from the photo file is carried over |
| `dist/wallfit.js` | Written by the build | One script that defines the global `WallFit` |
| `dist/wallfit-geometry.js` | Written by the build | A standard JavaScript module |
| `dist/sample-room.png` | Written by the build | PNG drawn in code by `scripts/room.ts` |

### Design decisions

- **No server.** The photo shows the inside of someone's home, so it is read and drawn in the browser and never sent anywhere.
- **Four corners instead of one known length.** Four corners of a known rectangle give the camera angle as well as the scale, so photos taken from one side still measure correctly. Two-point mode is kept for photos taken square to the wall.
- **A range with every number.** The answer depends on how well the marks are placed, so each mark is nudged by about a pixel, the measurement is taken again, and the spread is shown in plain words.
- **Geometry apart from the page.** `src/geometry.ts`, `src/units.ts` and `src/history.ts` use no browser features, so they can be tested with exact answers and used in other tools.
- **Frames are stored in wall millimetres.** A frame keeps its real size and place when the marks are adjusted, and the gaps, heights and hanging guide come straight from those numbers.
- **The widget lives in a shadow root.** A shop's styles cannot break it, and its styles cannot leak into the shop's page.
- **No runtime dependencies.** A shop copies one file. The only tools needed are for building and testing.
- **Saved pictures are redrawn on a canvas.** That removes location and camera details from the photo. The cost is that artwork from a site that does not allow copies cannot be saved, and the customer is told why.
- **Undo saves whole snapshots.** The state is small, so saving all of it after each change is simpler and safer than recording each kind of change.
- **Checked against a drawn room.** A room drawn in code with a known camera gives a true answer to compare with, which a real photo cannot.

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

- `getState()`: the current step, marks, frames, the result of the second-object check, and whether there is anything to undo or redo.
- `undo()` and `redo()`: the same as the buttons. Each returns `false` when there is nothing to do.
- `getGuide()`: the hanging guide as numbers in millimetres, or `null` before a frame is placed.
- `openPhoto(file)`: opens a photo from a `File` or `Blob`.
- `exportImage('preview')`, `exportImage('comparison')` or `exportImage('guide')`: a promise of the saved picture as a JPEG `Blob`. Use it once a frame has been placed. For the comparison, open the Compare step first. The guide has no artwork in it, so it can be saved even when the artwork comes from a site that does not allow copies.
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
- The second-object check tests one spot. Agreement there does not prove the whole wall is right, and it does not correct anything.
- The hanging guide is an estimate from a photo. It gives the middle of the top edge of each frame, lowered by the hanger distance you enter. Check with a tape measure and a level before drilling.
- Layouts set out the frames you have. They do not choose sizes or check that the arrangement suits the room.
- Undo lasts until the page is closed or reloaded. Nothing is stored on the device, so a reload starts again.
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

- `npm test` has 41 tests. They cover the mapping on known views with exact answers, unit conversion, bad and nearly bad corners, the error range, the second-object check, layouts and snapping, nail points, undo and redo, and whether the documentation lists every option and function in the code.
- `npm run e2e` runs eight checks in Chrome: measured accuracy on drawn rooms, touch dragging at phone width, keyboard and move buttons, photo rotation and metadata, the widget, artwork from another site, the README example and documentation pages, and one that goes through undo, the second-object check, layouts, snapping and the hanging guide and compares the guide with the true wall. `node test/e2e.ts accuracy` or `node test/e2e.ts page` runs half of them, after a build.
- The same commands run on every push in GitHub Actions, which then publishes `dist/` to GitHub Pages.

## Project layout

| Path | What is in it |
|---|---|
| `src/geometry.ts`, `src/units.ts` | The measuring maths and unit handling. No page code |
| `src/widget.ts`, `src/draw.ts`, `src/style.ts` | The steps, the drawing on the photo, and the styles |
| `src/history.ts` | Undo and redo. No page code |
| `src/index.ts` | `WallFit.open` and `WallFit.mount` |
| `site/` | The page, the sample shop page and the sample artworks |
| `docs/` | Documentation pages (plain HTML, no build step) and the README picture |
| `scripts/build.ts`, `scripts/serve.ts` | Build into `dist/`, and a small local server |
| `scripts/room.ts` | Draws the sample room, and the test rooms with a known camera |
| `scripts/slips.ts`, `scripts/preview.ts` | The slip table, and the README picture |
| `test/` | Unit tests (`*.test.ts`) and the browser check (`e2e.ts`) |

## Sample material

The sample room and the three artworks are drawn in code. The shop page is made up and sells nothing. No photographs, real products or real customer data are used, and the accuracy figures come from drawn rooms, not from real walls.

## Decisions made for the owner to confirm

These were chosen on the cautious side while building the second-object check, layouts, hanging guide and undo. Each is one value or one line to change.

| Decision | Chosen | Where to change it |
|---|---|---|
| Keeping work after a reload | Not built. It would store the photo or marks on the customer's device, and the page says today that nothing is stored or sent. Undo works within one visit only | A new feature, with new wording for the privacy note |
| Other languages | Not built. The wording needs a native speaker's review first | A new feature |
| Default gap between frames | 2 in, or 5 cm when the page is in centimetres | `gapMm` in `src/widget.ts` |
| Snapping while dragging | On, with a tick box to turn it off. It pulls a frame to the gap or into line when it is within about eight screen pixels. Arrow keys never snap | `snap` in `src/widget.ts` |
| Layouts from a single frame | Row and Steps make three copies, Grid makes four | `arrangeFrames` in `src/widget.ts` |
| Rise of each step in the Steps layout | 0.4 of the height of the lowest frame, climbing to the right | `arrange` in `src/geometry.ts` |
| Hanger distance in the hanging guide | Starts at 0, so the guide gives the top edge and tells the customer to lower the nail. No typical value is assumed | `dropMm` in `src/widget.ts` |
| Where the hanging guide measures from | Floor or sofa line when one is marked, then the first nail, then the top left corner of the marked object | `guideLines` in `src/widget.ts` |
| When the second-object check warns | When the difference is larger than the range hand placement allows (about 95 in 100) | `checkLength` in `src/geometry.ts` |
| Steps kept for undo | 100 per photo. Arrow presses or typed digits less than 1.5 seconds apart count as one step | `src/history.ts` |
| Undoing the choice of frame, the measurement tick box and the compare ticks | Not steps to undo, because they change the view and not the work | `snapshot` in `src/widget.ts` |
| Version number | Left at 0.1.1. These features would normally make it 0.2.0 at the next release | `package.json` |

## Licence

[MIT](LICENSE)
