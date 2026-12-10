import { ImageResponse } from 'next/og';
import { getBattleSummary } from '../../../../../../src/hypewar/battleSummary';
import { CHALLENGE, callHeadline, callLabel, callStatus, parseCall } from '../../../../../../src/hypewar/callShare';
import { Avatar, CYAN, OG_BG, OG_FOOTNOTE, OG_SIZE, PINK, VIOLET, Chip, Wordmark, ogCache } from '../../../../../../src/hypewar/ogKit';

/* The "I called it" preview image for /battles/<id>/call?side=…&at=…&x=… (an opengraph-image file can't read the query).
 * Win or pick comes from the battle's settled result, never from the URL — read fresh (not Next's 60 s cache), and
 * kept only briefly until the battle is settled, so a "Share win" right after the result gets the win card. */
export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const call = parseCall(new URL(req.url).searchParams);
  const s = /^tw-\d+$/.test(id) ? await getBattleSummary(id, { fresh: true }) : null;
  const status = s && call ? callStatus(s, call.side) : null;
  const headline = s && call ? callHeadline(callLabel(s, call.side), call, status!) : null;
  const who = s && call ? (call.side === 'b' && s.b ? s.b : s.a) : null;
  const color = call?.side === 'b' ? CYAN : VIOLET;
  const [chip, chipColor] = status === 'won' ? ['CALLED IT', '#22c55e'] : status === 'open' ? (s?.state === 'live' ? ['LIVE NOW', '#ef4444'] : ['STARTS SOON', '#f59e0b']) : ['MY PICK', VIOLET];

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: OG_BG, color: '#fff', padding: '48px 64px', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Wordmark />
          {headline && <Chip text={chip} color={chipColor} />}
        </div>

        {!s || !who || !headline ? (
          <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center', fontSize: 64, fontWeight: 800 }}>Who will outhype who?</div>
        ) : (
          <div style={{ display: 'flex', flex: 1, alignItems: 'center', gap: 48 }}>
            <Avatar src={who.image} color={status === 'won' ? '#22c55e' : color} size={200} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
              <div style={{ display: 'flex', fontSize: headline.length <= 22 ? 68 : headline.length <= 30 ? 56 : 46, fontWeight: 900, lineHeight: 1.1 }}>{headline}</div>
              <div style={{ display: 'flex', fontSize: 34, color: '#cbd5e1' }}>{s.title}</div>
              <div style={{ display: 'flex', fontSize: 44, fontWeight: 800, color: PINK }}>{CHALLENGE}</div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {s && <div style={{ display: 'flex', fontSize: 28, color: '#e2e8f0' }}>{s.question}</div>}
          <div style={{ display: 'flex', fontSize: 24, color: '#94a3b8' }}>Free picks · {OG_FOOTNOTE}</div>
        </div>
      </div>
    ),
    { ...OG_SIZE, headers: ogCache(Boolean(headline), s?.state !== 'settled') },
  );
}
