// Adapt Node's synchronous API at the boundary with the pinned client.
// Each instance owns one connection. Pooling, transactions and integer modes
// remain the JS client's responsibility.
import { DatabaseSync } from 'node:sqlite';

const codes = new Map([
  [1,'ERROR'],[5,'BUSY'],[6,'LOCKED'],[8,'READONLY'],[10,'IOERR'],[11,'CORRUPT'],
  [13,'FULL'],[14,'CANTOPEN'],[17,'SCHEMA'],[19,'CONSTRAINT'],[20,'MISMATCH'],
  [26,'NOTADB'],[275,'CONSTRAINT_CHECK'],[787,'CONSTRAINT_FOREIGNKEY'],
  [1299,'CONSTRAINT_NOTNULL'],[1555,'CONSTRAINT_PRIMARYKEY'],[2067,'CONSTRAINT_UNIQUE']
]);
class StoreError extends Error {
  constructor(cause) {
    super(cause.message,{cause});
    this.rawCode=cause.errcode;
    this.code='SQLITE_'+(codes.get(this.rawCode) ?? codes.get(this.rawCode & 255) ?? 'UNKNOWN');
  }
}
function sqlite(fn) {
  try { return fn(); }
  catch (error) {
    if (Number.isInteger(error.errcode)) throw new StoreError(error);
    throw error;
  }
}
function bindings(args) {
  return args === undefined ? [] : Array.isArray(args) ? args : [args];
}
function normalize(cell) {
  // The consumer reads the whole backing store. Never expose a pooled slab.
  if (!(cell instanceof Uint8Array)) return cell;
  const bytes=Buffer.allocUnsafeSlow(cell.length);
  bytes.set(cell);
  return bytes;
}
export default class Store {
  static SqliteError=StoreError;
  #connection;
  constructor(location,options={}) {
    if (options.syncUrl || options.encryptionKey || options.remoteEncryptionKey || options.offline)
      throw new Error('Replicated or encrypted files require a different database backend');
    if (/^file::memory:(?:\?|$)/.test(location)) location=':memory:';
    this.#connection=sqlite(()=>new DatabaseSync(location,{
      timeout:options.timeout ?? 0, allowExtension:false, enableForeignKeyConstraints:true
    }));
  }
  get open(){return this.#connection.isOpen}
  get inTransaction(){return this.#connection.isTransaction}
  close(){if(this.open)sqlite(()=>this.#connection.close())}
  exec(sql){return sqlite(()=>this.#connection.exec(sql))}
  prepare(sql){
    const query=sqlite(()=>this.#connection.prepare(sql));
    return {
      safeIntegers(enabled){query.setReadBigInts(enabled)},
      columns(){return query.columns()},
      raw(enabled){
        if(!query.columns().length)throw new TypeError('Statement has no result columns');
        query.setReturnArrays(enabled);
      },
      all(args){return sqlite(()=>query.all(...bindings(args)).map(row=>row.map(normalize)))},
      run(args){
        const result=sqlite(()=>query.run(...bindings(args)));
        return {...result,changes:Number(result.changes)};
      }
    };
  }
}
