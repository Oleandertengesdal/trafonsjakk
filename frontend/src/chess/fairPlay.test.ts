import { describe, expect, it } from 'vitest'
import { positions, reviewGame, type PositionEval } from './analysis'
import { engineAccess, getLocks, positionKey, readyLocks, setLocks, settledLocks, withheldEvals } from './fairPlay'
import { sha256Hex } from './sha256'

/**
 * The same FENs and keys as the server's PositionKeyTest (backend/src/test/java/no/trafonsjakk/chess): the
 * website and the server must agree on every key. Change both together.
 */
const SHARED_VECTORS: [fen: string, key: string][] = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', '590555c8ebfb2ec8067345477efc61e5'],
  ['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', '44cb2e0399471f744e1c98bc59eff831'],
  ['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', '44cb2e0399471f744e1c98bc59eff831'],
  ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', '68ca1e5ebb57f9ed9f886df6cd9788f5'],
  ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w - - 6 5', '68ca1e5ebb57f9ed9f886df6cd9788f5'],
  ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 2 3', '78c8b3995dd43da338a4fec41e2e2e27'],
  ['r1bqk2r/2ppbppp/p1n2n2/1p2p3/B3P3/5N2/PPPP1PPP/RNBQR1K1 w kq - 0 7', 'a7f606a73d5f78e5cbc7fdc7faa1ba74'],
  ['rnbq1rk1/ppp1bpp1/4pn1p/3p2B1/2PP4/2N1PN2/PP3PPP/R2QKB1R w KQ - 0 7', '178f15b9730e8b54d18872352e7a3be5'],
]

describe('positionKey', () => {
  it.each(SHARED_VECTORS)('%s → %s, as on the server', (fen, key) => {
    expect(positionKey(fen)).toBe(key)
  })

  it('is SHA-256 (the standard test vectors)', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1')
    expect(sha256Hex('x'.repeat(1000))).toBe('44f8354494a5ba03ba1792a8d3e9c534c47a9181980fde7a3f44b06ef2ae7c7f') // several blocks
  })

  it('ignores castling rights, en passant and the move counters, not the side to move', () => {
    const [direct] = positions(['e4', 'e5', 'Nf3', 'Nc6']).slice(-1)
    const [walked] = positions(['e4', 'e5', 'Ke2', 'Ke7', 'Ke1', 'Ke8', 'Nf3', 'Nc6']).slice(-1)
    expect(walked.fen).not.toBe(direct.fen)
    expect(positionKey(walked.fen)).toBe(positionKey(direct.fen))
    expect(positionKey(direct.fen.replace(' w ', ' b '))).not.toBe(positionKey(direct.fen))
  })
})

describe('the gate', () => {
  const [start, afterE4] = positions(['e4']).map((p) => p.fen)

  it('is closed until the list has come, and when it can’t be fetched', async () => {
    setLocks({ status: 'checking' })
    expect(engineAccess(start)).toBe('checking')
    setLocks({ status: 'unavailable' })
    expect(engineAccess(start)).toBe('unavailable')
    setLocks(readyLocks('v1', [positionKey(afterE4)]))
    expect(engineAccess(start)).toBe('open')
    expect(engineAccess(afterE4)).toBe('locked')
    expect(await settledLocks()).toBe(getLocks())
  })

  it('withholds evaluations of locked positions, and everything before the list has come', () => {
    const evals: PositionEval[] = [
      { score: { cp: 20 }, best: 'e2e4' },
      { score: { cp: 30 }, best: 'e7e5' },
    ]
    expect(withheldEvals(evals, [start, afterE4], { status: 'checking' })).toEqual([null, null])
    expect(withheldEvals(evals, [start, afterE4], readyLocks('v1', [positionKey(afterE4)]))).toEqual([evals[0], null])
    expect(withheldEvals(evals, [start, afterE4], readyLocks('v2', []))).toEqual(evals)
  })
})

describe('a review with positions left out', () => {
  it('says nothing about the moves into and out of them, and counts them', () => {
    const sans = ['e4', 'e5', 'Nf3']
    const evals = [{ score: { cp: 20 }, best: 'e2e4' }, { score: { cp: 400 }, best: 'd7d5' }, null, { score: { cp: 30 }, best: null }]
    const review = reviewGame(sans, evals)
    expect(review.withheld).toBe(1)
    expect(review.moves.map((m) => m.analysed)).toEqual([true, false, false])
    expect(review.moves[1]).toMatchObject({ judgement: null, bestSan: null })
    expect(review.moves[2]).toMatchObject({ judgement: null, bestSan: null })
    expect(review.black.moves).toBe(0)
    expect(review.white.moves).toBe(1)
  })
})
