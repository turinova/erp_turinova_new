/**
 * Gyártógép helyi mappa-handle-ök (File System Access API).
 * IndexedDB — gép- és böngésző-függő, nem megy a szerverre.
 */

const DB_NAME = 'turinova-machine-folders'
const DB_VERSION = 1
const STORE = 'handles'

export type StoredMachineFolders = {
  machineId: string
  program: FileSystemDirectoryHandle
  list: FileSystemDirectoryHandle
  programName: string
  listName: string
  updatedAt: string
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB megnyitás sikertelen'))
    req.onsuccess = () => resolve(req.result)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'machineId' })
      }
    }
  })
}

export async function loadMachineFolders(
  machineId: string
): Promise<StoredMachineFolders | null> {
  if (typeof indexedDB === 'undefined') return null
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).get(machineId)
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const row = req.result as StoredMachineFolders | undefined
        resolve(row?.program && row?.list ? row : null)
      }
    })
  } finally {
    db.close()
  }
}

export async function saveMachineFolders(
  row: StoredMachineFolders
): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.objectStore(STORE).put(row)
    })
  } finally {
    db.close()
  }
}

export async function clearMachineFolders(machineId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.objectStore(STORE).delete(machineId)
    })
  } finally {
    db.close()
  }
}
