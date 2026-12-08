// The larger pictures: the Trafon building with its lights coming on, the upset's final position and the
// personality emblems.
import type { YearUpset } from '../../api/types'
import { TrafonFacade } from '../brand/TrafonFacade'
import MiniBoard from '../chess/MiniBoard'
import { FallenKing, Piece, Toppled, type PieceKind } from './art'
import { A } from './Poster'
import type { PersonalityId } from './wrapped'

/** Trafon at dusk: the lights come on, one flicker and then steady. */
export function IntroArt({ lit }: { lit: boolean }) {
  return (
    <div aria-hidden className="relative w-[104%] max-w-none">
      <A anim="rise" delay={200} duration={1000}>
        <TrafonFacade lights="off" className="w-full" />
      </A>
      {lit && (
        <A anim="light" delay={1100} duration={1300} className="absolute inset-0">
          <TrafonFacade lights="on" className="w-full" />
        </A>
      )}
    </div>
  )
}

/** The upset's final position, from the winner's side, or (without moves) a pawn knocking over a king. */
export function UpsetArt({ upset, label }: { upset: YearUpset; label: string }) {
  if (!upset.fen) return <Toppled />
  return (
    <A anim="pop" delay={500} duration={900} className="w-[62cqw] rounded-[2cqw] bg-[var(--wr-hi)] p-[1.6cqw] shadow-[0_3cqw_6cqw_-2cqw_rgb(0_0_0/0.35)]">
      <MiniBoard fen={upset.fen} orientation={upset.winnerWhite ? 'WHITE' : 'BLACK'} lastMove={upset.lastMove} label={label} className="w-full" />
    </A>
  )
}

const EMBLEM: Record<PersonalityId, PieceKind | null> = {
  giantSlayer: 'pawn',
  comebackKid: 'king',
  attacker: 'knight',
  wall: 'rook',
  marathoner: 'bishop',
  onlineWarrior: 'pawn',
  dominator: 'queen',
  regular: null,
  allRounder: null,
}

/** The picture for a chess personality: one big piece in a spotlight (or the building, or the whole set). */
export function Emblem({ id }: { id: PersonalityId }) {
  const kind = EMBLEM[id]
  return (
    <div aria-hidden className="relative flex w-full items-end justify-center">
      <A anim="fade" delay={200} duration={1200} className="absolute bottom-0 left-1/2 h-[70cqw] w-[70cqw] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(243_207_134/0.55),transparent)]" />
      {kind && (
        <A anim="rise" delay={300} duration={1300} className={id === 'giantSlayer' ? 'relative w-[26cqw]' : 'relative w-[46cqw]'}>
          {id === 'onlineWarrior' && (
            <svg viewBox="0 0 100 50" className="absolute -top-[16cqw] left-0 w-full overflow-visible" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round">
              <A as="path" anim="fade" delay={1300} d="M30 40a28 28 0 0 1 40 0" />
              <A as="path" anim="fade" delay={1500} d="M18 28a45 45 0 0 1 64 0" />
              <A as="path" anim="fade" delay={1700} d="M6 16a62 62 0 0 1 88 0" />
            </svg>
          )}
          <Piece kind={kind} className="relative w-full text-[var(--wr-hi)]" />
        </A>
      )}
      {id === 'giantSlayer' && <FallenKing delay={1600} className="relative ml-[20cqw] w-[36cqw] opacity-70" />}
      {id === 'regular' && (
        <A anim="rise" delay={300} duration={1200} className="relative w-full">
          <TrafonFacade lights="on" className="w-full" />
        </A>
      )}
      {id === 'allRounder' && (
        <div className="relative grid w-full grid-cols-6 items-end gap-[1.5cqw]">
          {(['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'] as const).map((k, i) => (
            <A key={k} anim="drop" delay={300 + i * 150}>
              <Piece kind={k} className={i % 2 ? 'w-full' : 'w-full text-[var(--wr-hi)]'} />
            </A>
          ))}
        </div>
      )}
    </div>
  )
}
