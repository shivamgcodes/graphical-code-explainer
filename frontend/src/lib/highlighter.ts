import { createHighlighterCore, type HighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import python from 'shiki/langs/python.mjs'
import darkPlus from 'shiki/themes/dark-plus.mjs'

// Fine-grained Shiki: only the Python grammar + VS Code Dark+ theme, with the
// JS regex engine (no Oniguruma wasm). Keeps the bundle small.
let instance: Promise<HighlighterCore> | null = null

function get(): Promise<HighlighterCore> {
  if (!instance) {
    instance = createHighlighterCore({
      themes: [darkPlus],
      langs: [python],
      engine: createJavaScriptRegexEngine(),
    })
  }
  return instance
}

export async function highlightPython(code: string): Promise<string> {
  const hl = await get()
  return hl.codeToHtml(code, {
    lang: 'python',
    theme: 'dark-plus',
  })
}
