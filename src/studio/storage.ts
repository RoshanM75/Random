import { useState, useEffect, useRef } from 'react'
import { createProject, validate, type Project } from './projects.ts'

const latest = 'flux.lastProject'
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('flux.process.projects', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('projects', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
function access(db: IDBDatabase, write?: Project | string) {
  return new Promise<Project[]>((resolve, reject) => {
    const tx = db.transaction('projects', write ? 'readwrite' : 'readonly')
    const store = tx.objectStore('projects')
    const req = typeof write === 'string' ? store.delete(write) : write ? store.put(write) : store.getAll()
    tx.oncomplete = () => resolve(write ? [] : (req.result as Project[]))
    tx.onabort = () => reject(tx.error)
  })
}
export function useProjects() {
  const [all, setAll] = useState<Project[]>([])
  const [active, setActive] = useState('')
  const [warning, warn] = useState('')
  const db = useRef<IDBDatabase | null>(null)
  const ready = useRef(false)
  const fail = () => warn('Browser storage unavailable. Export your project before closing.')
  useEffect(() => {
    let cancel = false
    async function load() {
      let rows: Project[] = []
      let last = ''
      try {
        db.current = await open()
        rows = (await access(db.current)).sort((a, b) => b.updated - a.updated)
        last = localStorage.getItem(latest) ?? ''
      } catch {
        fail()
      }
      if (cancel) return
      if (!rows.length) {
        const p = createProject('crude')
        rows = [p]
        if (db.current) access(db.current, p).catch(fail)
      }
      ready.current = true
      setAll(rows)
      setActive(rows.find((p) => p.id === last)?.id ?? rows[0].id)
    }
    void load()
    return () => {
      cancel = true
      db.current?.close()
    }
  }, [])
  function choose(id: string) {
    setActive(id)
    try {
      localStorage.setItem(latest, id)
    } catch {
      fail()
    }
  }
  function save(p: Project, select = false) {
    const next = validate({ ...p, updated: Date.now() })
    if (ready.current && db.current) access(db.current, next).catch(fail)
    setAll((prev) => [next, ...prev.filter((v) => v.id !== next.id)])
    if (select) choose(next.id)
  }
  function remove(id: string) {
    const left = all.filter((p) => p.id !== id)
    if (!left.length) save(createProject('blank', 'Untitled project'), true)
    else if (active === id) choose(left[0].id)
    if (db.current) access(db.current, id).catch(fail)
    setAll((prev) => prev.filter((p) => p.id !== id))
  }
  return { all, active: all.find((p) => p.id === active), save, choose, remove, warning }
}
export type Database = ReturnType<typeof useProjects>
