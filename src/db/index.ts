import * as SQLite from 'expo-sqlite';

import { DATABASE_NAME, migrate } from './schema';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;
let testDatabase: SQLite.SQLiteDatabase | null = null;

/**
 * Satu koneksi untuk seluruh app. Migrasi dijalankan sekali saat pertama dibuka.
 */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (testDatabase) return Promise.resolve(testDatabase);

  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(DATABASE_NAME).then(async (db) => {
      await migrate(db);
      return db;
    });
  }
  return databasePromise;
}

/** Hanya untuk test integrasi: suntikkan instance SQLite in-memory. */
export function setDbForTest(db: SQLite.SQLiteDatabase | null): void {
  testDatabase = db;
  if (db === null) databasePromise = null;
}
