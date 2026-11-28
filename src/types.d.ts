import type Database from 'better-sqlite3';

declare module 'hono' {
  interface ContextVariableMap {
    db: Database.Database;
    user: { id: number; username: string; isAdmin: boolean };
  }
}
