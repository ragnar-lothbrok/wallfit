# WallFit

See a picture frame at its real size on a photo of your own wall, including photos taken from one side.

**[Open the page](https://ragnar-lothbrok.github.io/wallfit/)** and choose "Try the sample room", or add a photo of your own. The photo stays in your browser. There is also a [sample product page](https://ragnar-lothbrok.github.io/wallfit/shop.html) that uses the widget.

![A framed print and its measurements drawn on the sample room](docs/preview.jpg)

## How it works

1. **Photo.** Add a photo of the wall. It must show one flat thing on that wall with a known size, such as a door, a large picture or a sheet of A4 paper.
2. **Scale.** Drag four handles onto the corners of that object and enter its size. This gives both the scale and the camera angle. If the photo was taken square to the wall, you can mark two points a known distance apart instead.
3. **Frames.** Pick a size, artwork, frame and mat, then drag the frame along the wall. Add more frames to see the gaps between them. Mark the floor or the top of the sofa to see how high they hang.
4. **Compare.** See up to four sizes side by side and save the preview as a picture with the sizes written on it.

Handles and frames also move with the arrow keys (hold Shift for bigger steps) and with on-screen buttons.

## Add it to a shop

```html
<script src="wallfit.js"></script>
<script>
  document.querySelector('#try').addEventListener('click', () => {
    WallFit.open({
      artwork: '/images/hills.jpg',
      sizes: ['12x18 in', { id: 'sku-2436', width: 24, height: 36, unit: 'in' }],
      onSelect: (choice) => {
        console.log(choice.size.id, choice.outerMm, choice.widthPlusMinusMm)
      },
    })
  })
</script>
```

Build `wallfit.js` as below and host it yourself. It has no dependencies and keeps its styles apart from yours.

`WallFit.open(options)` shows a window over the page. `WallFit.mount(element, options)` puts it inside an element.

| Option | Meaning |
|---|---|
| `artwork` | Address of the artwork image |
| `sizes` | List of `'24x36 in'`, `'50x70 cm'`, `'A3'` or `{ id, label, width, height, unit }`. Leave out to let people type any size |
| `units` | `'in'` or `'cm'` |
| `sizeIs` | `'print'` (default) if sizes describe the print, `'outside'` if they describe the outside of the frame |
| `frameStyle`, `frameStyles` | First style, and the styles on offer: `'black'`, `'white'`, `'oak'`, `'walnut'`, `'none'` |
| `frameEdgeMm`, `matMm` | Width of the frame edge (20) and mat (0), in millimetres |
| `title`, `chooseLabel` | Text for the window and the button |
| `sampleRoom` | A photo with marks already placed: `{ url, width, height, unit, corners }` |
| `onSelect(choice)` | Called with `{ size, frameStyle, outerMm, matMm, widthPlusMinusMm }` |
| `onClose()` | Called when the window closes |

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

The A4 marks were placed while zoomed in on crisp drawn edges, which is better than most people will manage on a real photo. With random slips of about one pixel, the sheet does much worse than the door. For the width of the same frame, camera turned 25°:

| Marked | Half of tries within | 95 in 100 tries within |
|---|---|---|
| Door | 0.2 in | 0.7 in |
| A4 sheet, 68 × 110 px in the photo | 2.2 in | 6.7 in |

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

`src/geometry.ts` and `src/units.ts` have no page code and no dependencies. The build also writes them as `dist/wallfit-geometry.js`.

```js
import { calibrateQuad, project } from './wallfit-geometry.js'

const wall = calibrateQuad(corners, 210, 297) // photo pixels, then millimetres
project(wall.toWall, { x: 900, y: 420 })      // where that pixel is on the wall
```

## Development

Needs Node 22.18 or later, and Chrome for the end-to-end check.

```sh
npm ci
npm run dev        # http://127.0.0.1:4173
npm test           # geometry and units
npm run e2e        # the page in Chrome
npm run typecheck
```

The sample room is drawn by `scripts/room.ts`. No photographs are used.

## Licence

MIT
