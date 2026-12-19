// CUSTOM ADDITION: merged cells and widths of intake-form tables must survive a round trip through the editor
import { describe, it, expect } from 'vitest'
import { Editor } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableHeader from '@tiptap/extension-table-header'
import TableCell from '@tiptap/extension-table-cell'
import Utils from '@/services/utils'

const intakeTable = '<table><tbody>' +
  '<tr><th colwidth="170"><p>Aspect</p></th><th colspan="3" colwidth="104,161,113"><p>Beantwoording</p></th></tr>' +
  '<tr><td colwidth="170"><p>Waar</p></td><td colspan="2" colwidth="104,161"><p>Extern</p></td><td colwidth="113"><p>Toelichting</p></td></tr>' +
  '<tr><td rowspan="2" colwidth="170"><p>Dagen</p></td><td colwidth="104"><p>1</p></td><td colwidth="161"><p>2</p></td><td colwidth="113"><p>3</p></td></tr>' +
  '<tr><td colwidth="104"><p>4</p></td><td colwidth="161"><p>5</p></td><td colwidth="113"><p>6</p></td></tr>' +
  '</tbody></table>'

describe('Editor table spans', () => {
  it('keepsColspanRowspanAndWidthsThroughEditor', () => {
    const editor = new Editor({
      extensions: [StarterKit, Table.configure({ resizable: true }), TableRow, TableHeader, TableCell],
      content: Utils.htmlEncode(intakeTable),
    })
    const html = editor.getHTML()
    editor.destroy()
    expect(html).toContain('colspan="3"')
    expect(html).toContain('colwidth="104,161,113"')
    expect(html).toContain('colspan="2"')
    expect(html).toContain('rowspan="2"')
    // no padding cells: 2 + 3 + 4 + 3 cells
    expect(html.match(/<t[hd][ >]/g)).toHaveLength(12)
  })
})
