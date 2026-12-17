import { useEffect, useState } from 'react'
import { Overlay } from './Overlay'
import { AudioHost } from './AudioHost'
import { Dash } from './Dash'
import type { PState, Settings } from './types'

function useData() {
  const [st, setSt] = useState<PState>({ status: 'disconnected' })
  const [s, setS] = useState<Settings | null>(null)
  useEffect(() => {
    window.pl.getSettings().then(setS); window.pl.info().then((i: any) => setSt(i.state))
    const a = window.pl.onState(setSt), b = window.pl.onSettings(setS)
    return () => { a(); b() }
  }, [])
  return { st, s }
}

export function App() {
  const overlay = location.hash === '#overlay', audio = location.hash === '#audio'
  useEffect(() => { document.body.classList.toggle('overlay', overlay) }, [overlay])
  const { st, s } = useData()
  if (!s) return null
  return audio ? <AudioHost s={s} st={st} /> : overlay ? <Overlay s={s} st={st} /> : <Dash s={s} st={st} />
}
