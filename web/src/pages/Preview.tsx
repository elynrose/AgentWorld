import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';
import type { AgentDocument } from '../../../shared/src/types';
import { fetchBlob } from '../lib/api';
import { Loading } from '../ui/kit';

GlobalWorkerOptions.workerSrc = worker;
/** Draws PDFs to a canvas and shows text as text, so nothing inside a file can run in the page. */
export default function Preview({ doc }: { doc: AgentDocument & { id: string } }) {
  const box = useRef<HTMLDivElement>(null), [state, setState] = useState<'loading' | 'done' | 'none' | 'error'>('loading'), [text, setText] = useState(''), [img, setImg] = useState(''), [pages, setPages] = useState(0);
  const kind = doc.fileType === 'pdf' ? 'pdf' : doc.contentType.startsWith('image/') ? 'image' : doc.contentType.startsWith('text/') ? 'text' : 'none';
  useEffect(() => {
    if (kind === 'none') { setState('none'); return; }
    let dead = false, url = '';
    setState('loading');
    void (async () => {
      try {
        const blob = await fetchBlob(`/documents/${doc.id}/content`);
        if (dead) return;
        if (kind === 'text') setText((await blob.text()).slice(0, 40_000));
        else if (kind === 'image') setImg(url = URL.createObjectURL(blob));
        else {
          const pdf = await getDocument({ data: await blob.arrayBuffer(), enableXfa: false }).promise;
          setPages(pdf.numPages);
          box.current?.replaceChildren();
          for (let n = 1; n <= Math.min(5, pdf.numPages) && !dead; n++) {
            const page = await pdf.getPage(n), viewport = page.getViewport({ scale: 1.7 }), canvas = document.createElement('canvas');
            canvas.width = viewport.width; canvas.height = viewport.height; canvas.className = 'mb-3 w-full rounded-lg bg-white'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `Page ${n} of ${doc.title}`);
            await page.render({ canvas, viewport }).promise;
            if (!dead) { box.current?.append(canvas); setState('done'); }
          }
        }
        if (!dead) setState('done');
      } catch (e) { console.error(e); if (!dead) setState('error'); }
    })();
    return () => { dead = true; if (url) URL.revokeObjectURL(url); };
  }, [doc.id, kind]);
  return <div>
    {state === 'loading' && <Loading />}{state === 'none' && <p className="text-muted">There is no preview for this type of file. Download it to open it.</p>}{state === 'error' && <p role="alert">The preview could not be shown. You can still download the file.</p>}
    {img && <img src={img} alt={doc.title} className="w-full rounded-lg" />}{text && <pre className="scroll max-h-[420px] whitespace-pre-wrap rounded-lg bg-bg p-4 font-sans">{text}</pre>}
    <div ref={box} />{pages > 5 && <p className="text-muted">Showing 5 of {pages} pages. Download the file to see the rest.</p>}
  </div>;
}
