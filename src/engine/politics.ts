import { type StrategyParams, strategyParams } from './ai';
import type { Attack } from './combat';
import { type FactionState, type Game, NEUTRAL, NONE, type PoliticsSystem, TICK_RATE } from './game';
import type { EventEffect } from './scenario';
import { Terrain } from './terrain';

export type TreatyKind = 'alliance' | 'vassal' | 'ceasefire' | 'pact' | 'tribute';
export type OfferKind = 'alliance' | 'ceasefire' | 'pact' | 'tribute';

export interface Treaty {
  id: number;
  kind: TreatyKind;
  /** For a vassal treaty `a` is the vassal; for tribute `payer` pays `amount` gold a second. */
  a: number;
  b: number;
  since: number;
  until: number;
  payer?: number;
  amount?: number;
}

export const TERMS: Record<OfferKind, { name: string; months: number; breakCost: number; desc: string }> = {
  alliance: {
    name: 'Alliance',
    months: 0,
    breakCost: 25,
    desc: 'No attacks either way. Each side helps when the other is attacked, and armies may march through allied land.',
  },
  ceasefire: { name: 'Ceasefire', months: 12, breakCost: 10, desc: 'Ends a war: no attacks either way for a year.' },
  pact: { name: 'Non-aggression pact', months: 36, breakCost: 15, desc: 'No attacks either way for three years.' },
  tribute: { name: 'Tribute', months: 24, breakCost: 10, desc: 'A much weaker neighbour pays you gold every month for two years and neither side attacks.' },
};

export interface TradeRoute {
  id: number;
  seller: number;
  buyer: number;
  path: number[];
  blockedBy: number;
  raidedUntil: number;
  since: number;
}

/** Salt moved along a working route, per second. */
export const ROUTE_SALT = 1.2;
/** Gold the buyer pays the seller, per second. */
export const ROUTE_PRICE = 1.5;
/** Gold each partner earns from the traffic itself, per second. */
export const ROUTE_COMMERCE = 1;
export const RAID_TROOPS = 400;
const RAID_LOOT = 300;

export type SpyMission = 'reveal' | 'sabotage' | 'unrest';

export const SPY_MISSIONS: Record<SpyMission, { name: string; cost: number; desc: string }> = {
  reveal: { name: 'Count their army', cost: 150, desc: 'Shows their exact troop numbers for six months.' },
  sabotage: { name: 'Sabotage a front', cost: 300, desc: 'Their largest front loses a quarter of its troops; with no front open, a battery is burned.' },
  unrest: { name: 'Stir up unrest', cost: 250, desc: 'Their troop growth falls by 40% for four months.' },
};

export interface Proposal {
  id: number;
  from: number;
  kind: OfferKind;
  reason: string;
  until: number;
}

const WAR_MONTHS = 12;
const START_REPUTATION = 60;

export class Politics implements PoliticsSystem {
  treaties: Treaty[] = [];
  routes: TradeRoute[] = [];
  proposals: Proposal[] = [];
  readonly reputation: number[];
  private readonly opinion = new Map<number, number>();
  private readonly hostile = new Map<number, number>();
  private embargoes: { by: number; target: number; until: number }[] = [];
  private readonly revealed = new Map<number, number>();
  private helpRequests: { ally: number; enemy: number; until: number }[] = [];
  private nextId = 1;
  readonly month: number;

  constructor(private readonly game: Game) {
    this.month = game.sc.core.monthSeconds * TICK_RATE;
    this.reputation = game.factions.map(() => START_REPUTATION);
    const idx = (id: string) => game.factionById(id)?.idx;
    for (const r of game.sc.politics.relations) {
      const a = idx(r.a);
      const b = idx(r.b);
      if (a && b) this.addTreaty(r.kind, a, b, -1);
    }
    for (const t of game.sc.politics.tradeRoutes ?? []) {
      const s = idx(t.seller);
      const b = idx(t.buyer);
      if (s && b) this.openRoute(s, b);
    }
  }

  // --- queries -------------------------------------------------------------

  private key(a: number, b: number) {
    return a < b ? a * 256 + b : b * 256 + a;
  }

  treatyBetween(a: number, b: number): Treaty | undefined {
    return this.treaties.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));
  }

  isAllied(a: number, b: number): boolean {
    const t = this.treatyBetween(a, b);
    return !!t && (t.kind === 'alliance' || t.kind === 'vassal');
  }

  alliesOf(a: number): number[] {
    const out: number[] = [];
    for (const t of this.treaties) {
      if (t.kind !== 'alliance' && t.kind !== 'vassal') continue;
      if (t.a === a) out.push(t.b);
      else if (t.b === a) out.push(t.a);
    }
    return out.filter((x) => this.game.faction(x).alive);
  }

  atWar(a: number, b: number): boolean {
    const h = this.hostile.get(this.key(a, b));
    return h !== undefined && this.game.tick - h < WAR_MONTHS * this.month && !this.treatyBetween(a, b);
  }

  opinionOf(ai: number, other: number): number {
    return this.opinion.get(ai * 256 + other) ?? 0;
  }

  private changeOpinion(ai: number, other: number, delta: number) {
    const k = ai * 256 + other;
    this.opinion.set(k, Math.max(-100, Math.min(100, (this.opinion.get(k) ?? 0) + delta)));
  }

  private changeReputation(f: number, delta: number) {
    this.reputation[f - 1] = Math.max(0, Math.min(100, this.reputation[f - 1] + delta));
  }

  isRevealed(viewer: number, target: number): boolean {
    return (this.revealed.get(viewer * 256 + target) ?? -1) > this.game.tick;
  }

  isEmbargoed(by: number, target: number): boolean {
    return this.embargoes.some((e) => e.by === by && e.target === target && e.until > this.game.tick);
  }

  isBlockaded(f: number): boolean {
    if (this.embargoes.some((e) => e.target === f && e.until > this.game.tick)) return true;
    return this.routes.some((r) => r.buyer === f && (r.blockedBy >= 0 || r.raidedUntil > this.game.tick));
  }

  flowing(r: TradeRoute): boolean {
    const g = this.game;
    const s = g.faction(r.seller);
    const b = g.faction(r.buyer);
    return r.blockedBy < 0 && r.raidedUntil <= g.tick && s.alive && b.alive && s.salt > 20 && b.gold > 5;
  }

  private params(f: FactionState): StrategyParams {
    return strategyParams(this.game.history?.strategyOf(f) ?? 'balanced');
  }

  private adjacent(a: number, b: number): boolean {
    return this.game.adjacency.has(a * 256 + b);
  }

  // --- hooks the engine calls ---------------------------------------------------

  attackBlocked(attacker: number, target: number): string | null {
    if (target === NEUTRAL || target === NONE) return null;
    const t = this.treatyBetween(attacker, target);
    if (!t) return null;
    const name = this.game.faction(target).def.name;
    if (t.kind === 'alliance' || t.kind === 'vassal') return `You are allied with the ${name}. Break the alliance in the Council first.`;
    const term = TERMS[t.kind].name.toLowerCase();
    return `You have a ${term} with the ${name}. Break it in the Council first.`;
  }

  passageFor(attacker: number, target: number): number[] {
    return this.alliesOf(attacker).filter((x) => x !== target && !this.isAllied(x, target));
  }

  onAttackLaunched(a: Attack) {
    if (a.target === NEUTRAL) return;
    const g = this.game;
    const att = a.attacker;
    const def = a.target;
    const fresh = !this.atWar(att, def);
    this.hostile.set(this.key(att, def), g.tick);
    this.changeOpinion(def, att, fresh ? -30 : -2);

    const req = this.helpRequests.find((r) => r.enemy === def && r.until > g.tick && g.faction(att).isPlayer);
    if (req) {
      this.helpRequests = this.helpRequests.filter((r) => r !== req);
      this.changeReputation(att, 4);
      this.changeOpinion(req.ally, att, 20);
      g.emit({ type: 'helpHonoured', faction: att, ally: req.ally });
    }
    if (!fresh) return;

    // Shared defence: the victim's allies join the war.
    for (const ally of this.alliesOf(def)) {
      if (ally === att || this.isAllied(ally, att)) continue;
      const f = g.faction(ally);
      if (f.isPlayer) {
        this.helpRequests.push({ ally: def, enemy: att, until: g.tick + 6 * this.month });
        g.emit({ type: 'allyRequest', faction: ally, ally: def, enemy: att });
        continue;
      }
      if (g.rng.next() > 0.35 + this.params(f).diplomacy * 0.5 || f.troops < 1500) {
        this.changeOpinion(def, ally, -15);
        continue;
      }
      // Only allies that border the aggressor march; distant allies stay out of it.
      const focus = g.adjacency.get(ally * 256 + att);
      if (focus === undefined) continue;
      const result = g.attack(ally, focus, f.troops * 0.3);
      if (typeof result !== 'string') g.emit({ type: 'allyJoined', faction: ally, ally: def, enemy: att });
    }
  }

  tradeIncome(f: FactionState): { gold: number; salt: number } {
    let gold = 0;
    let salt = 0;
    for (const r of this.routes) {
      if (r.seller !== f.idx && r.buyer !== f.idx) continue;
      if (!this.flowing(r)) continue;
      gold += ROUTE_COMMERCE;
      if (r.seller === f.idx) {
        gold += ROUTE_PRICE;
        salt -= ROUTE_SALT;
      } else {
        gold -= ROUTE_PRICE;
        salt += ROUTE_SALT;
      }
    }
    for (const t of this.treaties) {
      if (t.kind !== 'tribute' || !t.amount) continue;
      if (t.payer === f.idx) gold -= t.amount;
      else if (t.a === f.idx || t.b === f.idx) gold += t.amount;
    }
    return { gold, salt };
  }

  step() {
    const g = this.game;
    if (g.tick % 10 === 0) this.expire();
    if (g.tick % 50 === 0) this.updateRoutes();
    if (g.tick % 300 === 150) this.aiDiplomacy();
  }

  private expire() {
    const g = this.game;
    const ended = this.treaties.filter((t) => t.until >= 0 && g.tick >= t.until);
    if (ended.length) {
      this.treaties = this.treaties.filter((t) => !ended.includes(t));
      for (const t of ended) g.emit({ type: 'treatyExpired', kind: t.kind, a: t.a, b: t.b });
    }
    this.proposals = this.proposals.filter((p) => p.until > g.tick);
    for (const r of this.helpRequests) if (r.until <= g.tick && g.player) this.changeOpinion(r.ally, g.player.idx, -10);
    this.helpRequests = this.helpRequests.filter((r) => r.until > g.tick);
    this.embargoes = this.embargoes.filter((e) => e.until > g.tick);
  }

  private updateRoutes() {
    const g = this.game;
    this.routes = this.routes.filter((r) => g.faction(r.seller).alive && g.faction(r.buyer).alive);
    for (const r of this.routes) {
      let blocked = -1;
      for (const c of r.path) {
        if (g.terrain[c] === Terrain.Sea) continue;
        const o = g.owner[c];
        if (o === NEUTRAL || o === NONE || o === r.seller || o === r.buyer) continue;
        if (this.atWar(o, r.seller) || this.atWar(o, r.buyer) || this.isEmbargoed(o, r.buyer)) {
          blocked = o;
          break;
        }
      }
      if (blocked !== r.blockedBy) {
        r.blockedBy = blocked;
        if (blocked >= 0) g.emit({ type: 'tradeBlocked', route: r.id, seller: r.seller, buyer: r.buyer, by: blocked });
      }
    }
  }

  // --- AI diplomacy ---------------------------------------------------------------

  private aiDiplomacy() {
    const g = this.game;
    const yearly = g.tick % 600 === 150;
    for (const f of g.factions) {
      if (!f.alive || f.isPlayer) continue;
      const p = this.params(f);
      if (f.saltShort && !this.routes.some((r) => r.buyer === f.idx)) this.seekSalt(f);
      if (yearly) this.considerBetrayal(f, p);
      if (g.rng.chance(p.spy * 0.5)) this.aiSpy(f);
      this.considerOffers(f, p);
    }
    if (yearly) this.formCoalition();
  }

  private seekSalt(f: FactionState) {
    const g = this.game;
    let best: FactionState | null = null;
    for (const s of g.factions) {
      if (!s.alive || s === f || s.coastCells < 40 || s.salt < 300) continue;
      if (this.atWar(s.idx, f.idx) || this.isEmbargoed(s.idx, f.idx)) continue;
      if (s.isPlayer) continue;
      if (!best || s.salt > best.salt) best = s;
    }
    if (best) this.openRoute(best.idx, f.idx);
    else if (g.player && g.player.alive && !this.isEmbargoed(g.player.idx, f.idx) && !this.atWar(g.player.idx, f.idx) && g.player.coastCells >= 40)
      this.offerToPlayer(f.idx, 'trade', `The ${f.def.name} are short of salt and want to buy yours.`);
  }

  private considerBetrayal(f: FactionState, p: StrategyParams) {
    const g = this.game;
    if (p.treachery <= 0) return;
    if (g.attacks.some((a) => a.attacker === f.idx && a.state === 'advancing')) return;
    for (const t of [...this.treaties]) {
      if (t.a !== f.idx && t.b !== f.idx) continue;
      const partner = g.faction(t.a === f.idx ? t.b : t.a);
      if (t.kind === 'vassal' && t.b === f.idx) continue;
      if (!partner.alive || !this.adjacent(f.idx, partner.idx)) continue;
      if (partner.troops > f.troops * 0.6) continue;
      if (!g.rng.chance(p.treachery * 0.3)) continue;
      this.breakTreaty(f.idx, t, true);
      const focus = g.adjacency.get(f.idx * 256 + partner.idx);
      if (focus !== undefined) g.attack(f.idx, focus, f.troops * 0.5);
      return;
    }
  }

  /** Neighbours of a runaway house band together, as the leagues against Nobunaga did. */
  private formCoalition() {
    const g = this.game;
    const leader = g.leader();
    if (g.share(leader) < 0.18) return;
    const around = g.factions.filter((f) => f.alive && f !== leader && !f.isPlayer && this.adjacent(f.idx, leader.idx) && !this.isAllied(f.idx, leader.idx));
    for (let i = 0; i < around.length; i++)
      for (let j = i + 1; j < around.length; j++) {
        const x = around[i];
        const y = around[j];
        if (this.treatyBetween(x.idx, y.idx) || this.atWar(x.idx, y.idx)) continue;
        const willing = (this.params(x).diplomacy + this.params(y).diplomacy) / 2;
        if (!g.rng.chance(willing * 0.7)) continue;
        this.addTreaty('alliance', x.idx, y.idx, -1);
        g.emit({ type: 'coalition', a: x.idx, b: y.idx, against: leader.idx });
      }
  }

  private considerOffers(f: FactionState, p: StrategyParams) {
    const g = this.game;
    const me = g.player;
    if (!me || !me.alive || this.treatyBetween(f.idx, me.idx)) return;
    // A losing AI at war with the player sues for peace.
    if (this.atWar(f.idx, me.idx) && f.troops < me.troops * 0.6 && g.rng.chance(p.diplomacy * 0.3))
      this.offerToPlayer(f.idx, 'ceasefire', `The ${f.def.name} are losing the war and ask for a ceasefire.`);
    else if (this.opinionOf(f.idx, me.idx) > 25 && this.sharedEnemy(f.idx, me.idx) && g.rng.chance(p.diplomacy * 0.15))
      this.offerToPlayer(f.idx, 'alliance', `The ${f.def.name} share your enemies and propose an alliance.`);
  }

  private offerToPlayer(from: number, kind: OfferKind | 'trade', reason: string) {
    const g = this.game;
    if (!g.player || this.proposals.some((p) => p.from === from)) return;
    if (kind === 'trade') {
      // Salt sales need no negotiation: the player opens the route from the Council.
      g.emit({ type: 'tradeRequest', faction: from, reason });
      return;
    }
    const proposal: Proposal = { id: this.nextId++, from, kind, reason, until: g.tick + 6 * this.month };
    this.proposals.push(proposal);
    g.emit({ type: 'proposal', faction: from, kind, reason, proposal: proposal.id });
  }

  private sharedEnemy(a: number, b: number): boolean {
    const g = this.game;
    for (const f of g.factions) {
      if (!f.alive || f.idx === a || f.idx === b) continue;
      if (this.atWar(a, f.idx) && this.atWar(b, f.idx)) return true;
    }
    const leader = g.leader();
    return leader.idx !== a && leader.idx !== b && g.share(leader) > 0.18 && this.adjacent(a, leader.idx) && this.adjacent(b, leader.idx);
  }

  // --- treaties -------------------------------------------------------------------

  private addTreaty(kind: TreatyKind, a: number, b: number, until: number, payer?: number, amount?: number): Treaty {
    this.treaties = this.treaties.filter((t) => !((t.a === a && t.b === b) || (t.a === b && t.b === a)));
    const t: Treaty = { id: this.nextId++, kind, a, b, since: this.game.tick, until, payer, amount };
    this.treaties.push(t);
    return t;
  }

  /** How willing an AI is to accept an offer, 0..1. Offers at 0.5 or above are accepted. */
  willingness(ai: FactionState, other: FactionState, kind: OfferKind): number {
    const g = this.game;
    const p = this.params(ai);
    const war = this.atWar(ai.idx, other.idx);
    let s = p.diplomacy * 0.6 + (this.reputation[other.idx - 1] - START_REPUTATION) / 100 + this.opinionOf(ai.idx, other.idx) / 200;
    switch (kind) {
      case 'alliance':
        if (war) return 0;
        if (this.sharedEnemy(ai.idx, other.idx)) s += 0.25;
        if (g.share(other) > 0.25) s -= 0.3;
        break;
      case 'pact':
        s += 0.1;
        if (war) s -= 0.15;
        break;
      case 'ceasefire':
        if (!war) return 0;
        s += 0.15 + (other.troops / Math.max(1, ai.troops) - 0.8) * 0.4;
        break;
      case 'tribute':
        if (!this.adjacent(ai.idx, other.idx)) return 0;
        s = 0.2 + (other.troops / Math.max(1, ai.troops) - 2) * 0.5;
        break;
    }
    return Math.max(0, Math.min(1, s));
  }

  propose(from: number, to: number, kind: OfferKind): { accepted: boolean; text: string } {
    const g = this.game;
    const ai = g.faction(to);
    const other = g.faction(from);
    if (this.treatyBetween(from, to)) return { accepted: false, text: `You already have an agreement with the ${ai.def.name}.` };
    const accepted = this.willingness(ai, other, kind) >= 0.5;
    if (!accepted) {
      g.emit({ type: 'offerRefused', faction: to, by: from, kind });
      return { accepted: false, text: `The ${ai.def.name} refuse.` };
    }
    this.enact(from, to, kind);
    return { accepted: true, text: `The ${ai.def.name} agree to a ${TERMS[kind].name.toLowerCase()}.` };
  }

  private enact(from: number, to: number, kind: OfferKind) {
    const g = this.game;
    const months = TERMS[kind].months;
    const until = months ? g.tick + months * this.month : -1;
    if (kind === 'tribute') {
      const payer = g.faction(to);
      const amount = Math.max(1, payer.income.gold * 0.15);
      this.addTreaty('tribute', from, to, until, to, amount);
    } else this.addTreaty(kind, from, to, until);
    this.changeOpinion(to, from, 10);
    g.emit({ type: 'treatySigned', kind, a: from, b: to });
  }

  acceptProposal(id: number): string | null {
    const g = this.game;
    const p = this.proposals.find((x) => x.id === id);
    if (!p || !g.player) return 'That offer has lapsed.';
    this.proposals = this.proposals.filter((x) => x !== p);
    this.enact(p.from, g.player.idx, p.kind);
    return null;
  }

  declineProposal(id: number) {
    const g = this.game;
    const p = this.proposals.find((x) => x.id === id);
    if (!p || !g.player) return;
    this.proposals = this.proposals.filter((x) => x !== p);
    this.changeOpinion(p.from, g.player.idx, -5);
  }

  breakTreaty(by: number, t: Treaty, betrayal = false) {
    const g = this.game;
    const victim = t.a === by ? t.b : t.a;
    const kind: OfferKind = t.kind === 'vassal' ? 'alliance' : t.kind;
    this.treaties = this.treaties.filter((x) => x !== t);
    this.changeReputation(by, -TERMS[kind].breakCost);
    this.changeOpinion(victim, by, -50);
    for (const f of g.factions) if (f.idx !== victim && f.idx !== by) this.changeOpinion(f.idx, by, -10);
    g.emit({ type: betrayal ? 'betrayal' : 'treatyBroken', faction: by, victim, kind: t.kind });
  }

  // --- trade ----------------------------------------------------------------------

  openRoute(seller: number, buyer: number): TradeRoute | string {
    const g = this.game;
    if (this.routes.some((r) => r.seller === seller && r.buyer === buyer)) return 'That route is already open.';
    if (this.isEmbargoed(seller, buyer)) return 'You have placed an embargo on them.';
    const path = this.findPath(g.faction(seller).capital, g.faction(buyer).capital);
    if (!path) return 'No road or sea lane connects your capitals.';
    const r: TradeRoute = { id: this.nextId++, seller, buyer, path, blockedBy: -1, raidedUntil: 0, since: g.tick };
    this.routes.push(r);
    g.emit({ type: 'tradeOpened', route: r.id, seller, buyer });
    return r;
  }

  closeRoute(id: number) {
    this.routes = this.routes.filter((r) => r.id !== id);
  }

  /** Whether an AI will trade salt with another house at all. */
  willTrade(ai: FactionState, other: FactionState): boolean {
    if (this.atWar(ai.idx, other.idx) || this.isEmbargoed(ai.idx, other.idx) || this.isEmbargoed(other.idx, ai.idx)) return false;
    return 0.5 + this.opinionOf(ai.idx, other.idx) / 200 + (this.reputation[other.idx - 1] - START_REPUTATION) / 200 >= 0.4;
  }

  /** The player asks an AI to sell salt to them, or to buy theirs. */
  requestTrade(me: number, ai: number, direction: 'buy' | 'sell'): string | null {
    const g = this.game;
    const other = g.faction(ai);
    if (!this.willTrade(other, g.faction(me))) return `The ${other.def.name} will not trade with you.`;
    const result = direction === 'buy' ? this.openRoute(ai, me) : this.openRoute(me, ai);
    return typeof result === 'string' ? result : null;
  }

  /** Shortest path over land and sea between two cells (4-connected). */
  private findPath(from: number, to: number): number[] | null {
    const g = this.game;
    if (from < 0 || to < 0) return null;
    const prev = new Int32Array(g.n).fill(-1);
    prev[from] = from;
    const queue = [from];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      if (c === to) break;
      const x = c % g.w;
      for (const nb of [x > 0 ? c - 1 : -1, x < g.w - 1 ? c + 1 : -1, c - g.w, c + g.w]) {
        if (nb < 0 || nb >= g.n || prev[nb] >= 0) continue;
        const t = g.terrain[nb];
        if (t === Terrain.Lake || t === Terrain.OffMap) continue;
        prev[nb] = c;
        queue.push(nb);
      }
    }
    if (prev[to] < 0) return null;
    const path: number[] = [];
    for (let c = to; c !== from; c = prev[c]) path.push(c);
    path.push(from);
    return path.reverse();
  }

  canRaid(by: number, r: TradeRoute): string | null {
    const g = this.game;
    if (r.seller === by || r.buyer === by) return 'You cannot raid your own trade.';
    if (r.raidedUntil > g.tick) return 'That route is already disrupted.';
    if (g.faction(by).troops < RAID_TROOPS * 2) return 'Raiding needs a band of troops you can spare.';
    const near = r.path.some((c, i) => i % 3 === 0 && g.terrain[c] !== Terrain.Sea && this.nearOwn(by, c, 6));
    return near ? null : 'The route does not pass near your land.';
  }

  private nearOwn(owner: number, cell: number, r: number): boolean {
    const g = this.game;
    const x0 = cell % g.w;
    const y0 = (cell / g.w) | 0;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (x >= 0 && y >= 0 && x < g.w && y < g.h && g.owner[y * g.w + x] === owner) return true;
      }
    return false;
  }

  raid(by: number, routeId: number): string | null {
    const g = this.game;
    const r = this.routes.find((x) => x.id === routeId);
    if (!r) return 'That route no longer exists.';
    const err = this.canRaid(by, r);
    if (err) return err;
    const raider = g.faction(by);
    raider.troops -= RAID_TROOPS;
    const seller = g.faction(r.seller);
    const buyer = g.faction(r.buyer);
    const loot = Math.min(RAID_LOOT, seller.gold * 0.15 + buyer.gold * 0.15);
    seller.gold -= loot / 2;
    buyer.gold -= loot / 2;
    raider.gold += loot;
    r.raidedUntil = g.tick + 6 * this.month;
    for (const victim of [r.seller, r.buyer]) {
      this.hostile.set(this.key(by, victim), g.tick);
      this.changeOpinion(victim, by, -20);
    }
    this.changeReputation(by, -5);
    g.emit({ type: 'raid', faction: by, route: r.id, seller: r.seller, buyer: r.buyer, loot: Math.round(loot) });
    return null;
  }

  // --- spies ----------------------------------------------------------------------

  spyChance(by: number, target: number): number {
    const g = this.game;
    return Math.max(0.15, Math.min(0.9, 0.6 + g.bonus(g.faction(by), 'spy') - g.bonus(g.faction(target), 'spy') * 0.5));
  }

  spy(by: number, target: number, mission: SpyMission): { ok: boolean; caught: boolean } | string {
    const g = this.game;
    const f = g.faction(by);
    const t = g.faction(target);
    if (!t.alive || target === by) return 'Choose a rival house.';
    const cost = SPY_MISSIONS[mission].cost;
    if (f.gold < cost) return 'Not enough gold.';
    f.gold -= cost;
    const ok = g.rng.chance(this.spyChance(by, target));
    let caught = false;
    if (ok) {
      if (mission === 'reveal') this.revealed.set(by * 256 + target, g.tick + 6 * this.month);
      else if (mission === 'unrest') g.addModifier(t, { id: 'unrest', label: 'Unrest', growth: -0.4, until: g.tick + 4 * this.month });
      else this.sabotage(t);
    } else if (g.rng.chance(0.6)) {
      caught = true;
      this.changeReputation(by, -8);
      this.changeOpinion(target, by, -30);
    }
    g.emit({ type: 'spy', faction: by, target, mission, ok, caught });
    return { ok, caught };
  }

  private sabotage(t: FactionState) {
    const g = this.game;
    const front = g.attacks.filter((a) => a.attacker === t.idx && a.state !== 'withdrawing').sort((x, y) => y.troops - x.troops)[0];
    if (front) {
      const lost = front.troops * 0.25;
      front.troops -= lost;
      front.attackerLosses += lost;
      return;
    }
    const battery = g.buildings.find((b) => b.owner === t.idx && b.kind === 'battery');
    if (battery) g.destroyBuilding(battery);
  }

  private aiSpy(f: FactionState) {
    const g = this.game;
    const rivals = g.neighboursOf(f.idx).filter((n) => n !== NEUTRAL && n !== NONE && this.atWar(f.idx, n));
    if (!rivals.length || f.gold < 400) return;
    const target = g.rng.pick(rivals);
    this.spy(f.idx, target, g.rng.chance(0.5) ? 'sabotage' : 'unrest');
  }

  // --- scenario events --------------------------------------------------------------

  applyEffect(e: EventEffect) {
    const g = this.game;
    const idx = (id: string) => g.factionById(id)?.idx;
    if (e.type === 'alliance') {
      const a = idx(e.a);
      const b = idx(e.b);
      if (!a || !b || !g.faction(a).alive || !g.faction(b).alive || this.atWar(a, b)) return;
      const me = g.player?.idx;
      if (a === me || b === me) {
        const other = a === me ? b : a;
        this.offerToPlayer(other, 'alliance', `As in history, the ${g.faction(other).def.name} propose an alliance.`);
      } else this.addTreaty('alliance', a, b, -1);
    } else if (e.type === 'breakAlliance') {
      const a = idx(e.a);
      const b = idx(e.b);
      if (!a || !b) return;
      const t = this.treatyBetween(a, b);
      if (!t || (t.kind !== 'alliance' && t.kind !== 'vassal')) return;
      const betrayer = e.betrayer ? idx(e.betrayer) : undefined;
      const breaker = betrayer ?? (g.faction(a).isPlayer ? b : a);
      if (g.faction(breaker).isPlayer) return;
      this.breakTreaty(breaker, t, !!betrayer);
    } else if (e.type === 'embargo') {
      const target = idx(e.target);
      if (!target) return;
      for (const id of e.by) {
        const by = idx(id);
        if (!by || g.faction(by).isPlayer) continue;
        this.routes = this.routes.filter((r) => !(r.seller === by && r.buyer === target));
        this.embargoes.push({ by, target, until: g.tick + 36 * this.month });
        g.emit({ type: 'embargo', faction: by, target });
      }
    }
  }

  /** Player-imposed embargo: closes the route and keeps it closed for three years. */
  embargo(by: number, target: number) {
    const g = this.game;
    this.routes = this.routes.filter((r) => !(r.seller === by && r.buyer === target));
    this.embargoes.push({ by, target, until: g.tick + 36 * this.month });
    this.changeOpinion(target, by, -25);
    g.emit({ type: 'embargo', faction: by, target });
  }
}
