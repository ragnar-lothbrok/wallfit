import { WallFitView, type Options, type Selection } from './widget.ts';
export type { Options, Selection };

function find(target: string | HTMLElement): HTMLElement {
  const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!el) throw new Error(`WallFit: nothing on this page matches "${target}".`);
  return el;
}

/** Show WallFit inside an element of the page. */
export function mount(target: string | HTMLElement, options: Options = {}): WallFitView {
  return new WallFitView(find(target), options);
}

/** Show WallFit in a window over the page. Closes when a size is chosen. */
export function open(options: Options = {}): { view: WallFitView; close: () => void } {
  const back = document.activeElement as HTMLElement | null;
  const host = document.createElement('div');
  const shell = host.attachShadow({ mode: 'open' });
  shell.innerHTML = `<style>
    dialog{border:0;padding:0;margin:auto;width:min(1180px,100vw);max-width:100vw;height:100dvh;max-height:100dvh;overflow:auto;background:#fff;color:#1d2b28}
    @media(min-width:800px){dialog{height:auto;max-height:96dvh;border-radius:12px}}
    dialog::backdrop{background:rgba(18,26,24,.6)}
    .bar{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:6px 8px 6px 16px;font:600 17px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
    button{font:inherit;font-size:16px;min-height:44px;padding:8px 14px;border:1px solid #9aa6a1;border-radius:8px;background:#fff;color:#1d2b28;cursor:pointer}
    button:focus-visible{outline:3px solid #c98700;outline-offset:2px}</style>
    <dialog aria-labelledby="t"><div class="bar"><span id="t"></span><button type="button">Close</button></div><div class="body"></div></dialog>`;
  shell.getElementById('t')!.textContent = options.title ?? 'See it on your wall';
  document.body.append(host);
  const dialog = shell.querySelector('dialog')!;
  dialog.showModal();
  const view = new WallFitView(shell.querySelector<HTMLElement>('.body')!, {
    ...options,
    onSelect: options.onSelect && ((choice) => { dialog.close(); options.onSelect!(choice); }),
  });
  dialog.addEventListener('close', () => { view.destroy(); host.remove(); back?.focus?.(); options.onClose?.(); });
  shell.querySelector('button')!.addEventListener('click', () => dialog.close());
  return { view, close: () => dialog.close() };
}
