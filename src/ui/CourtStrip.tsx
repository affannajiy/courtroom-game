// The fixed courtroom strip, seen from the bench (decision 4): witness box, prosecution
// table, defence table, dock and the clerk's desk, with the current speaker highlighted.
import type { CaseFile, CastMember, Expression, Station } from '../types/case';
import { PortraitGroup } from './Portrait';
import { GOLD, PAPER, WOOD, WOOD_LIGHT } from './portraitArt';
import { t, type MessageKey } from '../i18n';

interface Props {
  c: CaseFile;
  witnessId: string | null;
  speakerId: string | null;
  /** The speaker's face. */
  expression: Expression;
}

type Slot = { station: Exclude<Station, 'gallery'>; x: number; y: number; scale: number; box: [number, number, number, number] };

const SLOTS: Slot[] = [
  { station: 'witness', x: 22, y: 14, scale: 0.85, box: [10, 10, 64, 74] },
  { station: 'prosecution', x: 101, y: 18, scale: 0.8, box: [86, 12, 72, 62] },
  { station: 'defence', x: 177, y: 18, scale: 0.8, box: [162, 12, 72, 62] },
  { station: 'dock', x: 256, y: 14, scale: 0.85, box: [242, 10, 70, 74] },
  { station: 'clerk', x: 143, y: 76, scale: 0.7, box: [118, 74, 84, 36] },
];

export function CourtStrip({ c, witnessId, speakerId, expression }: Props) {
  const witness = witnessId ? c.cast.find((m) => m.id === witnessId) : undefined;
  const occupant = (station: Slot['station']): CastMember | undefined => {
    if (station === 'witness') return witness;
    return c.cast.find((m) => m.station === station && m.id !== witnessId);
  };
  const speakerStation: Slot['station'] | null = (() => {
    if (!speakerId) return null;
    if (speakerId === witnessId) return 'witness';
    const m = c.cast.find((x) => x.id === speakerId);
    return m && m.station !== 'gallery' ? m.station : null;
  })();

  const description = SLOTS.map((s) => {
    const o = occupant(s.station);
    const name = o ? o.name : t('strip.empty');
    const station = t(`strip.${s.station}` as MessageKey);
    const base = t('strip.occupant', { station, name });
    return s.station === speakerStation ? `${base} (${t('strip.speaking')})` : base;
  });

  const [wd, ws, wb, wl] = WOOD;
  const [fd, fs, fb, fl] = WOOD_LIGHT;
  const panels = [0, 40, 80, 120, 160, 200, 240, 280];
  return (
    <figure className="strip">
      <svg viewBox="0 0 320 110" shapeRendering="crispEdges" role="img" aria-label={`${t('strip.label')}. ${description.join('. ')}.`} preserveAspectRatio="xMidYMid meet">
        {/* Back wall: raised panels lit from the top left, with a little grain. */}
        <rect x="0" y="0" width="320" height="64" fill={wd} />
        {panels.map((x) => (
          <g key={x}>
            <rect x={x + 2} y="4" width="36" height="44" fill={ws} />
            <rect x={x + 2} y="4" width="36" height="1" fill={wb} />
            <rect x={x + 2} y="4" width="1" height="44" fill={wb} />
            <rect x={x + 5} y="8" width="30" height="36" fill={wb} />
            <rect x={x + 5} y="8" width="30" height="1" fill={wl} />
            <rect x={x + 34} y="8" width="1" height="36" fill={ws} />
            <rect x={x + 5} y="43" width="30" height="1" fill={ws} />
            {[11, 19, 27].map((gx, k) => (
              <rect key={gx} x={x + gx} y={12 + k * 5} width="1" height={14 - k * 2} fill={ws} />
            ))}
          </g>
        ))}
        <rect x="0" y="48" width="320" height="4" fill={fs} />
        <rect x="0" y="48" width="320" height="1" fill={fl} />
        <rect x="0" y="52" width="320" height="12" fill={wd} />
        {/* Floor boards. */}
        <rect x="0" y="64" width="320" height="46" fill={wb} />
        <rect x="0" y="64" width="320" height="2" fill={wd} />
        {[0, 32, 64, 96, 128, 160, 192, 224, 256, 288].map((x, k) => (
          <g key={x}>
            <rect x={x} y="64" width="1" height="46" fill={ws} />
            <rect x={x + 8 + (k % 3) * 6} y={72 + (k % 4) * 8} width="6" height="1" fill={ws} />
            <rect x={x + 3} y="66" width="1" height="44" fill={wl} />
          </g>
        ))}
        {/* Clock. */}
        <rect x="150" y="6" width="20" height="20" fill={PAPER[1]} />
        <rect x="151" y="7" width="18" height="18" fill={PAPER[2]} />
        <rect x="151" y="7" width="18" height="1" fill={PAPER[3]} />
        <rect x="159" y="9" width="2" height="8" fill={wd} />
        <rect x="159" y="15" width="6" height="2" fill={wd} />

        {SLOTS.map((s) => {
          const o = occupant(s.station);
          const active = s.station === speakerStation;
          const dim = !!speakerStation && !active && !!o;
          const [bx, by, bw, bh] = s.box;
          return (
            <g key={s.station}>
              {active && <rect x={bx - 2} y={by - 2} width={bw + 4} height={bh + 4} fill={GOLD[3]} opacity="0.3" />}
              {o && <PortraitGroup spec={o.portrait} expression={active ? expression : 'neutral'} x={s.x} y={s.y} scale={s.scale} />}
              {s.station === 'witness' && (
                <>
                  <rect x="10" y="50" width="64" height="32" fill={fd} />
                  <rect x="11" y="50" width="62" height="2" fill={fl} />
                  <rect x="11" y="52" width="62" height="29" fill={fb} />
                  <rect x="16" y="57" width="52" height="19" fill={fs} />
                  <rect x="17" y="58" width="50" height="17" fill={fb} />
                  <rect x="17" y="58" width="50" height="1" fill={fl} />
                </>
              )}
              {(s.station === 'prosecution' || s.station === 'defence') && (
                <>
                  <rect x={bx} y="55" width={bw} height="11" fill={fd} />
                  <rect x={bx + 1} y="56" width={bw - 2} height="9" fill={fb} />
                  <rect x={bx + 1} y="56" width={bw - 2} height="1" fill={fl} />
                  <rect x={bx + 4} y="66" width="4" height="10" fill={fs} />
                  <rect x={bx + bw - 8} y="66" width="4" height="10" fill={fd} />
                  <rect x={bx + 10} y="52" width="14" height="4" fill={PAPER[2]} />
                  <rect x={bx + 10} y="52" width="14" height="1" fill={PAPER[3]} />
                  <rect x={bx + 12} y="54" width="8" height="1" fill={PAPER[1]} />
                </>
              )}
              {s.station === 'dock' && (
                <>
                  <rect x="242" y="47" width="70" height="4" fill={fd} />
                  <rect x="242" y="47" width="70" height="1" fill={fl} />
                  {[244, 254, 264, 274, 284, 294, 304].map((x) => (
                    <g key={x}>
                      <rect x={x} y="51" width="3" height="30" fill={fs} />
                      <rect x={x} y="51" width="1" height="30" fill={fl} />
                    </g>
                  ))}
                  <rect x="242" y="80" width="70" height="4" fill={fd} />
                  <rect x="242" y="80" width="70" height="1" fill={fb} />
                </>
              )}
              {s.station === 'clerk' && (
                <>
                  <rect x="118" y="96" width="84" height="14" fill={fd} />
                  <rect x="119" y="97" width="82" height="13" fill={fb} />
                  <rect x="119" y="97" width="82" height="1" fill={fl} />
                  <rect x="176" y="91" width="16" height="6" fill="#2e2c38" />
                  <rect x="177" y="92" width="14" height="4" fill="#5a5866" />
                </>
              )}
              {dim && <rect x={bx} y={by} width={bw} height={bh} fill={wd} opacity="0.28" />}
              {active && <rect x={bx + bw / 2 - 3} y={by - 7} width="6" height="4" fill={GOLD[2]} />}
            </g>
          );
        })}
      </svg>
      <figcaption className="strip-caption">
        {speakerStation ? (
          <span>
            <span className="strip-dot" aria-hidden="true" /> {description[SLOTS.findIndex((s) => s.station === speakerStation)]}
          </span>
        ) : (
          <span className="muted">{t('strip.label')}</span>
        )}
      </figcaption>
    </figure>
  );
}
