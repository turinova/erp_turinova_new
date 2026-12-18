import { describe, expect, it } from 'vitest'

import type { ExportFile } from '@/lib/opti/szabas-plan'
import {
  bytesEqual,
  classifyExportPath,
  exportFileBaseName,
  exportFilesToSentEntries,
  folderExpectations,
  formatSendSuccess,
  formatZipFallback,
  removeExportFilesFromDirs,
  toExportBytes,
  warnFolderChoice,
  writeExportFilesToDirs,
  type DirAdapter
} from '@/lib/opti/machine-folder-send'

function mockDir(name: string): DirAdapter & {
  files: Map<string, Uint8Array>
  writeOrder: string[]
} {
  const files = new Map<string, Uint8Array>()
  const writeOrder: string[] = []
  return {
    name,
    files,
    writeOrder,
    async listFileNames() {
      return [...files.keys()]
    },
    async readFileBytes(n) {
      const v = files.get(n)
      return v ? new Uint8Array(v) : null
    },
    async writeFileBytes(n, data) {
      writeOrder.push(n)
      files.set(n, new Uint8Array(data))
    },
    async removeFile(n) {
      files.delete(n)
    }
  }
}

describe('classifyExportPath / basename', () => {
  it('sigma és gabbiani prefix', () => {
    expect(classifyExportPath('prg/01.012')).toBe('program')
    expect(classifyExportPath('lst/job.012')).toBe('list')
    expect(classifyExportPath('xPrg/a.xPrg')).toBe('program')
    expect(classifyExportPath('xMix/a.xMix')).toBe('list')
    expect(classifyExportPath('other/x')).toBe(null)
  })

  it('csak fájlnév', () => {
    expect(exportFileBaseName('prg/foo.012')).toBe('foo.012')
    expect(exportFileBaseName('xPrg\\bar.xPrg')).toBe('bar.xPrg')
  })
})

describe('folderExpectations / warn', () => {
  it('várt nevek', () => {
    expect(folderExpectations('sigma').program.folderName).toBe('prg')
    expect(folderExpectations('gabbiani').list.folderName).toBe('xMix')
  })

  it('név ok → nincs figyelmeztetés', () => {
    expect(
      warnFolderChoice('prg', [], folderExpectations('sigma').program)
    ).toBe(null)
  })

  it('rossz név + minta → soft warning', () => {
    const w = warnFolderChoice(
      'Programs',
      ['a.012'],
      folderExpectations('sigma').program
    )
    expect(w).toContain('Programs')
    expect(w).toContain('.012')
  })
})

describe('writeExportFilesToDirs', () => {
  const files: ExportFile[] = [
    { nev: 'prg/a.012', tartalom: new Uint8Array([0xc1, 0x50]) }, // windows-1250-ish
    { nev: 'prg/b.012', tartalom: new Uint8Array([1, 2, 3]) },
    { nev: 'lst/job.012', tartalom: new Uint8Array([9, 9]) }
  ]

  it('programok előbb, lista utoljára; bájtok változatlanok', async () => {
    const program = mockDir('prg')
    const list = mockDir('lst')
    const r = await writeExportFilesToDirs(files, { program, list })
    expect(r.written).toBe(3)
    expect(r.programCount).toBe(2)
    expect(r.listCount).toBe(1)
    expect(program.writeOrder).toEqual(['a.012', 'b.012'])
    expect(list.writeOrder).toEqual(['job.012'])
    expect(bytesEqual(program.files.get('a.012')!, new Uint8Array([0xc1, 0x50])))
      .toBe(true)
  })

  it('azonos létező → skip; lista még mindig íródik', async () => {
    const program = mockDir('prg')
    const list = mockDir('lst')
    program.files.set('a.012', new Uint8Array([0xc1, 0x50]))
    const r = await writeExportFilesToDirs(files, { program, list })
    expect(r.skippedSame).toBe(1)
    expect(r.written).toBe(2)
    expect(list.files.has('job.012')).toBe(true)
  })

  it('eltérő létező → stop, lista nem íródik', async () => {
    const program = mockDir('prg')
    const list = mockDir('lst')
    program.files.set('a.012', new Uint8Array([0xff]))
    await expect(
      writeExportFilesToDirs(files, { program, list })
    ).rejects.toThrow(/eltérő tartalmú/)
    expect(list.files.size).toBe(0)
    expect(program.files.has('b.012')).toBe(false)
  })

  it('verify fail a 2. programnál → nincs lista', async () => {
    const program = mockDir('prg')
    const list = mockDir('lst')
    const orig = program.writeFileBytes.bind(program)
    program.writeFileBytes = async (n, data) => {
      await orig(n, data)
      if (n === 'b.012') {
        program.files.set(n, new Uint8Array([0])) // rombolás
      }
    }
    await expect(
      writeExportFilesToDirs(files, { program, list })
    ).rejects.toThrow(/nincs indítható munka/i)
    expect(list.files.size).toBe(0)
  })

  it('string tartalom UTF-8 bájttá', () => {
    const b = toExportBytes('á')
    expect(b).toEqual(new TextEncoder().encode('á'))
  })
})

describe('format messages', () => {
  it('siker', () => {
    const s = formatSendSuccess({
      machineLabel: 'Sigma',
      programCount: 12,
      at: new Date('2026-03-17T09:42:00Z')
    })
    expect(s).toMatch(/Kiküldve a Sigmára/)
    expect(s).toMatch(/12 program/)
  })

  it('ZIP tartalék', () => {
    expect(
      formatZipFallback({ reason: 'nincs mappa', zipName: 'x.zip' })
    ).toBe('Nincs kiküldve a gépre (nincs mappa). ZIP letöltve: x.zip')
  })
})

describe('exportFilesToSentEntries / removeExportFilesFromDirs', () => {
  it('basename + role a path-ből', () => {
    expect(
      exportFilesToSentEntries([
        { nev: 'prg/a.012', tartalom: 'x' },
        { nev: 'lst/job.012', tartalom: 'y' }
      ])
    ).toEqual([
      { name: 'a.012', role: 'program' },
      { name: 'job.012', role: 'list' }
    ])
  })

  it('létező törlés + hiányzó = removed; remove hiba = failed', async () => {
    const program = mockDir('prg')
    const list = mockDir('lst')
    program.files.set('a.012', new Uint8Array([1]))
    list.files.set('job.012', new Uint8Array([2]))
    list.removeFile = async () => {
      throw new Error('denied')
    }
    const r = await removeExportFilesFromDirs(
      [
        { name: 'a.012', role: 'program' },
        { name: 'missing.012', role: 'program' },
        { name: 'job.012', role: 'list' }
      ],
      { program, list }
    )
    expect(r.removed).toEqual(['a.012', 'missing.012'])
    expect(r.failed).toEqual(['job.012'])
    expect(program.files.has('a.012')).toBe(false)
  })
})
