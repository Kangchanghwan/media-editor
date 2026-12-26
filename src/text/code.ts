import { defaultKeymap, history, historyKeymap, redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { EditorState, type Text } from '@codemirror/state'
import { drawSelection, EditorView, keymap, placeholder } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { t, type Key } from '../lib/i18n'

const PHRASES: [string, Key][] = [['Find', 'cmFind'], ['Replace', 'cmReplace'], ['next', 'cmNext'], ['previous', 'cmPrev'], ['all', 'cmAll'], ['match case', 'cmCase'], ['by word', 'cmWord'], ['regexp', 'cmRegexp'], ['replace', 'cmReplace'], ['replace all', 'cmReplaceAll'], ['close', 'cmClose']]
const mdStyle = HighlightStyle.define([
  { tag: tags.heading, fontWeight: '700', color: 'var(--accent)' }, { tag: tags.strong, fontWeight: '700' }, { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' }, { tag: [tags.link, tags.url], color: 'var(--accent)' }, { tag: tags.monospace, fontFamily: 'ui-monospace, Menlo, Consolas, monospace' },
  { tag: [tags.processingInstruction, tags.quote, tags.contentSeparator], color: 'var(--muted)' },
])

export function createCode(text: string, opts: { md: boolean; mono: boolean; dark: boolean; onChange(): void }) {
  const view = new EditorView({
    state: EditorState.create({
      doc: text,
      extensions: [
        history(), drawSelection(), EditorView.lineWrapping, highlightSelectionMatches(), search({ top: true }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        EditorState.phrases.of(Object.fromEntries(PHRASES.map(([k, v]) => [k, t(v)]))),
        placeholder(t('textEmpty')), syntaxHighlighting(mdStyle), ...(opts.md ? [markdown()] : []),
        EditorView.contentAttributes.of({ 'aria-label': t('textBody'), autocapitalize: 'off' }),
        // 클래스는 CodeMirror 가 다시 쓰므로 여기로 넘겨야 남는다
        EditorView.editorAttributes.of({ class: opts.mono ? 'cm-host mono' : 'cm-host' }),
        EditorView.theme({}, { dark: opts.dark }),
        EditorView.updateListener.of((u) => { if (u.docChanged) opts.onChange() }),
      ],
    }),
  })
  return {
    el: view.dom, view,
    doc: (): Text => view.state.doc,
    text: (eol: string) => view.state.doc.toString().replaceAll('\n', eol),
    canUndo: () => undoDepth(view.state) > 0, canRedo: () => redoDepth(view.state) > 0,
    undo: () => { undo(view) }, redo: () => { redo(view) },
    find: () => { openSearchPanel(view) },
    focus: () => view.focus(), destroy: () => view.destroy(),
  }
}
