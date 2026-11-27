// A small "?" that names the legal sources behind a ruling, issue or decision.
import { claim } from '../data';
import { t } from '../i18n';
import { Tip } from './Tip';

export function ClaimTip({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null;
  return (
    <Tip label={ids.join(', ')}>
      {ids.map((id) => {
        const info = claim(id);
        return (
          <span key={id} className="claim-line">
            <strong>{info?.source ?? id}</strong>
            {info?.status === 'case_law' ? ` (${t('bb.caseLaw')})` : ''}
          </span>
        );
      })}
    </Tip>
  );
}
