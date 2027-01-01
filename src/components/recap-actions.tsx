'use client';
import { useEffect, useState } from 'react';
import { Download, Share2, Link2 } from 'lucide-react';
import { copyLink } from './share-button';

export function RecapActions({ year, base }: { year: number; base?: string }) {
  const path = '/recap/' + year,
    image = path + '/image',
    title = 'Mein Filmjahr ' + year + ' · Geza';
  const [origin, setOrigin] = useState(base);
  const [status, setStatus] = useState('');
  const [file, setFile] = useState<File>();
  useEffect(() => {
    setOrigin(base || window.location.origin);
    if (!navigator.canShare) return;
    const controller = new AbortController();
    fetch(image, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const png = new File([await res.blob()], `geza-${year}.png`, { type: 'image/png' });
        if (navigator.canShare({ files: [png] })) setFile(png);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [base, image, year]);
  const url = origin ? new URL(path, origin).href : '';
  const link = encodeURIComponent(url),
    message = encodeURIComponent(title + ' ' + url);
  async function share(native: boolean) {
    try {
      if (native && navigator.share) {
        await navigator.share(file ? { title, files: [file] } : { title, url });
        setStatus('');
      } else {
        await copyLink(url);
        setStatus('Link kopiert.');
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setStatus('Teilen fehlgeschlagen. Link zum Kopieren: ' + url);
    }
  }
  return (
    <>
      <div className="recap-actions">
        <button className="button" disabled={!url} onClick={() => share(true)}>
          <Share2 size={16} />
          Teilen
        </button>
        <button className="button" disabled={!url} onClick={() => share(false)}>
          <Link2 size={16} />
          Link kopieren
        </button>
      </div>
      {url && (
        <div className="recap-actions">
          {Object.entries({
            WhatsApp: 'https://wa.me/?text=' + message,
            Facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + link,
            Bluesky: 'https://bsky.app/intent/compose?text=' + message,
            X: 'https://twitter.com/intent/tweet?text=' + message,
          }).map(([name, href]) => (
            <a key={name} className="button" href={href} target="_blank" rel="noopener noreferrer">
              {name}
            </a>
          ))}
        </div>
      )}
      <h2>Bild herunterladen</h2>
      <div className="recap-actions">
        <a className="button" href={image} download={`geza-${year}.png`}>
          <Download size={16} />
          Feed · 4:5
        </a>
        <a className="button" href={image + '?format=story'} download={`geza-${year}-story.png`}>
          <Download size={16} />
          Story · 9:16
        </a>
      </div>
      <p role="status">{status}</p>
    </>
  );
}
