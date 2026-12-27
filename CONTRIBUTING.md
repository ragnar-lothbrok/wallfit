# Contributing to WallFit

Thanks for helping. WallFit is open source under the [MIT licence](LICENSE), and changes from anyone are welcome. By sending a change you agree that it is released under the same licence.

## What you need

- Node 22.18 or later
- Google Chrome, for the browser check
- Git

There are no accounts, keys or services to set up.

## Set up

```sh
git clone https://github.com/ragnar-lothbrok/wallfit.git
cd wallfit
npm ci
npm run dev
```

Then open http://127.0.0.1:4173 and choose "Try the sample room".

## Run the tests

```sh
npm run typecheck  # TypeScript
npm test           # geometry, units, and documentation against the code
npm run e2e        # builds, then runs the page in Chrome
```

`npm run e2e` prints a table of measured accuracy. If your change touches the geometry or the drawing, compare that table before and after. After a build, `node test/e2e.ts accuracy` and `node test/e2e.ts page` each run half of the browser check.

All three commands run on every push and pull request.

## Where things are

- `src/geometry.ts` and `src/units.ts`: the maths. No page code, no browser APIs.
- `src/widget.ts`, `src/draw.ts`, `src/style.ts`: the page and widget.
- `src/history.ts`: undo and redo, with no page code.
- `site/`: the hosted page and the sample shop page.
- `docs/`: documentation pages in plain HTML.
- `scripts/room.ts`: draws rooms with a known camera, for the sample and the tests.
- `test/`: unit tests and the browser check.

The README has a fuller table.

## Conventions

- **TypeScript that Node can run directly.** No enums, namespaces or parameter properties. Import with the `.ts` ending.
- **No runtime dependencies.** The widget is one file that a shop can host anywhere.
- **Keep the geometry apart.** Nothing in `src/geometry.ts` or `src/units.ts` may touch the page.
- **Be honest about accuracy.** Any number shown to a customer needs a range, and any new measurement needs a test against a known answer.
- **Plain words** in the page, the documentation and error messages. Say what happened and what to do.
- **Everything that drags** also needs arrow keys and a button.
- **Nothing leaves the browser.** Do not add network requests, analytics, fonts or scripts from other sites. The browser check fails if the page contacts another host.
- **Documentation moves with the code.** A new option, returned field or exported function must be added to `README.md` and the pages in `docs/`. `npm test` fails if they drift apart.
- **Commit messages** are one short sentence in plain words that says what changed, such as "Keep marks when switching modes".

## Propose a change

1. For anything larger than a small fix, open an issue first and say what you want to change and why.
2. Make a branch from `main`.
3. Make the change, with tests. A bug fix should come with a test that fails without it.
4. Run the three test commands above.
5. Open a pull request. Say what changed, how you tested it, and include a screenshot at phone width if the page looks different.

A reviewer checks that:

- the tests pass, and new behaviour has a test
- the accuracy table has not got worse
- the page still works at 375 pixels wide, by touch and by keyboard
- there are no new dependencies or outside requests
- the wording is plain and the documentation is up to date

## Sample data only

- Use rooms and artworks drawn in code, as `scripts/room.ts` and `site/art/` do. Do not add photographs of real homes or images you do not own.
- Never commit real personal data, secrets, keys, tokens or `.env` files.
- Do not attach a real customer's photo to an issue. If you need to show a problem, redraw it with `scripts/room.ts` or describe the camera angle and sizes.

## Report a problem

Open an issue with the browser and device, what you marked and its size, what you expected and what you saw. For a wrong size, the real measurement from a tape measure helps most.
