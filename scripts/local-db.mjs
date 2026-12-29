import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

export function localDB(path=':memory:') {
  const sqlite=new DatabaseSync(path);
  if (!sqlite.prepare("SELECT name FROM sqlite_master WHERE name='observations'").get())
    sqlite.exec(readFileSync(new URL('../drizzle/0000_atlas.sql',import.meta.url),'utf8'));
  if (!sqlite.prepare("SELECT name FROM sqlite_master WHERE name='email_delivery'").get())
    sqlite.exec(readFileSync(new URL('../drizzle/0001_email_delivery.sql',import.meta.url),'utf8'));
  if (!sqlite.prepare("SELECT name FROM pragma_table_info('accounts') WHERE name='is_test'").get())
    sqlite.exec(readFileSync(new URL('../drizzle/0002_test_accounts.sql',import.meta.url),'utf8'));
  return {
    prepare(sql) {
      const statement=sqlite.prepare(sql);
      return {bind(...values) {
        return {
          first:async()=>statement.get(...values) ?? null,
          all:async()=>({results:statement.all(...values)}),
          run:async()=>({meta:statement.run(...values)}),
        };
      }};
    },
    async batch(operations) {
      sqlite.exec('BEGIN');
      try {
        const results=[];
        for (const operation of operations) results.push(await operation.all());
        sqlite.exec('COMMIT');
        return results;
      } catch(error) {sqlite.exec('ROLLBACK');throw error;}
    },
  };
}
