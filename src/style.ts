export const CSS = `
:host{all:initial;display:block;color-scheme:light}
*{box-sizing:border-box}
.wf{--ink:#1d2b28;--soft:#5b6864;--line:#d5dad6;--paper:#fff;--wash:#f1f4f1;--go:#0f6b5b;--warn:#8a4b00;--stop:#a3261d;
 font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--paper);display:grid;grid-template-columns:minmax(0,1fr);-webkit-text-size-adjust:100%}
.top{display:flex;align-items:center;gap:4px;border-bottom:1px solid var(--line);padding:0 8px;overflow-x:auto}
.top button.tab{flex:1 0 auto;border:0;background:none;padding:12px 8px;font:inherit;font-weight:600;color:var(--soft);border-bottom:3px solid transparent;border-radius:0;min-height:48px;cursor:pointer}
.tab[aria-current=step]{color:var(--go)!important;border-bottom-color:var(--go)!important}
.tab:disabled{opacity:.45;cursor:default}
.stage{position:sticky;top:0;z-index:2;background:#26302d;overflow:hidden;display:flex;justify-content:center;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.stage.still{position:relative}
.stage.zoomed{touch-action:none;cursor:grab}
.view{position:absolute;left:0;top:0;transform-origin:0 0}
.view canvas.photo,.view svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.view svg{overflow:visible;pointer-events:none}
polygon.hit{fill:transparent;pointer-events:all;cursor:move;touch-action:none;outline:none}
polygon.hit.sel{stroke:#fff;stroke-width:2;vector-effect:non-scaling-stroke;stroke-dasharray:6 5}
polygon.hit:focus-visible{stroke:#ffc53d;stroke-width:4;stroke-dasharray:none}
.mark{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:2px solid #fff;background:rgba(15,107,91,.82);color:#fff;font:600 13px/1 system-ui,sans-serif;padding:0;cursor:grab;touch-action:none;box-shadow:0 1px 4px rgba(0,0,0,.4)}
.mark.line{background:rgba(150,72,20,.88)}
.mark:focus-visible{outline:3px solid #ffc53d;outline-offset:2px}
.loupe{position:absolute;top:8px;width:124px;height:124px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.45);pointer-events:none;display:none;background:#26302d}
.zoom{position:absolute;left:0;right:0;bottom:0;height:52px;padding:4px 8px;display:flex;gap:6px;justify-content:flex-end;background:#26302d}
.zoom button{width:44px;height:44px;padding:0;font-size:20px;background:#fff}
.zoom .word{width:auto;padding:0 9px;font-size:14px;white-space:nowrap}
.zoom span{flex:1}
.panel{padding:16px;display:grid;gap:14px;align-content:start;min-width:0}
h2{font-size:20px;line-height:1.25;margin:0}
h3{font-size:16px;margin:4px 0 0}
p{margin:0}
.soft{color:var(--soft);font-size:15px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:end}
button,.file{font:inherit;font-weight:600;color:var(--ink);background:var(--paper);border:1px solid #9aa6a1;border-radius:8px;min-height:44px;padding:8px 14px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-align:center}
button:hover:not(:disabled),.file:hover{border-color:var(--ink)}
button.go,.file.go{background:var(--go);border-color:var(--go);color:#fff}
button.go:hover:not(:disabled),.file.go:hover{background:#0b5548}
button[aria-pressed=true]{background:#dcebe6;border-color:var(--go);color:#0a4a3f}
button:disabled{opacity:.5;cursor:default}
button:focus-visible,select:focus-visible,input:focus-visible,.file:focus-within,summary:focus-visible{outline:3px solid #c98700;outline-offset:2px}
.file input{position:absolute;width:1px;height:1px;opacity:0}
label.field{display:grid;gap:4px;font-size:14px;color:var(--soft);min-width:0}
input[type=number],select{font:inherit;color:var(--ink);min-height:44px;border:1px solid #9aa6a1;border-radius:8px;padding:6px 10px;background:#fff;max-width:100%}
input[type=number]{width:104px}
.check{display:flex;gap:10px;align-items:center;min-height:32px}
.check input{width:20px;height:20px;accent-color:var(--go);margin:0}
.note{border-left:4px solid var(--line);padding:8px 12px;background:var(--wash);font-size:15px}
.note.warn{border-color:#d98a1f;background:#fff5e4;color:#5e3500}
.note.stop{border-color:var(--stop);background:#fdeceb;color:#7a1a13}
.facts{margin:0;padding:0;list-style:none;font-size:15px;display:grid;gap:6px}
.facts b{font-weight:650}
.pad{display:inline-grid;grid-template-columns:repeat(4,44px);gap:6px}
.pad button{padding:0;font-size:18px}
.arts{display:flex;gap:8px;flex-wrap:wrap}
.arts button{width:64px;height:64px;padding:3px;overflow:hidden}
.arts img{max-width:100%;max-height:100%;display:block}
.tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.tiles button{padding:0;overflow:hidden;display:grid;align-content:start;text-align:left}
.tiles canvas{width:100%;display:block}
.tiles span{padding:8px 10px;font-size:15px}
summary{cursor:pointer;font-weight:600;min-height:32px}
details>*+*{margin-top:10px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
[hidden]{display:none!important}
.wf.wide{grid-template-columns:minmax(0,1fr) 380px;grid-template-rows:auto 1fr}
.wide .top{grid-column:1/-1}
.wide .panel{padding:20px;overflow:auto}
`;
