import { GARRISON_PER_CELL, SETTLE_TICKS, isOverextended } from '../engine/combat';
import { BUILDINGS, type Game, NEUTRAL } from '../engine/game';
import { TERRAIN } from '../engine/terrain';
import { useUi } from '../game/store';
import { ownerName } from './actions';
import { relationLabel } from './CouncilPanel';
import { approx, fmt } from './format';
import { Note, Row, Sheet } from './Sheet';
import { Seal } from './Seal';

export function DetailPanel({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const selected = useUi((s) => s.selected);
  const selectedFront = useUi((s) => s.selectedFront);
  const clear = useUi((s) => s.clearSelection);
  const openModal = useUi((s) => s.openModal);

  if (selectedFront >= 0) return <FrontDetail game={game} id={selectedFront} onClose={clear} />;
  if (selected < 0) return null;

  const province = game.provinceAt(selected);
  const owner = game.owner[selected];
  const me = game.player!;
  const terrain = TERRAIN[game.terrain[selected]];
  const neutralInfo = province ? game.sc.core.neutral.provinces[province.id] : undefined;
  const buildingId = game.buildingAt[selected];
  const building = buildingId >= 0 ? game.buildings.find((b) => b.id === buildingId) : undefined;
  const holderFront = game.capturedBy[selected] >= 0 ? game.attackById.get(game.capturedBy[selected]) : undefined;
  const faction = owner !== NEUTRAL ? game.faction(owner) : null;
  const revealed = faction && (faction.isPlayer || game.politics?.isRevealed?.(me.idx, owner));

  return (
    <Sheet title={province?.name ?? 'Open ground'} kanji={province?.kanji} onClose={clear} testId="detail">
      <div className="mb-2 flex items-center gap-3">
        {faction ? <Seal text={faction.def.kanji} color={faction.def.color} size={34} /> : <Seal text="地" color="#8a7a55" size={34} />}
        <div className="leading-tight">
          <div className="font-display text-[17px] font-bold">{ownerName(game, owner)}</div>
          <div className="text-[12px] text-lacquer-soft">
            {faction ? (faction.isPlayer ? 'Your land' : (game.history?.leaderName?.(faction) ?? '')) : (neutralInfo?.holder ?? 'Unaligned local lords')}
          </div>
        </div>
        {faction && !faction.isPlayer && game.history && (
          <button className="ml-auto rounded-full px-3 py-1 text-[13px] font-medium ring-1 ring-lacquer/40 hover:bg-lacquer/10" onClick={() => openModal({ kind: 'leader', faction: faction.def.id })}>
            Leader
          </button>
        )}
      </div>
      <div className="ink-rule" />
      <Row label="Terrain">{terrain?.name ?? '—'}</Row>
      {terrain && (
        <p className="pb-1 text-[13px] leading-snug text-lacquer-soft">
          {terrain.hint} Attackers pay ×{terrain.defence.toFixed(2)} and move at {Math.round(terrain.speed * 100)}% speed.
        </p>
      )}
      {faction ? (
        <>
          {!faction.isPlayer && <Row label="With you">{relationLabel(game, me.idx, faction.idx).text}</Row>}
          <Row label="Troops">{revealed ? fmt(faction.troops) : approx(faction.troops)}</Row>
          <Row label="Land held">{Math.round(game.share(faction) * 100)}% of the map</Row>
          {!revealed && <p className="text-[12px] text-lacquer-soft">Enemy numbers are estimates.</p>}
        </>
      ) : (
        <Row label="Defenders">{Math.round(game.neutralDensityAt(selected))} per cell, they never grow</Row>
      )}
      {building && (
        <Note>
          {BUILDINGS[building.kind].name}: {BUILDINGS[building.kind].desc}
        </Note>
      )}
      {holderFront && (
        <Note tone="warn">
          Unsettled ground, held by the {ownerName(game, holderFront.attacker)} garrison. If that front is overextended, taking it back costs far less.
        </Note>
      )}
      {owner === me.idx && <p className="mt-1 text-[13px] text-lacquer-soft">Use Build to put a city, market or post here.</p>}
    </Sheet>
  );
}

function FrontDetail({ game, id, onClose }: { game: Game; id: number; onClose: () => void }) {
  const a = game.attackById.get(id);
  if (!a) {
    return (
      <Sheet title="Front closed" onClose={onClose}>
        <p className="text-[14px]">This front has ended. Its record is in the Chronicle if it was a major battle.</p>
      </Sheet>
    );
  }
  const me = game.player!;
  const mine = a.attacker === me.idx;
  const over = isOverextended(game, a);
  const held = a.garrisonCells * GARRISON_PER_CELL;
  const settleMonths = ((SETTLE_TICKS / 10) / game.sc.core.monthSeconds).toFixed(0);
  const title = mine ? `Front against ${ownerName(game, a.target)}` : `${ownerName(game, a.attacker)} front`;
  const states = { advancing: 'Advancing', holding: 'Holding its gains', withdrawing: 'Withdrawing' };

  return (
    <Sheet title={title} onClose={onClose} testId="front-detail">
      <Row label="Status">{states[a.state]}</Row>
      <Row label="Troops in the field">{mine ? fmt(a.troops) : approx(a.troops)}</Row>
      <Row label="Cells taken">{a.taken}</Row>
      <Row label="Unsettled cells">
        {a.garrisonCells} <span className="text-lacquer-soft">({fmt(held)} troops holding them)</span>
      </Row>
      <Row label="Losses so far">{fmt(a.attackerLosses)}</Row>
      {over ? (
        <Note tone="warn">
          Overextended: most of this front is tied up holding new ground. {mine ? 'A counter-attack would retake it cheaply. Withdraw to save the troops, or wait for the ground to settle.' : 'Strike its stippled ground now: every cell costs far less and kills part of its garrison.'}
        </Note>
      ) : (
        <Note>New ground settles after about {settleMonths} months; until then it can be retaken cheaply.</Note>
      )}
      {mine && (
        <p className="text-[13px] text-lacquer-soft">
          Withdrawing brings the troops home after a short march, minus a rearguard loss, and gives up every unsettled cell.
        </p>
      )}
    </Sheet>
  );
}
