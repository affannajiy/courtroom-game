// A register row's source: its citation as plain text, then one button per link.
// The build accepts only https links (scripts/validate.ts, safeUrl), and each opens in a new tab.
import { ExternalLink } from 'lucide-react';
import type { ClaimInfo } from '../types/case';
import { t } from '../i18n';

export function SourceLinks({ info }: { info: ClaimInfo }) {
  return (
    <>
      {info.cite && <strong className="cite">{info.cite}</strong>}
      {info.links.length > 0 && (
        <span className="source-links">
          {info.links.map((l) => (
            <a
              key={l.url}
              className="btn btn--small btn--ghost source-link"
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('bb.readAria', { label: l.label })}
            >
              {t('bb.read', { label: l.label })} <ExternalLink size={14} aria-hidden />
            </a>
          ))}
        </span>
      )}
    </>
  );
}
