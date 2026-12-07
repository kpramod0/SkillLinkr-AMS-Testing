/**
 * Ambient module declarations for PostgreSQL client in AMS
 */
declare module 'pg' {
  import { EventEmitter } from 'events';

  export class Client extends EventEmitter {
    constructor(config?: any);
    connect(): Promise<void>;
    query(sql: string, values?: any[]): Promise<any>;
    end(): Promise<void>;
  }

  export class Pool extends EventEmitter {
    totalCount: number;
    idleCount: number;
    waitingCount: number;
    constructor(config?: any);
    connect(): Promise<PoolClient>;
    query(sql: string, values?: any[]): Promise<any>;
    end(): Promise<void>;
  }

  export interface PoolClient extends EventEmitter {
    query(sql: string, values?: any[]): Promise<any>;
    release(err?: Error | boolean): void;
  }
}
