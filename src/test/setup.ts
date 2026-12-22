import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => cleanup())

// o jsdom não rola a página
if (typeof window !== 'undefined') window.scrollTo = () => {}
