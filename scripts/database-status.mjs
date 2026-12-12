import {DatabaseSync} from 'node:sqlite'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {existsSync} from 'node:fs'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const file=resolve(process.env.DATA_DIR||resolve(root,'data'),'breakbite.sqlite')
if(!existsSync(file))throw new Error('Database not created yet. Start the API once to initialize or migrate it.')
const db=new DatabaseSync(file,{readOnly:true,timeout:5000})
try{
  const counts={}
  for(const table of ['stores','menu_items','orders','order_items','fulfillments','payments','counter_payments','qr_sessions'])counts[table]=db.prepare(`SELECT COUNT(*) count FROM ${table}`).get().count
  console.log(JSON.stringify({engine:'SQLite',file,integrity:db.prepare('PRAGMA integrity_check').get().integrity_check,foreignKeyErrors:db.prepare('PRAGMA foreign_key_check').all().length,rows:counts},null,2))
}finally{db.close()}
