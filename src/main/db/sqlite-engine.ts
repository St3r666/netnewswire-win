import fs from 'fs'
import path from 'path'

export type SqlValue = string | number | null | Uint8Array

export interface SqlStatement {
  run(...params: SqlValue[]): { changes: number; lastInsertRowid: number }
  get<T = Record<string, unknown>>(...params: SqlValue[]): T | undefined
  all<T = Record<string, unknown>>(...params: SqlValue[]): T[]
}

export interface SqliteEngine {
  readonly backend: 'node:sqlite' | 'sql.js'
  readonly supportsFts5: boolean
  exec(sql: string): void
  prepare(sql: string): SqlStatement
  transaction<T>(fn: () => T): T
  flush(): void
  close(): void
  getFileSizeBytes(): number
}

interface NodeSqliteSync {
  exec(sql: string): void
  prepare(sql: string): {
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint }
    get(...params: unknown[]): unknown
    all(...params: unknown[]): unknown[]
  }
  close(): void
}

function tryOpenNodeSqlite(dbPath: string): SqliteEngine | null {
  try {
    // Dynamic require so bundlers don't fail if unavailable in older runtimes
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('node:sqlite') as { DatabaseSync: new (p: string) => NodeSqliteSync }
    if (!mod?.DatabaseSync) return null
    const db = new mod.DatabaseSync(dbPath)
    if (dbPath !== ':memory:') {
      db.exec('PRAGMA journal_mode = WAL;')
      db.exec('PRAGMA synchronous = NORMAL;')
    }
    db.exec('PRAGMA foreign_keys = ON;')

    let supportsFts5 = false
    try {
      db.exec('CREATE VIRTUAL TABLE IF NOT EXISTS _fts5_probe USING fts5(x); DROP TABLE _fts5_probe;')
      supportsFts5 = true
    } catch {
      supportsFts5 = false
    }

    return {
      backend: 'node:sqlite',
      supportsFts5,
      exec(sql: string) {
        db.exec(sql)
      },
      prepare(sql: string): SqlStatement {
        const stmt = db.prepare(sql)
        return {
          run(...params: SqlValue[]) {
            const res = stmt.run(...params)
            return {
              changes: Number(res.changes ?? 0),
              lastInsertRowid: Number(res.lastInsertRowid ?? 0)
            }
          },
          get<T = Record<string, unknown>>(...params: SqlValue[]) {
            return stmt.get(...params) as T | undefined
          },
          all<T = Record<string, unknown>>(...params: SqlValue[]) {
            return stmt.all(...params) as T[]
          }
        }
      },
      transaction<T>(fn: () => T): T {
        db.exec('BEGIN')
        try {
          const result = fn()
          db.exec('COMMIT')
          return result
        } catch (err) {
          try {
            db.exec('ROLLBACK')
          } catch {
            // ignore
          }
          throw err
        }
      },
      flush() {
        // Native node:sqlite writes directly to WAL/DB file
      },
      close() {
        db.close()
      },
      getFileSizeBytes(): number {
        if (dbPath === ':memory:') return 0
        let total = 0
        for (const suffix of ['', '-wal', '-shm']) {
          const p = dbPath + suffix
          if (fs.existsSync(p)) {
            total += fs.statSync(p).size
          }
        }
        return total
      }
    }
  } catch {
    return null
  }
}

async function openSqlJs(dbPath: string): Promise<SqliteEngine> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const initSqlJs = require('sql.js') as (config?: { locateFile?: (file: string) => string }) => Promise<{
    Database: new (data?: Uint8Array) => {
      run(sql: string, params?: unknown[]): void
      exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>
      prepare(sql: string): {
        bind(params?: unknown[]): boolean
        step(): boolean
        getAsObject(): Record<string, unknown>
        free(): void
      }
      getRowsModified(): number
      export(): Uint8Array
      close(): void
    }
  }>

  const wasmDir = path.dirname(require.resolve('sql.js/dist/sql-wasm.wasm'))
  const SQL = await initSqlJs({
    locateFile: (file: string) => path.join(wasmDir, file)
  })

  let existing: Uint8Array | undefined
  if (dbPath !== ':memory:' && fs.existsSync(dbPath)) {
    existing = new Uint8Array(fs.readFileSync(dbPath))
  }
  const db = new SQL.Database(existing)
  db.run('PRAGMA foreign_keys = ON;')

  let supportsFts5 = false
  try {
    db.run('CREATE VIRTUAL TABLE IF NOT EXISTS _fts5_probe USING fts5(x);')
    db.run('DROP TABLE _fts5_probe;')
    supportsFts5 = true
  } catch {
    supportsFts5 = false
  }

  let dirty = false
  let saveTimer: NodeJS.Timeout | null = null

  const flushNow = () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    if (!dirty || dbPath === ':memory:') return
    const data = db.export()
    const tmp = `${dbPath}.${process.pid}.tmp`
    fs.writeFileSync(tmp, Buffer.from(data))
    fs.renameSync(tmp, dbPath)
    dirty = false
  }

  const scheduleFlush = () => {
    dirty = true
    if (dbPath === ':memory:' || saveTimer) return
    saveTimer = setTimeout(flushNow, 250)
  }

  return {
    backend: 'sql.js',
    supportsFts5,
    exec(sql: string) {
      db.run(sql)
      scheduleFlush()
    },
    prepare(sql: string): SqlStatement {
      return {
        run(...params: SqlValue[]) {
          db.run(sql, params)
          const changes = db.getRowsModified()
          const idRes = db.exec('SELECT last_insert_rowid() as id')
          const lastInsertRowid = Number(idRes[0]?.values?.[0]?.[0] ?? 0)
          scheduleFlush()
          return { changes, lastInsertRowid }
        },
        get<T = Record<string, unknown>>(...params: SqlValue[]) {
          const stmt = db.prepare(sql)
          try {
            stmt.bind(params)
            if (stmt.step()) {
              return stmt.getAsObject() as T
            }
            return undefined
          } finally {
            stmt.free()
          }
        },
        all<T = Record<string, unknown>>(...params: SqlValue[]) {
          const stmt = db.prepare(sql)
          const rows: T[] = []
          try {
            stmt.bind(params)
            while (stmt.step()) {
              rows.push(stmt.getAsObject() as T)
            }
            return rows
          } finally {
            stmt.free()
          }
        }
      }
    },
    transaction<T>(fn: () => T): T {
      db.run('BEGIN')
      try {
        const res = fn()
        db.run('COMMIT')
        scheduleFlush()
        return res
      } catch (err) {
        try {
          db.run('ROLLBACK')
        } catch {
          // ignore
        }
        throw err
      }
    },
    flush: flushNow,
    close() {
      flushNow()
      db.close()
    },
    getFileSizeBytes(): number {
      if (dbPath === ':memory:') return 0
      flushNow()
      return fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0
    }
  }
}

export async function openSqliteEngine(dbPath: string): Promise<SqliteEngine> {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }
  const native = tryOpenNodeSqlite(dbPath)
  if (native) return native
  return await openSqlJs(dbPath)
}
