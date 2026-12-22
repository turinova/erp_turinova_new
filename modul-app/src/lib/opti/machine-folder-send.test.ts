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
  poolban,
  withFsaTimeout,
  MAPPA_ELERHETETLEN,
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

describe('writeExportFilesToDirs – párhuzamos írás', () => {
  function lassuDir(name: string, kesesMs: number) {
    const d = mockDir(name)
    let fut = 0
    let csucs = 0
    const iro = d.writeFileBytes.bind(d)
    d.writeFileBytes = async (n, data) => {
      fut++
      csucs = Math.max(csucs, fut)
      await new Promise((r) => setTimeout(r, kesesMs))
      await iro(n, data)
      fut--
    }
    return Object.assign(d, { csucs: () => csucs })
  }
  const prg = (n: number): ExportFile[] =>
    Array.from({ length: n }, (_, i) => ({ nev: `xPrg/p${i}.xPrg`, tartalom: `P${i}` }))

  it('a programok párhuzamosan íródnak, legfeljebb a megadott számban', async () => {
    const program = lassuDir('xPrg', 15)
    const list = mockDir('xMix')
    const r = await writeExportFilesToDirs(
      [...prg(12), { nev: 'xMix/m.xMix', tartalom: 'M' }],
      { program, list },
      { parhuzam: 4 }
    )
    expect(r.written).toBe(13)
    expect(program.csucs()).toBe(4)
    expect(program.files.size).toBe(12)
  })

  it('a lista csak az összes program után íródik', async () => {
    const sorrend: string[] = []
    const program = lassuDir('xPrg', 10)
    const pIro = program.writeFileBytes
    program.writeFileBytes = async (n, d) => {
      await pIro(n, d)
      sorrend.push(n)
    }
    const list = mockDir('xMix')
    const lIro = list.writeFileBytes.bind(list)
    list.writeFileBytes = async (n, d) => {
      sorrend.push(n)
      await lIro(n, d)
    }
    await writeExportFilesToDirs([...prg(7), { nev: 'xMix/m.xMix', tartalom: 'M' }], { program, list })
    expect(sorrend.at(-1)).toBe('m.xMix')
    expect(sorrend.indexOf('m.xMix')).toBe(7)
  })

  it('egy program visszaolvasási hibája: a lista nem íródik', async () => {
    const program = mockDir('xPrg')
    const olvas = program.readFileBytes.bind(program)
    program.readFileBytes = async (n) => (n === 'p3.xPrg' && program.files.has(n) ? new Uint8Array([0]) : olvas(n))
    const list = mockDir('xMix')
    await expect(
      writeExportFilesToDirs([...prg(8), { nev: 'xMix/m.xMix', tartalom: 'M' }], { program, list })
    ).rejects.toThrow('Visszaolvasás hibás')
    expect(list.files.size).toBe(0)
  })

  it('létező eltérő program: hiba, a lista nem íródik', async () => {
    const program = mockDir('xPrg')
    program.files.set('p2.xPrg', new TextEncoder().encode('MAS'))
    const list = mockDir('xMix')
    await expect(
      writeExportFilesToDirs([...prg(6), { nev: 'xMix/m.xMix', tartalom: 'M' }], { program, list })
    ).rejects.toThrow('Létező, eltérő tartalmú')
    expect(list.files.size).toBe(0)
  })

  it('a második program eltérése: az első sem kerül ki', async () => {
    const program = mockDir('xPrg')
    program.files.set('p1.xPrg', new TextEncoder().encode('MAS'))
    const list = mockDir('xMix')
    await expect(
      writeExportFilesToDirs([...prg(3), { nev: 'xMix/m.xMix', tartalom: 'M' }], { program, list })
    ).rejects.toThrow('Létező, eltérő tartalmú')
    expect(program.files.has('p0.xPrg')).toBe(false)
    expect(program.files.has('p2.xPrg')).toBe(false)
    expect(list.files.size).toBe(0)
  })
})

describe('withFsaTimeout', () => {
  it('időben kész: az eredmény megjön', async () => {
    await expect(withFsaTimeout(Promise.resolve(7), 50)).resolves.toBe(7)
  })

  it('lassú művelet: MAPPA_ELERHETETLEN', async () => {
    const slow = new Promise<number>((resolve) => {
      setTimeout(() => resolve(1), 40)
    })
    await expect(withFsaTimeout(slow, 5)).rejects.toThrow(MAPPA_ELERHETETLEN)
  })
})

describe('poolban', () => {
  it('minden elem lefut, hiba után nem indul új', async () => {
    const lefutott: number[] = []
    await expect(
      poolban([1, 2, 3, 4, 5, 6], 2, async (n) => {
        if (n === 2) throw new Error('x')
        await new Promise((r) => setTimeout(r, 5))
        lefutott.push(n)
      })
    ).rejects.toThrow('x')
    expect(lefutott.length).toBeLessThan(6)
    const ok: number[] = []
    await poolban([1, 2, 3], 5, async (n) => {
      ok.push(n)
    })
    expect(ok.sort()).toEqual([1, 2, 3])
  })
})
