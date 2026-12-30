import { canArrive, rankDestinations, misfits, takesFood, type Destination, type SaidNo } from './destinations.ts';
import { packForCountry } from './packs/index.ts';
import { arrivalReport, evaluateRules, kindOf, type ArrivalReport, type RuleReport } from './rules.ts';
import { KIND_OF, type Actor, type LineFacts, type Role, type Spoilage, type Warning, type WarningCode } from './types.ts';

export const STATUSES = ['CAPTURED', 'NEEDS_INFO', 'READ_BACK', 'ON_HOLD', 'BLOCKED', 'IN_REVIEW', 'OFFERED', 'DECLINED', 'ACCEPTED', 'CLAIMED', 'PICKED_UP', 'RECEIVED', 'REJECTED', 'EXPIRED', 'CANCELLED'] as const;
export type Status = (typeof STATUSES)[number];
export const FINAL: readonly Status[] = ['BLOCKED', 'DECLINED', 'RECEIVED', 'REJECTED', 'EXPIRED', 'CANCELLED'];
export const MAX_CODE_ATTEMPTS = 5;
/** Why a run ended with no receipt. Codes only, because the history keeps no free text. */
export const CLOSE_REASONS = ['no_answer', 'not_delivered', 'other'] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];
/** Why a destination refuses food that the rules let through. "missing" is for what never came out of the car. */
export const REFUSE_REASONS = ['quality', 'temperature', 'damaged', 'missing', 'not_needed', 'other'] as const;
export type RefuseReason = (typeof REFUSE_REASONS)[number];
/** What became of one line at the destination. The two numbers add up to what was picked up. "rules" is written by the arrival check, never by a person. An app from before gives no reason. */
export interface ReceivedLine { received: number; refused: number; reason: RefuseReason | 'rules' | null }
/** When the food was at the door. By a code, or stated by whoever signs, or, for an app from before, the moment of signing. */
export interface Arrival { at: string; by: string; how: 'code' | 'stated' | 'signed'; report: ArrivalReport }

export interface OfferEvent { seq: number; at: string; actor: Actor; type: string; from: Status; to: Status; attribution: 'HUMAN' | 'SYSTEM' | 'AI_AGENT' | 'AI_AGENT_ASSISTED'; detail: Record<string, unknown> }
export interface Offer {
  id: string; clientKey: string; tenantId: string; regionId: string; countryCode: string; orgPath: string;
  donorId: string; /** Empty until the facts are confirmed, in an area with several destinations. */ receiverId: string | null; timeZone: string; capturedAt: string; pickupWindowEnd: string | null;
  status: Status;
  /** Proposed by a reader. Shown to a person, never given to the rules. */
  draftLines: LineFacts[];
  draftedBy: Extract<Actor, { kind: 'model' }> | null;
  /** Confirmed by a person. The only facts the rules read. */
  lines: LineFacts[];
  confirmedBy: { userId: string; at: string } | null;
  factsVersion: number;
  /** The dispatcher who picked the destination. Left out when the system proposed it. */
  pickedBy?: string;
  /** The destinations that said no or did not answer. The next one is asked. */
  declined?: SaidNo[];
  /** Until when the destination may answer. Only set while another one is left to ask. */
  answerBy?: string;
  warnings: Warning[];
  /** Text in the message or a photo that reads like an order to the system. Shown to the dispatcher, and read by no rule. */
  orders?: string[];
  questionsAsked: number;
  ruleReport: RuleReport | null;
  approval: { dispatcherId: string; at: string; factsVersion: number } | null;
  charity: { userId: string; at: string; quantities: Record<string, number> } | null;
  claim: { volunteerId: string; at: string } | null;
  /** Wrong codes from runs that were given back, so giving a run back buys no new tries. */
  codeTries?: number;
  /** The message was a question or a greeting. No list or total counts it. */
  notOffer?: true;
  handover: { codeHash: string; attempts: number; locked: boolean; counts: Record<string, number> | null; at: string | null } | null;
  /** The second code. The destination sees it, and the volunteer types it on arrival. */
  arrivalCode?: { hash: string; attempts: number; locked: boolean };
  arrival?: Arrival;
  /** Receipts from before the arrival check have no lines. */
  receipt: { userId: string; at: string; result: 'received' | 'rejected'; lines?: Record<string, ReceivedLine> } | null;
  /** The timer saw that nobody has signed for the food. From then on it waits for the dispatcher too. */
  receiptOverdue?: true;
  /** A dispatcher ended a run that nobody signed for. The receipt stays empty, because nobody confirmed one. */
  closure?: { userId: string; at: string; reason: CloseReason };
  events: OfferEvent[];
}

export type Command =
  | { type: 'recordExtraction'; lines: LineFacts[]; warnings: { code: WarningCode; lineId: string | null; params: Record<string, string | number> }[]; questions: number; pickupWindowEnd?: string | null; orders?: string[] }
  | { type: 'extractionFailed'; reason: string }
  | { type: 'confirmFacts'; lines: LineFacts[] }
  | { type: 'raiseWarning'; code: WarningCode; lineId: string | null; params: Record<string, string | number> }
  | { type: 'resolveWarning'; warningId: string; finding?: Warning['finding'] }
  | { type: 'approve' }
  | { type: 'setDestination'; destinationId: string }
  | { type: 'noAnswer' }
  | { type: 'charityRespond'; answer: 'accept_all' | 'accept_part' | 'decline'; quantities?: Record<string, number> }
  | { type: 'claim'; codeHash: string }
  | { type: 'releaseClaim' }
  | { type: 'reissueCode'; codeHash: string }
  | { type: 'handover'; code: string; counts: Record<string, number>; spoilage: Spoilage[]; packagingDamaged: boolean; /** Added by the server, never by a person. */ arrivalHash?: string }
  | { type: 'arrive'; code: string }
  | { type: 'reissueArrivalCode'; codeHash: string }
  | { type: 'receive'; result: 'received' | 'rejected'; /** Every line that was picked up. Left out by an app from before, which means all of it. */ lines?: Record<string, { received: number; reason?: RefuseReason }>; /** Only when nobody typed the code. */ arrivedAt?: string }
  | { type: 'flagReceipt' }
  | { type: 'closeUnconfirmed'; reason: CloseReason }
  | { type: 'expire'; notOffer?: true }
  | { type: 'cancel' };

export interface CommandContext {
  now: string;
  plan: { pickupAt: string; dropoffAt: string; receiverClosesAt: string | null };
  receiver: { id: string; nonprofit: boolean | null } | null;
  /** Every destination of the area. When it is given, the plan and the receiver are read from here, by the offer's own `receiverId`. */
  destinations?: readonly Destination[];
  /** Compares against the stored hash. The code itself never enters the offer. */
  verifyCode: (code: string, hash: string) => boolean;
  /** The same for the second code, which has a key of its own. Without it no code is right. */
  verifyArrival?: (code: string, hash: string) => boolean;
  /** The highest version that already has a stored rule result. It can be ahead of the offer when a save broke after the result was stored. */
  savedVersion?: number;
  /** The version of the facts on the person's screen. A judgement about older facts is refused. */
  seen?: number;
}
export type CommandErrorCode = 'unknown_command' | 'model_not_permitted' | 'role_not_permitted' | 'wrong_status' | 'rules_not_allow' | 'same_person' | 'facts_changed' | 'already_claimed' | 'not_due' | 'warning_not_found' | 'finding_required' | 'not_your_run' | 'wrong_code' | 'handover_locked' | 'count_not_valid' | 'record_incomplete' | 'own_offer' | 'destination_not_found' | 'destination_blocked' | 'destination_changed' | 'time_not_valid';
export interface CommandError { code: CommandErrorCode; status: Status; detail?: Record<string, unknown> }
/** A refusal still returns the offer, because some refusals change it, such as a counted wrong code. */
export type CommandResult = { ok: true; offer: Offer } | { ok: false; offer: Offer; error: CommandError };

type Kind = Role | 'system' | 'model';
/** Who may do what, and when. There is no entry that skips the rules, for any role. */
const PERMIT: Record<Command['type'], { who: readonly Kind[]; when: readonly Status[] }> = {
  recordExtraction: { who: ['model', 'dispatcher', 'system'], when: ['CAPTURED', 'NEEDS_INFO', 'READ_BACK'] },
  extractionFailed: { who: ['system'], when: ['CAPTURED', 'NEEDS_INFO', 'READ_BACK'] },
  confirmFacts: { who: ['donor', 'dispatcher'], when: ['CAPTURED', 'NEEDS_INFO', 'READ_BACK', 'ON_HOLD', 'IN_REVIEW'] },
  raiseWarning: { who: ['model', 'system', 'donor', 'dispatcher', 'volunteer', 'charity'], when: ['CAPTURED', 'NEEDS_INFO', 'READ_BACK', 'ON_HOLD', 'IN_REVIEW', 'OFFERED', 'ACCEPTED', 'CLAIMED'] },
  resolveWarning: { who: ['donor', 'dispatcher'], when: ['NEEDS_INFO', 'READ_BACK', 'ON_HOLD'] },
  approve: { who: ['dispatcher'], when: ['IN_REVIEW'] },
  setDestination: { who: ['dispatcher'], when: ['ON_HOLD', 'IN_REVIEW'] },
  noAnswer: { who: ['system'], when: ['OFFERED'] },
  charityRespond: { who: ['charity'], when: ['OFFERED'] },
  claim: { who: ['volunteer'], when: ['ACCEPTED'] },
  releaseClaim: { who: ['volunteer', 'dispatcher', 'system'], when: ['CLAIMED'] },
  reissueCode: { who: ['dispatcher'], when: ['CLAIMED'] },
  handover: { who: ['volunteer'], when: ['CLAIMED'] },
  arrive: { who: ['volunteer'], when: ['PICKED_UP'] },
  reissueArrivalCode: { who: ['dispatcher'], when: ['PICKED_UP'] },
  receive: { who: ['charity'], when: ['PICKED_UP'] },
  flagReceipt: { who: ['system'], when: ['PICKED_UP'] },
  closeUnconfirmed: { who: ['dispatcher'], when: ['PICKED_UP'] },
  expire: { who: ['system', 'dispatcher'], when: ['CAPTURED', 'NEEDS_INFO', 'READ_BACK', 'ON_HOLD', 'IN_REVIEW', 'OFFERED', 'ACCEPTED', 'CLAIMED'] },
  cancel: { who: ['donor', 'dispatcher'], when: ['CAPTURED', 'NEEDS_INFO', 'READ_BACK', 'ON_HOLD', 'IN_REVIEW', 'OFFERED', 'ACCEPTED', 'CLAIMED'] },
};
/** Commands that judge the facts, so they need the facts that stand now. */
export const JUDGES: readonly Command['type'][] = ['confirmFacts', 'resolveWarning', 'approve', 'setDestination'];
export const MODEL_COMMANDS = (Object.keys(PERMIT) as Command['type'][]).filter((c) => PERMIT[c].who.includes('model'));

export function createOffer(i: Pick<Offer, 'id' | 'clientKey' | 'tenantId' | 'regionId' | 'countryCode' | 'orgPath' | 'donorId' | 'receiverId' | 'timeZone' | 'capturedAt' | 'pickupWindowEnd'>): Offer {
  packForCountry(i.countryCode); // fail now, not at the safety check
  return { ...i, status: 'CAPTURED', draftLines: [], draftedBy: null, lines: [], confirmedBy: null, factsVersion: 0, warnings: [], questionsAsked: 0, ruleReport: null, approval: null, charity: null, claim: null, handover: null, receipt: null, events: [] };
}

export function applyCommand(current: Offer, cmd: Command, actor: Actor, ctx: CommandContext): CommandResult {
  const permit = Object.hasOwn(PERMIT, cmd.type) ? PERMIT[cmd.type] : undefined;
  const refuse = (code: CommandErrorCode, offer: Offer = current, detail?: Record<string, unknown>): CommandResult => ({ ok: false, offer, error: { code, status: offer.status, ...(detail ? { detail } : {}) } });
  if (!permit) return refuse('unknown_command');
  const kind: Kind = actor.kind === 'human' ? actor.role : actor.kind;
  if (!permit.who.includes(kind)) return refuse(actor.kind === 'model' ? 'model_not_permitted' : 'role_not_permitted');
  if (cmd.type === 'claim' && current.status === 'CLAIMED') return refuse('already_claimed');
  if (!permit.when.includes(current.status)) return refuse('wrong_status');
  if (ctx.seen !== undefined && ctx.seen !== current.factsVersion && JUDGES.includes(cmd.type)) return refuse('facts_changed');
  if (actor.kind === 'system' && actor.name === 'timer') {
    const due = dueNext(current);
    if (!due || due.command !== cmd.type || Date.parse(ctx.now) < Date.parse(due.at)) return refuse('not_due');
  }

  const o = structuredClone(current);
  const from = o.status;
  const userId = actor.kind === 'human' ? actor.userId : '';
  const done = (type: string, detail: Record<string, unknown> = {}, assisted = false): CommandResult => {
    log(o, from, type, actor, ctx.now, detail, assisted);
    return { ok: true, offer: o };
  };
  const check = () => runRules(o, ctx);
  /** The destination said no or said nothing, so the next one is filled in and a dispatcher looks again. */
  const passOn = (reason: SaidNo['reason'], type: string): CommandResult => {
    const all = (ctx.destinations ?? []).filter((d) => !d.closed), was = o.receiverId;
    if (all.length > 1 && was) o.declined = [...(o.declined ?? []), { destinationId: was, reason, at: ctx.now }];
    const next = rankDestinations(o, all, packForCountry(o.countryCode)).find((x) => x.misfits.length === 0 && x.to.id !== was)?.to;
    if (next) { goTo(o, next.id); check(); return done(type, { factsVersion: o.factsVersion, decision: o.ruleReport!.decision, destination: next.id }); }
    if (reason === 'no') { delete o.answerBy; o.status = 'DECLINED'; return done(type); }
    // Nobody is left to ask, so this one may still answer until the time of the food is over.
    const waits = structuredClone(current); delete waits.answerBy; log(waits, from, type, actor, ctx.now, {});
    return { ok: true, offer: waits };
  };

  /** Judges what was picked up by the real time on the way. Every line gets an answer, and the facts and the approval stay as they are. */
  const judge = (at: string, how: Arrival['how']): Arrival => ({ at, by: userId, how, report: arrivalReport(o.lines.filter((l) => (o.handover!.counts![l.lineId] ?? 0) > 0), packForCountry(o.countryCode), { pickedUpAt: o.handover!.at!, arrivedAt: at, timeZone: o.timeZone }) });
  const refusedLines = (a: Arrival) => a.report.lines.filter((l) => l.decision === 'BLOCK').map((l) => l.lineId);
  const within = (at: string) => Date.parse(at) >= Date.parse(o.handover!.at!) && Date.parse(at) <= Date.parse(ctx.now);

  switch (cmd.type) {
    case 'recordExtraction': {
      o.draftLines = structuredClone(cmd.lines);
      if (actor.kind === 'model') o.draftedBy = actor;
      for (const w of cmd.warnings) addWarning(o, w.code, w.lineId, w.params, actor.kind);
      if (cmd.orders?.length) o.orders = [...cmd.orders];
      if (cmd.pickupWindowEnd) o.pickupWindowEnd = cmd.pickupWindowEnd;
      o.questionsAsked += cmd.questions;
      o.status = cmd.questions > 0 || cmd.lines.length === 0 ? 'NEEDS_INFO' : 'READ_BACK';
      return done('extraction_recorded', { lines: cmd.lines.length, warnings: cmd.warnings.map((w) => w.code) });
    }
    case 'extractionFailed':
      o.status = 'NEEDS_INFO';
      return done('extraction_failed', { reason: cmd.reason, failure: cmd.reason });
    case 'confirmFacts': {
      const delta = factsDelta(o.confirmedBy ? o.lines : o.draftLines, cmd.lines);
      o.lines = structuredClone(cmd.lines);
      o.confirmedBy = { userId, at: ctx.now };
      // A person has now stated the field that a data warning was about. Suspected spoilage needs a finding instead.
      for (const w of o.warnings) if (w.resolvedBy === null && !needsDispatcher(w.code) && settled(w.code, o.lines.find((l) => l.lineId === w.lineId))) { w.resolvedBy = userId; w.finding = 'corrected'; }
      if (kind !== 'dispatcher') for (const l of o.lines) {
        const changed = softened(o.draftLines.find((d) => d.lineId === l.lineId), l, o.countryCode) ?? laterThanRead(o, l);
        if (changed) addWarning(o, 'safety_fact_changed', l.lineId, { field: changed }, 'system');
      }
      // A line that was left out, or came back under another name, is a changed fact too.
      const dropped = kind === 'dispatcher' ? undefined : o.draftLines.filter((d) => !o.lines.some((l) => l.lineId === d.lineId)).map((d) => softened(d, null, o.countryCode)).find((x) => x !== null);
      if (dropped) addWarning(o, 'safety_fact_changed', null, { field: dropped }, 'system');
      propose(o, ctx);
      check();
      return done('facts_confirmed', { factsVersion: o.factsVersion, decision: o.ruleReport!.decision, ...delta }, o.draftedBy !== null);
    }
    case 'raiseWarning':
      addWarning(o, cmd.code, cmd.lineId, cmd.params, actor.kind);
      if (o.confirmedBy) check();
      return done('warning_raised', { code: cmd.code, warning: cmd.code });
    case 'resolveWarning': {
      const w = o.warnings.find((x) => x.id === cmd.warningId && x.resolvedBy === null);
      if (!w) return refuse('warning_not_found');
      if (needsDispatcher(w.code) && kind !== 'dispatcher') return refuse('role_not_permitted');
      if (isSpoilage(w.code)) {
        if (cmd.finding !== 'confirmed' && cmd.finding !== 'not_present') return refuse('finding_required');
        if (cmd.finding === 'confirmed') {
          const sign = (w.code === 'possible_mould' ? 'mould' : (w.params['sign'] ?? 'damage')) as Spoilage;
          for (const l of o.lines) if (w.lineId === null || l.lineId === w.lineId) l.spoilage = [...new Set([...(l.spoilage ?? []), sign])];
        }
      }
      w.resolvedBy = userId; w.finding = cmd.finding ?? 'corrected';
      if (o.confirmedBy) { propose(o, ctx); check(); }
      return done('warning_resolved', { code: w.code, warning: w.code, finding: w.finding });
    }
    case 'approve': {
      if (needsColleague(o, userId)) return refuse('same_person');
      const was = o.receiverId;
      propose(o, ctx); check(); // the clock has moved since the last check
      if (o.ruleReport!.decision !== 'ALLOW') { log(o, from, 'approval_refused', actor, ctx.now, { decision: o.ruleReport!.decision }); return refuse('rules_not_allow', o); }
      // The one on the screen would be closed by now. Whoever approves has to see the new one first.
      if (o.receiverId !== was) { log(o, from, 'approval_refused', actor, ctx.now, { decision: o.ruleReport!.decision, destination: o.receiverId }); return refuse('destination_changed', o); }
      o.approval = { dispatcherId: userId, at: ctx.now, factsVersion: o.factsVersion };
      o.status = 'OFFERED';
      const rest = rankDestinations(o, ctx.destinations ?? [], packForCountry(o.countryCode)).filter((x) => x.misfits.length === 0 && x.to.id !== o.receiverId);
      if (rest.length > 0) o.answerBy = new Date(Date.parse(ctx.now) + ANSWER_MINUTES * 60_000).toISOString();
      return done('dispatch_approved', { factsVersion: o.factsVersion, lines: allowedLineIds(o) }, o.draftedBy !== null);
    }
    case 'setDestination': {
      const to = ctx.destinations?.find((d) => d.id === cmd.destinationId && !d.closed);
      if (!to) return refuse('destination_not_found');
      goTo(o, to.id); o.pickedBy = userId; check();
      // A block is final. Picking the wrong place must not end food that could go to another one, so the offer stays as it was.
      if (o.ruleReport!.decision === 'BLOCK') return refuse('destination_blocked');
      return done('destination_set', { factsVersion: o.factsVersion, decision: o.ruleReport!.decision, destination: to.id });
    }
    case 'noAnswer': return passOn('no_answer', 'answer_overdue');
    case 'charityRespond': {
      if (cmd.answer === 'decline') return passOn('no', 'charity_declined');
      const q: Record<string, number> = {};
      for (const id of allowedLineIds(o)) {
        const max = o.lines.find((l) => l.lineId === id)!.quantity!;
        const n = cmd.answer === 'accept_all' ? max : cmd.quantities?.[id] ?? 0;
        if (!Number.isFinite(n) || n < 0 || n > max) return refuse('count_not_valid');
        if (n > 0) q[id] = n;
      }
      if (Object.keys(q).length === 0) return refuse('count_not_valid');
      o.charity = { userId, at: ctx.now, quantities: q };
      delete o.answerBy;
      o.status = 'ACCEPTED';
      return done('charity_accepted', { quantities: q });
    }
    case 'claim':
      o.claim = { volunteerId: userId, at: ctx.now };
      o.handover = { codeHash: cmd.codeHash, attempts: o.codeTries ?? 0, locked: (o.codeTries ?? 0) >= MAX_CODE_ATTEMPTS, counts: null, at: null };
      o.status = 'CLAIMED';
      return done('run_claimed');
    case 'releaseClaim':
      if (actor.kind === 'human' && actor.role === 'volunteer' && o.claim?.volunteerId !== userId) return refuse('not_your_run');
      if (kind === 'volunteer' && o.handover!.locked) return refuse('handover_locked');
      o.codeTries = kind === 'dispatcher' ? 0 : o.handover!.attempts; // a dispatcher has looked at who is at the door
      o.claim = null; o.handover = null; o.status = 'ACCEPTED';
      return done('claim_released');
    case 'reissueCode':
      o.handover = { codeHash: cmd.codeHash, attempts: 0, locked: false, counts: null, at: null };
      return done('code_reissued');
    case 'handover': {
      if (o.claim?.volunteerId !== userId) return refuse('not_your_run');
      const h = o.handover!;
      if (h.locked) return refuse('handover_locked');
      const ids = Object.keys(o.charity!.quantities);
      const valid = ids.every((id) => { const n = cmd.counts[id]; return Number.isFinite(n) && n! >= 0 && n! <= o.charity!.quantities[id]!; })
        && Object.keys(cmd.counts).every((id) => ids.includes(id)) && ids.some((id) => cmd.counts[id]! > 0);
      if (!valid) return refuse('count_not_valid');
      if (!ctx.verifyCode(cmd.code, h.codeHash)) {
        h.attempts += 1; h.locked = h.attempts >= MAX_CODE_ATTEMPTS;
        log(o, from, 'code_rejected', actor, ctx.now, { attempts: h.attempts });
        return refuse(h.locked ? 'handover_locked' : 'wrong_code', o, { attemptsLeft: MAX_CODE_ATTEMPTS - h.attempts });
      }
      // What the volunteer sees at the door is a new confirmed fact, so the rules run once more.
      for (const l of o.lines) if (ids.includes(l.lineId)) {
        l.spoilage = [...new Set([...(l.spoilage ?? []), ...cmd.spoilage])];
        l.packagingDamaged = l.packagingDamaged || cmd.packagingDamaged;
      }
      const approved = o.approval;
      check();
      o.approval = approved; // the door check can only make the result stricter, so the dispatcher's approval stays on the record
      // Another line may still be fine, so look at the lines that travel and not at the offer as a whole.
      const stopped = ids.some((id) => !allowedLineIds(o).includes(id));
      if (stopped) o.approval = null;
      if (stopped || o.ruleReport!.decision !== 'ALLOW') { log(o, from, 'pickup_refused', actor, ctx.now, { decision: o.ruleReport!.decision }); return refuse('rules_not_allow', o); }
      h.counts = { ...cmd.counts }; h.at = ctx.now;
      if (cmd.arrivalHash) o.arrivalCode = { hash: cmd.arrivalHash, attempts: 0, locked: false };
      o.status = 'PICKED_UP';
      return done('pickup_confirmed', { counts: cmd.counts });
    }
    case 'arrive': {
      if (o.claim?.volunteerId !== userId) return refuse('not_your_run');
      const c = o.arrivalCode;
      if (!c || o.arrival) return refuse('wrong_status');
      if (c.locked) return refuse('handover_locked');
      if (!ctx.verifyArrival?.(cmd.code, c.hash)) {
        c.attempts += 1; c.locked = c.attempts >= MAX_CODE_ATTEMPTS;
        log(o, from, 'arrival_code_rejected', actor, ctx.now, { attempts: c.attempts });
        return refuse(c.locked ? 'handover_locked' : 'wrong_code', o, { attemptsLeft: MAX_CODE_ATTEMPTS - c.attempts });
      }
      if (!within(ctx.now)) return refuse('time_not_valid');
      o.arrival = judge(ctx.now, 'code');
      return done('arrived', { arrivedAt: ctx.now, how: 'code', refusedLines: refusedLines(o.arrival) });
    }
    case 'reissueArrivalCode':
      if (o.arrival) return refuse('wrong_status');
      o.arrivalCode = { hash: cmd.codeHash, attempts: 0, locked: false };
      return done('arrival_code_reissued');
    case 'receive': {
      const missing = [['donor', o.donorId], ['receiver', o.receiverId], ['items', o.lines.length > 0], ['count', o.handover?.counts], ['time', o.handover?.at]].filter(([, v]) => !v).map(([k]) => k);
      if (missing.length > 0) return refuse('record_incomplete', current, { missing }); // R11
      // A code beats a memory, so nobody can state another time once the volunteer has typed it.
      if (cmd.arrivedAt !== undefined && (o.arrival || !within(cmd.arrivedAt))) return refuse('time_not_valid');
      if (!within(ctx.now)) return refuse('time_not_valid');
      const arrival = o.arrival ?? judge(cmd.arrivedAt ?? ctx.now, cmd.arrivedAt === undefined ? 'signed' : 'stated'), late = refusedLines(arrival);
      const carried = Object.entries(o.handover!.counts!).filter(([, n]) => n > 0), got: Record<string, ReceivedLine> = {};
      if (cmd.lines && (Object.keys(cmd.lines).length !== carried.length || carried.some(([id]) => !Object.hasOwn(cmd.lines!, id)))) return refuse('count_not_valid');
      for (const [id, n] of carried) {
        const said = cmd.lines?.[id], received = said ? said.received : cmd.result === 'received' ? n : 0, stopped = late.includes(id);
        if (!Number.isInteger(received) || received < 0 || received > n || (received > 0 && cmd.result === 'rejected')) return refuse('count_not_valid');
        if (said && received < n && !stopped && !REFUSE_REASONS.includes(said.reason!)) return refuse('finding_required');
        got[id] = { received, refused: n - received, reason: received === n ? null : stopped ? 'rules' : said?.reason ?? null };
      }
      // Late food is refused whatever anybody signs. Nothing is saved, so the lines that are fine can be signed for next.
      if (late.some((id) => got[id]!.received > 0)) return refuse('rules_not_allow', current, { lines: late, results: arrival.report.results });
      const any = Object.values(got).some((x) => x.received > 0);
      o.arrival = arrival;
      o.receipt = { userId, at: ctx.now, result: any ? 'received' : 'rejected', lines: got };
      o.status = any ? 'RECEIVED' : 'REJECTED';
      return done(any ? 'receipt_confirmed' : 'receipt_rejected', { arrivedAt: arrival.at, how: arrival.how, received: Object.fromEntries(Object.entries(got).map(([id, x]) => [id, x.received])), refusedLines: late });
    }
    case 'flagReceipt': o.receiptOverdue = true; return done('receipt_overdue');
    case 'closeUnconfirmed': {
      if (Date.parse(ctx.now) < Date.parse(receiptDue(o))) return refuse('not_due'); // the charity gets its time first
      if (!CLOSE_REASONS.includes(cmd.reason)) return refuse('finding_required');
      o.closure = { userId, at: ctx.now, reason: cmd.reason };
      o.status = 'CANCELLED'; // never RECEIVED: nobody confirmed that
      return done('closed_without_receipt', { reason: cmd.reason, failure: cmd.reason });
    }
    case 'expire': o.status = 'EXPIRED'; if (cmd.notOffer) o.notOffer = true; return done('expired');
    case 'cancel': o.status = 'CANCELLED'; return done('cancelled');
  }
}

/** How long a volunteer may hold a run before it goes back to the list. A demo choice. */
export const CLAIM_MINUTES = 90;
/** How long a destination has to answer while another one is left to ask. A demo choice. */
export const ANSWER_MINUTES = 20;
/** How long the charity has to sign before the dispatcher is asked to look. A demo choice about paperwork. It says nothing about how long food stays safe. */
export const RECEIPT_MINUTES = 120;
const receiptDue = (o: Offer): string => new Date(Date.parse(o.handover!.at!) + RECEIPT_MINUTES * 60_000).toISOString();
/** What the timer should do next, and when. With no pickup window an offer lasts a day. */
export function dueNext(o: Offer): { at: string; command: 'expire' | 'releaseClaim' | 'flagReceipt' | 'noAnswer' } | null {
  if (FINAL.includes(o.status)) return null;
  if (o.status === 'PICKED_UP') return o.receiptOverdue ? null : { at: receiptDue(o), command: 'flagReceipt' };
  const end = o.pickupWindowEnd ?? new Date(Date.parse(o.capturedAt) + 86_400_000).toISOString();
  if (o.status === 'OFFERED' && o.answerBy && Date.parse(o.answerBy) < Date.parse(end)) return { at: o.answerBy, command: 'noAnswer' };
  const back = o.status === 'CLAIMED' && o.claim ? new Date(Date.parse(o.claim.at) + CLAIM_MINUTES * 60_000).toISOString() : null;
  return back && Date.parse(back) < Date.parse(end) ? { at: back, command: 'releaseClaim' } : { at: end, command: 'expire' };
}
/** Only the fields that differ, as [before, after], so the history shows a correction at a glance. */
export function factsDelta(before: readonly LineFacts[], after: readonly LineFacts[]): Record<string, unknown> {
  const changed: Record<string, Record<string, [unknown, unknown]>> = {};
  for (const l of after) {
    const old = before.find((x) => x.lineId === l.lineId);
    if (!old) continue;
    const diff = (Object.keys(l) as (keyof LineFacts)[]).filter((k) => JSON.stringify(old[k]) !== JSON.stringify(l[k]));
    if (diff.length > 0) changed[l.lineId] = Object.fromEntries(diff.map((k) => [k, [old[k], l[k]]]));
  }
  const only = (x: readonly LineFacts[], y: readonly LineFacts[]) => x.filter((l) => !y.some((m) => m.lineId === l.lineId)).map((l) => l.lineId), added = only(after, before), removed = only(before, after);
  return { ...(Object.keys(changed).length > 0 ? { changed } : {}), ...(added.length > 0 ? { added } : {}), ...(removed.length > 0 ? { removed } : {}) };
}
/** Lines the last report allowed. Blocked lines never travel with the plain ones. */
export const allowedLineIds = (o: Offer): string[] => (o.ruleReport?.lines ?? []).filter((l) => l.decision === 'ALLOW').map((l) => l.lineId);

function runRules(o: Offer, ctx: CommandContext): void {
  o.factsVersion = Math.max(o.factsVersion, ctx.savedVersion ?? 0) + 1; // a version that has a stored result is never used for other facts
  o.approval = null; delete o.answerBy;
  const to = ctx.destinations?.find((d) => d.id === o.receiverId);
  // A place that an admin has closed gets no new food. A run that is already on its way there goes on.
  const receiver = !ctx.destinations ? ctx.receiver : to && (!to.closed || o.status === 'CLAIMED') ? { id: to.id, nonprofit: to.nonprofit } : null;
  const plan = to ? { pickupAt: to.pickupAt, dropoffAt: to.dropoffAt, receiverOpensAt: to.opensAt, receiverClosesAt: to.closesAt } : ctx.plan;
  o.ruleReport = evaluateRules(o.lines, packForCountry(o.countryCode), {
    now: ctx.now, capturedAt: o.capturedAt, timeZone: o.timeZone, ...plan,
    pickupWindowEnd: o.pickupWindowEnd, openWarnings: o.warnings.filter((w) => w.resolvedBy === null), receiver, confirmedByHuman: o.confirmedBy !== null,
  });
  o.status = o.ruleReport.decision === 'ALLOW' ? 'IN_REVIEW' : o.ruleReport.decision === 'HOLD' ? 'ON_HOLD' : 'BLOCKED';
}
/** A new destination starts with a clean page: what another one accepted, and the run there, belong to that one. */
function goTo(o: Offer, id: string | null): void {
  if (o.handover) o.codeTries = Math.max(o.codeTries ?? 0, o.handover.attempts);
  o.receiverId = id; delete o.pickedBy; delete o.answerBy; o.charity = null; o.claim = null; o.handover = null;
}
/** Keeps the destination while it fits, and fills in the nearest one that does. Picks nothing when none fits, and the rules then hold the offer. */
function propose(o: Offer, ctx: CommandContext): void {
  if (!ctx.destinations) return;
  const pack = packForCountry(o.countryCode), open = ctx.destinations.filter((d) => !d.closed), now = open.find((d) => d.id === o.receiverId);
  // A dispatcher's pick stays, although it may not list this food, as long as the food can still arrive.
  if (now && (o.pickedBy ? canArrive(now) : misfits(o, now, pack).length === 0)) return;
  const next = rankDestinations(o, open, pack).find((x) => x.misfits.length === 0)?.to;
  // With one destination there is nothing to choose, so the rules say what is wrong with it.
  if (!next && now && open.length === 1 && takesFood(o.lines, now, pack)) return;
  if ((next?.id ?? null) !== o.receiverId) goTo(o, next?.id ?? null);
}
/** Statuses from which nothing more happens. */
export const CLOSED: readonly Status[] = ['BLOCKED', 'DECLINED', 'RECEIVED', 'REJECTED', 'EXPIRED', 'CANCELLED'];
/** What each role needs to see. A charity sees an offer once it is approved, and a volunteer sees free runs and their own. */
export function canSee(o: Pick<Offer, 'status' | 'approval' | 'claim'>, role: Role, userId: string): boolean {
  if (role === 'charity') return o.approval !== null;
  if (role === 'volunteer') return o.status === 'ACCEPTED' || o.claim?.volunteerId === userId;
  return true;
}
/** Is this offer waiting for the person who is signed in? */
export function isMine(o: Offer, role: Role, me: string): boolean {
  switch (role) {
    case 'donor': return ['CAPTURED', 'NEEDS_INFO', 'READ_BACK', 'ON_HOLD', 'CLAIMED'].includes(o.status);
    case 'dispatcher': return ['IN_REVIEW', 'ON_HOLD'].includes(o.status) || (o.status === 'CLAIMED' && !!o.handover?.locked) || (o.status === 'PICKED_UP' && (!!o.receiptOverdue || (!o.arrival && !!o.arrivalCode?.locked)));
    case 'charity': return o.status === 'OFFERED' || o.status === 'PICKED_UP';
    case 'volunteer': return o.claim?.volunteerId === me && (o.status === 'CLAIMED' || o.status === 'PICKED_UP'); // their run until the charity signs
    default: return false;
  }
}
/** Stating a fact and settling a doubt are both judgements about safety, so a second person approves after either. */
export const needsColleague = (o: Offer, userId: string): boolean => o.confirmedBy?.userId === userId || o.warnings.some((w) => w.resolvedBy === userId);
const isSpoilage = (c: WarningCode) => c === 'possible_mould' || c === 'possible_spoilage';
/** These need someone other than the person offering the food to look at the photo. */
const needsDispatcher = (c: WarningCode) => isSpoilage(c) || c === 'safety_fact_changed';
/** Did the donor edit out something the reader saw that would have blocked the line? A misread is possible, so a dispatcher decides. */
function softened(draft: LineFacts | undefined, l: LineFacts | null, country: string): string | null {
  if (!draft) return null;
  const pack = packForCountry(country);
  if (draft.printedDate?.date && (l?.printedDate?.date !== draft.printedDate.date || l.printedDate.kind !== draft.printedDate.kind)) return 'printedDate';
  const was = kindOf(draft, pack);
  // A filling and a fridge matter on bread, because they stop it being dry. Any other food is asked for its temperature whatever was read.
  if (draft.itemCode === null || KIND_OF[draft.itemCode] === 'dry_bakery') {
    if ((draft.fillings ?? []).some((f) => pack.riskyFillings.includes(f) && !(l?.fillings ?? []).includes(f))) return 'fillings';
    if (draft.needsChilling === true && l?.needsChilling !== true && l?.keptAs !== 'chilled' && l?.keptAs !== 'frozen') return 'needsChilling';
  }
  if (was !== null && was !== 'dry_bakery' && l?.itemCode !== draft.itemCode) return 'itemCode';
  return null;
}
/** One label was read and another was not. A date after the one that was read has to be looked at by a dispatcher. */
function laterThanRead(o: Offer, l: LineFacts): string | null {
  const read = o.warnings.find((w) => w.code === 'label_unreadable' && w.lineId === l.lineId)?.params['read'];
  return typeof read === 'string' && (!l.printedDate?.date || l.printedDate.date > read) ? 'printedDate' : null;
}
/**
 * A person stated the facts while the reader was still at work, so its reading came too late to be the draft.
 * What it saw about safety must reach a dispatcher all the same. Doubts about counts and units are left out: a person has settled those.
 */
export function lateWarnings(o: Offer, read: { lines: LineFacts[]; warnings: { code: WarningCode; lineId: string | null; params: Record<string, string | number> }[] }): Extract<Command, { type: 'raiseWarning' }>[] {
  const here = (id: string | null) => (o.lines.some((l) => l.lineId === id) ? id : null);
  const out = read.warnings.filter((w) => isSpoilage(w.code)).map((w) => ({ ...w, lineId: here(w.lineId) }));
  const stated = o.events.findLast((e) => e.type === 'facts_confirmed')?.actor;
  if (!(stated?.kind === 'human' && stated.role === 'dispatcher')) for (const d of read.lines) {
    const line = o.lines.find((l) => l.lineId === d.lineId), unread = read.warnings.find((w) => w.code === 'label_unreadable' && w.lineId === d.lineId)?.params['read'];
    const field = softened(d, line ?? null, o.countryCode) ?? (typeof unread === 'string' && (!line?.printedDate?.date || line.printedDate.date > unread) ? 'printedDate' : null);
    if (field) out.push({ code: 'safety_fact_changed', lineId: here(d.lineId), params: { field } });
  }
  return out.map((w) => ({ type: 'raiseWarning', ...w }));
}
function settled(code: WarningCode, l: LineFacts | undefined): boolean {
  if (!l) return false;
  switch (code) {
    case 'quantity_conflict': case 'quantity_range': return l.quantity !== null;
    case 'unit_unclear': return l.unit !== null;
    case 'bake_time_ambiguous': return l.bakedAt !== null;
    case 'label_unreadable': return l.printedDate?.kind !== 'unreadable';
    default: return true;
  }
}
function addWarning(o: Offer, code: WarningCode, lineId: string | null, params: Record<string, string | number>, openedBy: Actor['kind']): void {
  if (o.warnings.some((w) => w.code === code && w.lineId === lineId && w.resolvedBy === null)) return;
  o.warnings.push({ id: `w${o.warnings.length + 1}`, code, lineId, params, openedBy, resolvedBy: null, finding: null });
}
function log(o: Offer, from: Status, type: string, actor: Actor, at: string, detail: Record<string, unknown>, assisted = false): void {
  const attribution = actor.kind === 'model' ? 'AI_AGENT' : actor.kind === 'system' ? 'SYSTEM' : assisted ? 'AI_AGENT_ASSISTED' : 'HUMAN';
  o.events.push({ seq: o.events.length + 1, at, actor, type, from, to: o.status, attribution, detail: assisted && o.draftedBy ? { ...detail, draftedBy: `${o.draftedBy.provider}/${o.draftedBy.model}` } : detail });
}
