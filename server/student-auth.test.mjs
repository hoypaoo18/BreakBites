import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStudentAuth, validSrCode } from './student-auth.mjs'

test('SR codes accept only the complete 21-28 batch format', () => {
  for (let year=21; year<=28; year++) assert.equal(validSrCode(`${year}-00001`),true)
  for (const code of [undefined,null,123,'','20-00001','29-00001','23-0000','23-000001','2300001','23-abcde','23-00001\n',' 23-00001','２３-００００１'])
    assert.equal(validSrCode(code),false,JSON.stringify(code))
  assert.throws(()=>createStudentAuth().login('29-00001'),err=>err.status===400)
})
test('student sessions use separate random tokens and expire after eight hours', () => {
  let time=100000
  const auth=createStudentAuth({now:()=>time})
  const a=auth.login('21-00001'),b=auth.login('21-00001')
  assert.match(a.token,/^[a-f0-9]{64}$/)
  assert.notEqual(a.token,b.token)
  assert.deepEqual(auth.get(a.token),{srCode:'21-00001'})
  assert.equal(new Date(a.expiresAt).getTime(),time+8*60*60*1000)
  time+=8*60*60*1000
  assert.equal(auth.get(a.token),null)
  assert.equal(auth.get(b.token),null)
})
test('student sign-out revokes only the selected session', () => {
  const auth=createStudentAuth()
  const a=auth.login('21-00001'),b=auth.login('28-00002')
  auth.logout(a.token)
  assert.equal(auth.get(a.token),null)
  assert.equal(auth.get('missing'),null)
  assert.deepEqual(auth.get(b.token),{srCode:'28-00002'})
})
