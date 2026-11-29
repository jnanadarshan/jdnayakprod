/** Copy link / copy SVG / download for the logo gallery. Filtering and theme come from shell.ts. */
const toast = document.querySelector<HTMLElement>('.lg-toast')!;
let timer = 0;

function say(message: string) {
  toast.textContent = message;
  clearTimeout(timer);
  timer = window.setTimeout(() => (toast.textContent = ''), 2500);
}

async function svgText(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

document.addEventListener('click', async (e) => {
  const btn = (e.target as Element).closest<HTMLButtonElement>('button[data-act]');
  if (!btn) return;
  const { act, url, file } = btn.dataset as { act: string; url: string; file?: string };
  try {
    if (act === 'url') {
      await navigator.clipboard.writeText(url);
      say('Link copied');
    } else if (act === 'svg') {
      // Safari only allows the write if it starts inside the click, so hand it a promise.
      const blob = svgText(url).then((t) => new Blob([t], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      say('SVG code copied');
    } else {
      // The download attribute is ignored cross-origin, so save through a blob URL.
      const href = URL.createObjectURL(new Blob([await svgText(url)], { type: 'image/svg+xml' }));
      Object.assign(document.createElement('a'), { href, download: file }).click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
  } catch {
    say(act === 'download' ? 'Download failed' : 'Copy failed');
  }
});
