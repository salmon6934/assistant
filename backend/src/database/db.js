import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config/env.js';
import { runMigrations } from './migrations.js';

export function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);
  runMigrations(db);
}

export function createDatabase(dbPath = config.databasePath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  initSchema(db);
  return db;
}

let sharedDb = null;

export function getDb() {
  if (!sharedDb) {
    sharedDb = createDatabase(config.databasePath);
  }
  return sharedDb;
}

export function closeDb() {
  if (sharedDb) {
    sharedDb.close();
    sharedDb = null;
  }
}
