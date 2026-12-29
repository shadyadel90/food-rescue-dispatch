import { localParts, type Offer } from '@frd/domain';
import { csvFile } from '@frd/platform';

const HEAD = ['day', 'offer', 'status', 'line', 'item', 'unit', 'offered', 'accepted', 'carried', 'baked_at', 'date_label', 'allergens', 'result', 'rules_not_passed', 'approved_at', 'received_at', 'arrived_at', 'arrival_by', 'received', 'refused', 'refused_because'];
export function exportCsv(offers: readonly Offer[], timeZone: string): string {
  const start = (o: Offer) => [localParts(o.capturedAt, timeZone).date, o.id, o.status];
  return csvFile(HEAD, offers.flatMap((o) => { const lines = o.confirmedBy ? o.lines : o.draftLines; return lines.length === 0 ? [[...start(o), ...HEAD.slice(3).map(() => null)]] : lines.map((l) => [
    ...start(o), l.lineId, l.itemCode, l.unit, l.quantity, o.charity?.quantities[l.lineId], o.handover?.counts?.[l.lineId], l.bakedAt,
    l.printedDate ? `${l.printedDate.kind} ${l.printedDate.date ?? ''}`.trim() : null, l.allergens?.join(' '), o.ruleReport?.lines.find((x) => x.lineId === l.lineId)?.decision,
    [...new Set((o.ruleReport?.results ?? []).filter((r) => r.outcome !== 'PASS' && (r.lineId === null || r.lineId === l.lineId)).map((r) => r.ruleId))].join(' '), o.approval?.at, o.receipt?.at,
    o.arrival?.at, o.arrival?.how, o.receipt?.lines?.[l.lineId]?.received, o.receipt?.lines?.[l.lineId]?.refused, o.receipt?.lines?.[l.lineId]?.reason,
  ]); }));
}
