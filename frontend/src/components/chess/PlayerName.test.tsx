import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { firstName, nameParts, plainName } from '../../lib/names'
import { PlayerName } from './PlayerName'

const OSKAR = 'Oskar "P står for Passant" Rasmussen'
const ERLEND = 'Erlend “noob slayer” Indrelid'
const LONG_WORD = 'Wolfeschlegelsteinhausenbergerdorffvoral'

describe('nameParts', () => {
  it('splits out a quoted nickname, in straight, curly or Norwegian quotes', () => {
    expect(nameParts(OSKAR)).toMatchObject({ plain: 'Oskar Rasmussen', nickname: 'P står for Passant', quoted: '"P står for Passant"' })
    expect(nameParts(ERLEND)).toMatchObject({ plain: 'Erlend Indrelid', nickname: 'noob slayer' })
    expect(nameParts('Kari «Dronninga» Nordmann')).toMatchObject({ plain: 'Kari Nordmann', nickname: 'Dronninga' })
  })

  it('leaves names without a nickname, and apostrophes inside names, alone', () => {
    expect(nameParts('Ingrid Solberg')).toMatchObject({ plain: 'Ingrid Solberg', nickname: null })
    expect(nameParts("Conor O'Neil")).toMatchObject({ plain: "Conor O'Neil", nickname: null })
    expect(nameParts(LONG_WORD)).toMatchObject({ plain: LONG_WORD, nickname: null })
  })

  it('handles a nickname at the start or the end, and a name that is only a nickname', () => {
    expect(plainName('"Sjakkguden" Erlend')).toBe('Erlend')
    expect(plainName('Erlend "Sjakkguden"')).toBe('Erlend')
    expect(plainName('"Sjakkguden"')).toBe('"Sjakkguden"')
  })

  it('finds the first name past a nickname', () => {
    expect(firstName(OSKAR)).toBe('Oskar')
    expect(firstName('"Sjakkguden" Erlend Indrelid')).toBe('Erlend')
    expect(firstName(LONG_WORD)).toBe(LONG_WORD)
  })
})

describe('PlayerName', () => {
  it('wraps by default: the whole name, breakable anywhere, no tooltip needed', () => {
    render(<PlayerName name={OSKAR} />)
    const el = screen.getByText(OSKAR)
    expect(el.className).toContain('[overflow-wrap:anywhere]')
    expect(el.className).toContain('min-w-0')
    expect(el).not.toHaveAttribute('title')
  })

  it('on one line: truncates with an ellipsis and puts the full name in the tooltip', () => {
    render(<PlayerName name={LONG_WORD} fit="line" />)
    const el = screen.getByText(LONG_WORD)
    expect(el.className).toContain('truncate')
    expect(el).toHaveAttribute('title', LONG_WORD)
  })

  it('clamped: two lines at most, full name in the tooltip', () => {
    render(<PlayerName name={OSKAR} fit="clamp" />)
    const el = screen.getByText(OSKAR)
    expect(el.className).toContain('line-clamp-2')
    expect(el.className).not.toMatch(/\bblock\b/)
    expect(el).toHaveAttribute('title', OSKAR)
  })

  it('can leave the nickname out, keeping it in the tooltip', () => {
    render(<PlayerName name={OSKAR} nickname="hide" />)
    const el = screen.getByText('Oskar Rasmussen')
    expect(el).toHaveAttribute('title', OSKAR)
    expect(screen.queryByText(/Passant/)).toBeNull()
  })

  it('can put the nickname on a quieter line of its own', () => {
    render(<PlayerName name={OSKAR} nickname="below" fit="line" />)
    expect(screen.getByText('Oskar Rasmussen').className).toContain('truncate')
    const nick = screen.getByText('"P står for Passant"')
    expect(nick.className).toContain('text-muted')
    expect(nick.className).toContain('truncate')
    expect(nick.parentElement).toHaveAttribute('title', OSKAR)
  })

  it('shows a name without a nickname the same way whatever the nickname mode', () => {
    const { rerender } = render(<PlayerName name="Ingrid Solberg" nickname="below" />)
    expect(screen.getByText('Ingrid Solberg')).not.toHaveAttribute('title')
    rerender(<PlayerName name="Ingrid Solberg" nickname="hide" />)
    expect(screen.getByText('Ingrid Solberg')).not.toHaveAttribute('title')
  })
})
