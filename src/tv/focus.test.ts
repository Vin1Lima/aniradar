// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createFocus } from './focus'

/** Cada elemento diz onde está em data-box="esquerda topo largura altura" (o jsdom não calcula tela). */
const rect = (el: Element) => {
  const [left, top, width, height] = (el.getAttribute('data-box') ?? '0 0 0 0').split(' ').map(Number)
  return { left, top, right: left + width, bottom: top + height, width, height } as DOMRect
}
const focus = () => document.activeElement?.id
let f: ReturnType<typeof createFocus>
const page = (html: string) => {
  document.body.innerHTML = html
  f = createFocus({ rect, size: () => ({ width: 1920, height: 1080 }) })
}
const at = (id: string) => document.getElementById(id)!.focus()

beforeEach(() => {
  location.hash = '#/'
  window.scrollBy = vi.fn() as never
})
afterEach(() => void (document.body.innerHTML = ''))

const HOME = `
  <nav data-zone="nav"><a id="n1" href="#/" data-box="0 100 200 60"></a><a id="n2" class="active" href="#/a" data-box="0 200 200 60"></a></nav>
  <main data-zone="main">
    <div class="row-scroll"><a id="a1" href="#1" data-box="250 100 200 300"></a><a id="a2" href="#2" data-box="500 100 200 300"></a><a id="a9" href="#9" data-box="2500 100 200 300"></a></div>
    <div class="row-scroll"><a id="b1" href="#3" data-box="250 500 200 300"></a><a id="b2" href="#4" data-box="500 500 200 300"></a></div>
    <button id="off" disabled data-box="750 500 200 60"></button><button id="hidden" data-box="0 0 0 0"></button>
  </main>`

it('anda pelas capas nas quatro direções', () => {
  page(HOME)
  at('a1')
  f.move('right')
  expect(focus()).toBe('a2')
  f.move('down')
  expect(focus()).toBe('b2')
  f.move('left')
  expect(focus()).toBe('b1')
  f.move('up')
  expect(focus()).toBe('a1')
  // fim da linha: não salta para outra linha
  at('b2')
  f.move('right')
  expect(focus()).toBe('b2')
})

it('para a esquerda da primeira capa abre o menu na página atual, e a direita volta para a mesma capa', () => {
  page(HOME)
  at('a1')
  f.move('down')
  f.move('left')
  expect(focus()).toBe('n2')
  f.move('up')
  expect(focus()).toBe('n1')
  f.move('right')
  expect(focus()).toBe('b1')
})

it('subir e descer não vão para uma capa que está fora da tela', () => {
  page(`<main data-zone="main"><a id="x" href="#1" data-box="1700 500 200 200"></a>
    <a id="far" href="#2" data-box="2100 100 200 300"></a><a id="near" href="#3" data-box="1200 100 200 300"></a></main>`)
  at('x')
  f.move('up')
  expect(focus()).toBe('near')
})

it('com uma janela aberta, as setas não saem dela', () => {
  page(HOME + `<div data-scope><button id="d1" data-box="800 400 200 60"></button><button id="d2" data-box="1050 400 200 60"></button></div>`)
  f.ensure()
  expect(focus()).toBe('d1')
  f.move('left')
  f.move('up')
  expect(focus()).toBe('d1')
  f.move('right')
  expect(focus()).toBe('d2')
})

it('o foco nunca se perde: some o elemento, volta para o último da página', () => {
  page(HOME)
  at('a1')
  f.move('right')
  document.getElementById('a2')!.remove()
  f.ensure()
  // o lembrado não existe mais: a primeira capa
  vi.useFakeTimers()
  vi.setSystemTime(Date.now() + 10_000)
  f.ensure()
  expect(focus()).toBe('a1')
  vi.useRealTimers()
})

it('voltando a uma página, o foco volta para onde estava', () => {
  page(HOME)
  at('b1')
  f.move('right')
  location.hash = '#/titulo'
  document.querySelector('main')!.innerHTML = '<button id="t1" class="btn-big" data-box="300 300 200 60">Assistir</button>'
  f.ensure()
  expect(focus()).toBe('t1')
  location.hash = '#/'
  page(HOME)
  // outro objeto na vida real é o mesmo: a memória é por endereço
  f.remember('#/', 'A|#4|')
  f.ensure()
  expect(focus()).toBe('b2')
})

it('página ainda carregando: espera em vez de pular para o menu', () => {
  page('<nav data-zone="nav"><a id="n1" href="#/" data-box="0 100 200 60"></a></nav><main data-zone="main"></main>')
  f.ensure()
  expect(focus()).toBe('')
  document.querySelector('main')!.innerHTML = '<a id="c" class="card-link" href="#1" data-box="300 100 200 300"></a>'
  f.ensure()
  expect(focus()).toBe('c')
})

it('o botão de continuar chega depois e pega o foco, se a pessoa ainda não mexeu', () => {
  page('<main data-zone="main"><button id="add" data-box="300 100 200 60"></button></main>')
  f.ensure()
  expect(focus()).toBe('add')
  const big = '<button id="go" class="btn btn-big" data-box="300 300 200 60"></button>'
  document.querySelector('main')!.insertAdjacentHTML('beforeend', big)
  f.ensure()
  expect(focus()).toBe('go')
  f.move('up')
  f.ensure()
  expect(focus()).toBe('add')
})

it('os filmes chegaram antes do destaque: o foco sobe para ele quando aparece', () => {
  page('<main data-zone="main"><a id="film" class="card-link" href="#f" data-box="300 1800 200 300"></a></main>')
  f.ensure()
  expect(focus()).toBe('film')
  document.querySelector('main')!.insertAdjacentHTML('afterbegin', '<section class="hero"><a id="hero" class="btn" href="#h" data-box="300 300 200 60"></a></section>')
  f.ensure()
  expect(focus()).toBe('hero')
})

it('escolher um filtro muda o endereço, mas não tira o foco do filtro', () => {
  location.hash = '#/filmes'
  page('<main data-zone="main"><select id="s" data-box="300 100 200 60"></select><button id="x" data-box="600 100 200 60"></button></main>')
  at('x')
  f.move('left')
  location.hash = '#/filmes?genero=Drama'
  document.querySelector('main')!.insertAdjacentHTML('beforeend', '<a id="c" class="card-link" href="#1" data-box="300 300 200 300"></a>')
  f.ensure()
  expect(focus()).toBe('s')
})

it('nos Termos, a seta rola o texto em vez de saltar para o link do fim', () => {
  page(`<div aria-modal="true" id="sheet"><button id="close" data-box="1700 50 150 60"></button>
    <a id="mail" href="mailto:a@b.c" data-box="300 900 200 40"></a><a id="end" href="#/privacidade" data-box="300 4000 200 40"></a></div>`)
  at('close')
  f.move('down')
  expect(focus()).toBe('close')
  expect(document.getElementById('sheet')!.scrollTop).toBeGreaterThan(0)
})

it('chegar num campo de texto não abre o teclado; OK abre, e sair fecha', () => {
  page('<main data-zone="main"><button id="b" data-box="300 100 200 60"></button><input id="i" data-box="300 200 200 60"></main>')
  at('b')
  f.move('down')
  const input = document.getElementById('i') as HTMLInputElement
  expect(focus()).toBe('i')
  expect(input.readOnly).toBe(true)
  expect(f.editing()).toBe(false)
  f.press()
  expect(input.readOnly).toBe(false)
  expect(f.editing()).toBe(true)
  f.stopEditing()
  expect(input.readOnly).toBe(true)
  expect(focus()).toBe('i')
})

it('OK clica em botão e abre a lista grande no select', () => {
  page('<main data-zone="main"><button id="b" data-box="300 100 200 60"></button><select id="s" data-box="300 200 200 60"></select></main>')
  const click = vi.fn()
  const open = vi.fn()
  document.getElementById('b')!.addEventListener('click', click)
  f.onSelect = open
  at('b')
  f.press()
  expect(click).toHaveBeenCalledTimes(1)
  at('s')
  f.press()
  expect(open).toHaveBeenCalledWith(document.getElementById('s'))
})

it('sem nada para focar naquela direção, a página rola (textos longos)', () => {
  page('<main data-zone="main"><button id="b" data-box="300 100 200 60"></button></main>')
  at('b')
  f.move('down')
  expect(window.scrollBy).toHaveBeenCalled()
  expect(focus()).toBe('b')
})

/** O menu "Áudio e legendas": três colunas de alturas diferentes, dentro de uma janela. */
const MENU = `<div data-scope>
    <button id="a1" data-box="96 500 432 60"></button><button id="a2" data-box="96 570 432 60"></button>
    <button id="s1" data-box="582 500 432 60"></button><button id="s2" data-box="582 570 432 60"></button>
    <button id="s3" data-box="582 640 432 60"></button><button id="s4" data-box="582 710 432 60"></button>
    <button id="c1" data-box="1068 500 170 56"></button><button id="c2" data-box="1450 500 160 56"></button>
    <button id="c3" data-box="1068 600 140 50"></button>
  </div>`

it('numa janela, sem ninguém na mesma altura, esquerda e direita vão para o mais perto da coluna ao lado', () => {
  page(HOME + MENU)
  at('s4')
  f.move('left')
  expect(focus()).toBe('a2')
  // na mesma altura continua valendo o vizinho de sempre
  f.move('right')
  expect(focus()).toBe('s2')
  at('s4')
  f.move('right')
  expect(focus()).toBe('c3')
  // a coluna ao lado ganha de uma mais longe, mesmo com alguém de lá quase na mesma altura
  page(MENU.replace('</div>', '<button id="far" data-box="96 920 432 60"></button><button id="low" data-box="1068 850 140 50"></button></div>'))
  at('low')
  f.move('left')
  expect(focus()).toBe('s4')
})

it('numa janela, o que está fora da tela não entra nessa conta', () => {
  page(`<div aria-modal="true"><button id="close" data-box="1700 50 150 60"></button><a id="end" href="#/privacidade" data-box="300 4000 200 40"></a></div>`)
  at('close')
  f.move('left')
  expect(focus()).toBe('close')
})

it('numa página, esquerda e direita continuam só na mesma altura', () => {
  page(`<main data-zone="main">${MENU.replace(' data-scope', '')}</main>`)
  at('s4')
  f.move('right')
  expect(focus()).toBe('s4')
  f.move('left')
  expect(focus()).toBe('s4')
})
