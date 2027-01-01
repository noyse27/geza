import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { ImageResponse } from 'next/og';
import { query } from './db';
import { facts, comparison, type Recap } from './recap';

async function cover(path: string) {
  try {
    let bytes: Buffer;
    const id = path.match(/^\/api\/posters\/(\d+)$/)?.[1];
    if (id) {
      bytes = (
        await query('SELECT data FROM posters WHERE media_id=$1 AND octet_length(data)<=3000000', [id])
      )[0]?.data;
      if (!bytes) return null;
    } else {
      if (!/^https:\/\/(image\.tmdb\.org|artworks\.thetvdb\.com|www\.thetvdb\.com)\//i.test(path))
        return null;
      const response = await fetch(path, { redirect: 'error', signal: AbortSignal.timeout(3500) });
      if (!response.ok || !response.body) return null;
      const reader = response.body.getReader(),
        chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 3000000) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
      bytes = Buffer.concat(chunks);
    }
    return await sharp(bytes, { limitInputPixels: 16000000 }).resize(310, 465).jpeg().toBuffer();
  } catch {
    return null;
  }
}

export async function renderRecap(r: Recap, story: boolean, art?: Buffer[]) {
  const height = story ? 1920 : 1350,
    width = 1080;
  const covers = art ?? (await Promise.all(r.covers.map(cover))).filter((c) => c !== null);
  const background = covers.length
    ? await sharp({ create: { width: 1272, height: 2365, channels: 3, background: '#151714' } })
        .composite(
          Array.from({ length: 20 }, (_, i) => ({
            input: covers[(i + Math.floor(i / 12)) % covers.length],
            left: (i % 4) * 318,
            top: Math.floor(i / 4) * 473,
          })),
        )
        .jpeg()
        .toBuffer()
    : null;
  const accent = '#d1e89b';
  const delta = comparison(r);
  const host = process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL).hostname : '';
  const font = await readFile(
    process.cwd() + '/node_modules/@fontsource/syne/files/syne-latin-700-normal.woff',
  );
  const days = r.hours === null ? 0 : Math.floor(r.hours / 24);
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        width,
        height,
        position: 'relative',
        background: '#151714',
        fontFamily: 'Syne',
        fontWeight: 700,
        color: '#efefe6',
      }}
    >
      {background && (
        <img
          alt=""
          width={1272}
          height={2365}
          src={'data:image/jpeg;base64,' + background.toString('base64')}
          style={{ position: 'absolute', left: -96, top: -118, transform: 'rotate(-5deg)', opacity: 0.72 }}
        />
      )}
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          width,
          height,
          backgroundImage:
            'linear-gradient(180deg,rgba(21,23,20,0.12) 0%,rgba(21,23,20,0.86) 26%,rgba(21,23,20,0.97) 54%,rgba(21,23,20,0.86) 82%,rgba(21,23,20,0.32) 100%)',
        }}
      />
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width,
          paddingTop: story ? 330 : 58,
        }}
      >
        <div
          style={{
            display: 'flex',
            fontSize: 66,
            letterSpacing: -4,
            background: '#151714',
            padding: '0 28px 10px',
            borderRadius: 18,
          }}
        >
          geza<span style={{ color: accent }}>.</span>
        </div>
        <div style={{ display: 'flex', marginTop: 92, fontSize: 36, letterSpacing: 10 }}>MEIN FILMJAHR</div>
        <div style={{ display: 'flex', fontSize: 224, lineHeight: 1, letterSpacing: -12, color: accent }}>
          {r.year}
        </div>
        <div
          style={{
            display: 'flex',
            marginTop: 64,
            padding: '38px 0 46px',
            width: 952,
            borderTop: '2px solid #77816a',
            borderBottom: '2px solid #77816a',
          }}
        >
          {facts(r).map(([v, k]) => (
            <div
              key={k}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 238 }}
            >
              <span style={{ fontSize: v >= 10000 ? 54 : 74, lineHeight: 1.35 }}>{v}</span>
              <span style={{ fontSize: 31, color: accent }}>{k}</span>
            </div>
          ))}
        </div>
        <div
          style={{
            display: 'flex',
            marginTop: 55,
            fontSize: 130,
            letterSpacing: -6,
            color: accent,
            lineHeight: 1.1,
          }}
        >
          {r.hours === null ? '–' : r.hours.toLocaleString('de-DE')}
        </div>
        <div style={{ display: 'flex', fontSize: 36, letterSpacing: 8 }}>STUNDEN</div>
        {delta && (
          <div
            style={{
              display: 'flex',
              marginTop: 34,
              fontSize: 39,
              background: accent,
              color: '#202716',
              borderRadius: 50,
              padding: '10px 32px 16px',
            }}
          >
            {delta}
          </div>
        )}
        <div style={{ display: 'flex', marginTop: 24, fontSize: 32 }}>
          {r.hours === null
            ? 'Keine Laufzeiten verfügbar'
            : days
              ? `${days} ${days === 1 ? 'Tag' : 'Tage'} und ${r.hours % 24} ${r.hours % 24 === 1 ? 'Stunde' : 'Stunden'}`
              : 'Geschätzte Wiedergabezeit'}
        </div>
        {host && (
          <div
            style={{
              display: 'flex',
              marginTop: story ? 78 : 26,
              fontSize: 30,
              background: '#151714',
              padding: '6px 20px 10px',
            }}
          >
            {host}
          </div>
        )}
      </div>
    </div>,
    {
      width,
      height,
      fonts: [{ name: 'Syne', weight: 700, data: font }],
      headers: { 'Cache-Control': 'public, max-age=300' },
    },
  );
}
