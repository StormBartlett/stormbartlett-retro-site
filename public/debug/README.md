# /debug

`/debug` is the normal site with two more apps on every computer: **Blog** and **Continuous UI**. The normal site does not show or load them.

- `continuous-ui/`: the interface by Sun Chuánqí ([source](https://github.com/chuanqisun/code/tree/800dc8c/continuous-ui), MIT, see `LICENSE`). It behaves as the original. The only changes: sizes and labels moved to `js/data.js` (`SPACE`, `LOOK`, `HOME_ID`), two switches there that are off (`sticky`, `scrolls`), and `main.js` exports its `state`.
- `blog/`: the same engine with other content. An import map in `index.html` swaps `data.js` and `cards.js`. The text is in `posts.js`; a link is `[[id]]` or `[[id|words]]`, and the lines, backlinks and quotes follow from the links. `boot.js` gives it the look of the year, and in 2029 sends the places of the cards to `src/app/glassDesk.ts`, which draws them as glass.

Both also open alone: `/debug/blog/index.html` and `/debug/continuous-ui/index.html`. Hand control loads MediaPipe from a CDN, and only after a press on its button.
