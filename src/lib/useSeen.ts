import { useEffect } from 'react'
import { isApplyingRemote } from './account/writes'
import { finishedAt, RESUME_KEY } from './resume'
import { applySeen, playedFilms } from './seen'
import { updateList } from './useList'
import { loadWatched } from './watched'

/** Na janela principal: o que termina no player anda na Minha lista. */
export function useSeen() {
  useEffect(() => {
    const run = () => updateList((list) => applySeen(list, loadWatched(), (key) => finishedAt(key), playedFilms))
    let later: ReturnType<typeof setTimeout> | undefined
    const onStorage = (e: StorageEvent) => {
      if (e.key !== RESUME_KEY && e.key !== null) return
      // veio da conta: espera ela acabar de gravar, senão a mudança da lista não seria enviada
      if (isApplyingRemote()) {
        clearTimeout(later)
        later = setTimeout(run)
      } else run()
    }
    // depois de a conta começar a ouvir as mudanças, senão esta não seria enviada
    later = setTimeout(run)
    window.addEventListener('storage', onStorage)
    return () => {
      clearTimeout(later)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
}
