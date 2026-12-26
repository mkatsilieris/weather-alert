import { km, minutes, mmh, relative, STATUS_META, timeShort } from '../format';
import type { StatusResponse } from '../types';

interface Props {
  data: StatusResponse;
  onScan: () => void;
  busy: boolean;
}

export function StatusCard({ data, onScan, busy }: Props) {
  const { status, settings, scan, next_scan_at, scan_config } = data;
  const ev = status.detail.evaluation;
  const meta = STATUS_META[ev.status];

  // The ETA was counted from the moment of the evaluation; show what is left of it now.
  const arrival = ev.etaMin !== null ? new Date(new Date(status.evaluated_at).getTime() + ev.etaMin * 60_000) : null;
  const left = arrival ? Math.max(0, (arrival.getTime() - Date.now()) / 60_000) : null;
  const look = ev.outlook;
  const votes = look && look.votes > 0 ? ` Συμφωνούν ${look.votes} από ${look.models} μοντέλα.` : '';
  const stations = status.detail.stations ?? [];

  let detail: string;
  switch (ev.status) {
    case 'raining':
      detail = `Βροχή ${mmh(ev.rateNow)} στην περιοχή «${settings.home_name}».`;
      break;
    case 'approaching':
      detail =
        (left === null || left <= 3
          ? 'Αναμένεται βροχή μέσα στην ώρα.'
          : `Αναμένεται βροχή μετά τις ${timeShort(arrival!)} (σε ~${minutes(left)}).`) + votes;
      break;
    case 'forecast':
      detail = `${look?.votes === 1 ? 'Ένα μόνο μοντέλο δείχνει' : 'Λίγα μοντέλα δείχνουν'} βροχή${arrival && (left ?? 0) > 3 ? ` μετά τις ${timeShort(arrival)}` : ' μέσα στην ώρα'}. Δεν αρκεί για προειδοποίηση.`;
      break;
    case 'nearby':
      detail = `Πλησιέστερη βροχή ${km(ev.distanceKm ?? 0)} ${ev.fromName}, δεν αναμένεται να φτάσει σε εσάς. ${ev.rainCells} σημεί${ev.rainCells === 1 ? 'ο' : 'α'} με βροχή στην περιοχή.`;
      break;
    default:
      detail = `Καμία βροχή σε ακτίνα ${Math.round(scan_config.radius_km)} km γύρω από το κέντρο της σάρωσης.`;
  }

  return (
    <section className={`card status-card status-${ev.status}`}>
      <div className="status-head">
        <span className="status-icon" aria-hidden="true">
          {meta.icon}
        </span>
        <div>
          <div className="status-label">{meta.label}</div>
          <div className="status-detail">{detail}</div>
        </div>
      </div>
      <div className="status-meta muted small">
        <span>📍 {settings.home_name}</span>
        {stations.slice(0, 2).map((s) => (
          <span key={s.id}>
            {s.raining ? '🌧️' : '⛅'} {s.gauges ? `Βροχόμετρα ως ${s.gauges.radiusKm} km: ${s.gauges.wet} από ${s.gauges.total} με βροχή την τελευταία ώρα` : `Σταθμός ${s.name} (${km(s.distanceKm)}): ${s.raining ? 'βροχή' : 'χωρίς βροχή'}`}, {relative(s.observedAt)}
          </span>
        ))}
        <span>Έλεγχος {relative(status.evaluated_at)}</span>
        <span>
          Χάρτης {scan ? relative(scan.scanned_at) : '—'}
          {next_scan_at ? `, επόμενη ${relative(next_scan_at)}` : ''}
        </span>
      </div>
      <div className="status-actions">
        <button type="button" className="btn btn-small" onClick={onScan} disabled={busy || data.scan_in_progress}>
          {busy || data.scan_in_progress ? 'Σάρωση…' : 'Σάρωση τώρα'}
        </button>
      </div>
    </section>
  );
}
