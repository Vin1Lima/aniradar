// O foco do controle remoto: as setas levam ao botão mais perto naquela direção, em qualquer tela, sem a tela
// precisar saber. Marcas no HTML: data-zone="nav" (menu) e "main" (página); data-scope (janela por cima: as
// setas não saem dela); .row-scroll (linha que rola para o lado); data-scroll (caixa que rola para baixo).

export type Dir = 'up' | 'down' | 'left' | 'right'
type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>

interface Options {
  rect?: (el: Element) => Box
  size?: () => { width: number; height: number }
}

const FOCUSABLE = 'a[href]:not([href^="mailto:"]), button, input, select, textarea, [data-focusable]'
/** o que recebe o foco quando uma página abre, do melhor para o pior */
const FIRST = ['[data-focus]', '.btn-big', '.login-field input', '.hero .btn', '.card-link', '.btn-primary']
/** quanto a página pode demorar para mostrar o que procuramos */
const WAIT_MS = 4000
/** folga entre o foco e a borda da tela */
const EDGE = 40

const isText = (el: Element | null): el is HTMLInputElement =>
  !!el && el.tagName === 'INPUT' && ['checkbox', 'radio', 'button', 'submit', 'range'].indexOf((el as HTMLInputElement).type) < 0

function signature(el: Element): string {
  const href = el.getAttribute('href')
  return `${el.tagName}|${href ?? ''}|${href ? '' : (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 60)}`
}

export function createFocus({
  rect = (el) => el.getBoundingClientRect(),
  size = () => ({ width: window.innerWidth, height: window.innerHeight }),
}: Options = {}) {
  /** onde a pessoa estava em cada endereço */
  const memory: Record<string, string> = {}
  let path = location.hash
  let lostAt = 0
  /** a pessoa já usou as setas nesta página: o foco não muda mais sozinho */
  let touched = false
  let editing = false

  const all = (scope: ParentNode, selector: string) => Array.prototype.slice.call(scope.querySelectorAll(selector)) as HTMLElement[]
  const visible = (el: Element) => {
    const r = rect(el)
    return r.width > 0 && r.height > 0
  }
  const enabled = (scope: ParentNode, selector = FOCUSABLE) =>
    all(scope, selector).filter((el) => !(el as HTMLButtonElement).disabled && el.tabIndex >= -1 && el.getAttribute('data-skip') === null)
  const usable = (scope: ParentNode, selector = FOCUSABLE) => enabled(scope, selector).filter(visible)

  const scope = (): HTMLElement => all(document, '[data-scope], [aria-modal="true"]').pop() ?? document.body
  const zoneOf = (el: Element | null) => (el ? el.closest<HTMLElement>('[data-zone]') : null)
  const current = (): HTMLElement | null => {
    const el = document.activeElement as HTMLElement | null
    return el && el !== document.body && scope().contains(el) ? el : null
  }

  /** `loose`: para o lado, vale também quem não está na mesma altura (só dentro de uma janela). */
  function best(from: Box, list: HTMLElement[], dir: Dir, loose = false): HTMLElement | null {
    const across = dir === 'left' || dir === 'right'
    const { width, height } = size()
    let winner: HTMLElement | null = null
    let low = Infinity
    for (const el of list) {
      const to = rect(el)
      if (!(to.width > 0 && to.height > 0)) continue
      const ahead = dir === 'right' ? to.left - from.right : dir === 'left' ? from.left - to.right : dir === 'down' ? to.top - from.bottom : from.top - to.bottom
      const middle = across
        ? (to.left + to.right - from.left - from.right) * (dir === 'right' ? 1 : -1)
        : (to.top + to.bottom - from.top - from.bottom) * (dir === 'down' ? 1 : -1)
      // botões podem encostar um no outro, mas precisam estar mesmo daquele lado
      if (middle <= 0 || ahead < -Math.min(20, (across ? to.width : to.height) / 2)) continue
      const aside = across
        ? Math.max(0, to.top - from.bottom, from.top - to.bottom)
        : Math.max(0, to.left - from.right, from.left - to.right)
      if (across && aside > 0 && !loose) continue
      // o fim de um texto comprido, lá embaixo, não é "o do lado"
      if (loose && (to.bottom <= 0 || to.top >= height)) continue
      // uma capa fora da tela, na linha que rola, não é "a de baixo"
      if (!across && (to.right <= 0 || to.left >= width)) continue
      const offset = across ? Math.abs(to.top + to.bottom - from.top - from.bottom) : Math.abs(to.left - from.left)
      // sem a mesma altura, manda a coluna mais perto; nela, quem está mais perto na altura
      const score = loose ? Math.max(0, ahead) * 3 + aside : Math.max(0, ahead) + aside * 3 + offset * 0.1
      if (score < low) {
        low = score
        winner = el
      }
    }
    return winner
  }

  /** Rola só o necessário para o foco aparecer inteiro, com a linha dele. */
  function reveal(el: HTMLElement) {
    const row = el.closest('.row-scroll')
    if (row) {
      const [r, b] = [rect(el), rect(row)]
      if (r.left < b.left + EDGE) row.scrollLeft += r.left - b.left - EDGE
      else if (r.right > b.right - EDGE) row.scrollLeft += r.right - b.right + EDGE
    }
    const box = el.closest('[data-scroll]')
    const r = rect(el)
    if (box) {
      const b = rect(box)
      if (r.top < b.top + EDGE) box.scrollTop += r.top - b.top - EDGE
      else if (r.bottom > b.bottom - EDGE) box.scrollTop += r.bottom - b.bottom + EDGE
      return
    }
    if (el.closest('[data-scope], [aria-modal="true"], [data-zone="nav"]')) return
    const height = size().height
    const whole = rect(el.closest('.row, .episode, .version') ?? el)
    const target = whole.height > height * 0.8 ? r : whole
    if (target.top < height * 0.12) window.scrollBy(0, Math.round(target.top - height * 0.2))
    else if (target.bottom > height * 0.88) window.scrollBy(0, Math.round(target.bottom - height * 0.75))
  }

  function put(el: HTMLElement) {
    stopEditing()
    // campo de texto com foco abre o teclado da TV; só de leitura, não abre
    if (isText(el)) el.readOnly = true
    el.focus()
    reveal(el)
  }

  function keep(el: HTMLElement) {
    if (scope() !== document.body) return
    const zone = zoneOf(el)
    if (zone?.getAttribute('data-zone') !== 'nav') memory[location.hash] = signature(el)
  }

  const nav = () => all(document, '[data-zone="nav"]')[0]
  const main = () => all(document, '[data-zone="main"]')[0]
  const remembered = (list: HTMLElement[]) => {
    const want = memory[location.hash]
    return want ? list.filter((el) => signature(el) === want)[0] : undefined
  }
  function first(inside: HTMLElement): HTMLElement | undefined {
    for (const selector of FIRST) {
      const found = usable(inside, selector)[0]
      if (found) return found
    }
    return usable(inside)[0]
  }

  function scroll(dir: Dir) {
    if (dir !== 'up' && dir !== 'down') return
    const by = Math.round(size().height * 0.4) * (dir === 'down' ? 1 : -1)
    const here = scope()
    if (here === document.body) return window.scrollBy(0, by)
    const box = here.querySelector('[data-scroll]') ?? here
    box.scrollTop += by
  }

  function move(dir: Dir): void {
    const from = current()
    if (!from) return ensure(true)
    touched = true
    const here = scope()
    const zone = here === document.body ? zoneOf(from) : null
    const inside = zone ?? here
    const row = dir === 'left' || dir === 'right' ? from.closest<HTMLElement>('.row-scroll') : null
    // quem não aparece sai em best(), que já mede: medir duas vezes pesa na TV
    const others = enabled(row ?? inside).filter((el) => el !== from && (zone || !here.contains(zoneOf(el)) || here !== document.body))
    let next = best(rect(from), others, dir)
    // numa janela não há menu ao lado para receber o foco: com colunas de alturas diferentes, a seta para o lado
    // não fazia nada e o controle parecia travado. Nas páginas nada muda
    if (!next && here !== document.body && (dir === 'left' || dir === 'right')) next = best(rect(from), others, dir, true)
    if (!next && zone) {
      const kind = zone.getAttribute('data-zone')
      if (kind === 'nav' && dir === 'right' && main()) {
        const list = usable(main())
        next = remembered(list) ?? first(main()) ?? null
      } else if (kind === 'main' && dir === 'left' && nav()) {
        keep(from)
        next = usable(nav(), '.active')[0] ?? usable(nav())[0] ?? null
      }
    }
    if (!next) return scroll(dir)
    const height = size().height
    const gap = dir === 'down' ? rect(next).top - height : dir === 'up' ? -rect(next).bottom : 0
    // um texto comprido no caminho: rola para dar para ler, e o foco vai na próxima seta
    if (!here.contains(next) || gap > height * 0.6) return scroll(dir)
    put(next)
    keep(next)
  }

  /** O foco nunca se perde: ao abrir uma página ou janela, e quando o botão focado some. */
  function ensure(now = false): void {
    if (location.hash !== path) {
      // só os filtros mudaram ("?genero=…"): é a mesma página
      if (location.hash.split('?')[0] !== path.split('?')[0]) touched = false
      path = location.hash
      lostAt = 0
    }
    const here = scope()
    const from = current()
    const kept = from && (from.hasAttribute('data-holder') || (visible(from) && !(from as HTMLButtonElement).disabled))
    if (kept) {
      lostAt = 0
      // a página ainda estava chegando: o que veio agora pode ser melhor que o que já tinha foco
      if (touched || editing || here !== document.body || memory[path] || !zoneOf(from) || zoneOf(from)!.getAttribute('data-zone') === 'nav') return
      const better = first(main() ?? here)
      if (better && better !== from) put(better)
      return
    }
    if (here !== document.body) {
      const el = first(here)
      if (el) put(el)
      return
    }
    const page = main() ?? here
    const list = usable(page)
    const back = remembered(list)
    if (back) return put(back)
    if (!lostAt) lostAt = Date.now()
    const waited = now || Date.now() - lostAt > WAIT_MS
    if (memory[path] && !waited) return
    const el = first(page)
    if (el) return put(el)
    if (waited && nav()) {
      const link = usable(nav(), '.active')[0] ?? usable(nav())[0]
      if (link) put(link)
    }
  }

  function stopEditing() {
    if (!editing) return
    editing = false
    const el = document.activeElement
    if (!isText(el)) return
    el.readOnly = true
    // tirar e devolver o foco fecha o teclado da TV
    el.blur()
    el.focus()
  }

  const api = {
    /** abre a lista de um <select>: a da TV é pequena e muda de um modelo para outro */
    onSelect: (_el: HTMLSelectElement) => {},
    move,
    ensure,
    /** a tecla OK */
    press() {
      const el = current()
      if (!el) return ensure(true)
      touched = true
      keep(el)
      if (el.tagName === 'SELECT') api.onSelect(el as HTMLSelectElement)
      else if (isText(el)) {
        el.blur()
        el.readOnly = false
        el.focus()
        editing = true
      } else {
        el.click()
        // escolheu no menu: o foco vai para a página que abre
        if (zoneOf(el)?.getAttribute('data-zone') === 'nav') el.blur()
      }
    },
    editing: () => editing && isText(document.activeElement) && !(document.activeElement as HTMLInputElement).readOnly,
    stopEditing,
    remember(at: string, what: string) {
      memory[at] = what
    },
  }
  return api
}

export type Focus = ReturnType<typeof createFocus>
