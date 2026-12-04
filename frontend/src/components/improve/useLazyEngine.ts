import { useCallback, useEffect, useRef, useState } from 'react'
import { Engine } from '../../chess/engine'

export type LazyEngineStatus = 'idle' | 'loading' | 'ready' | 'error'

/**
 * One Stockfish for the page, started the first time something asks for it (analysing games, checking a
 * move) and stopped when the page goes. The engine runs its jobs one at a time, so both can share it.
 */
export function useLazyEngine() {
  const engine = useRef<Promise<Engine> | null>(null)
  const [status, setStatus] = useState<LazyEngineStatus>('idle')

  const get = useCallback((): Promise<Engine> => {
    if (!engine.current) {
      const loading = Engine.load()
      engine.current = loading
      setStatus('loading')
      loading.then(
        () => engine.current === loading && setStatus('ready'),
        () => engine.current === loading && setStatus('error'),
      )
    }
    return engine.current
  }, [])

  useEffect(
    () => () => {
      engine.current?.then(
        (e) => e.terminate(),
        () => {},
      )
      engine.current = null
    },
    [],
  )

  return { status, get }
}

export type LazyEngine = ReturnType<typeof useLazyEngine>
