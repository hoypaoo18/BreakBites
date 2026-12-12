import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createStaffAuth,requireStoreAccess,staffOrder} from './staff-auth.mjs'

test('only staff can sign in; former admin and stall usernames are rejected',()=>{
 const auth=createStaffAuth({password:'test-only-staff-password'})
 const login=auth.login('staff','test-only-staff-password')
 assert.deepEqual(login.user,{username:'staff',role:'staff'})
 for(const username of ['admin','kitchen','drinks',undefined])assert.throws(()=>auth.login(username,'test-only-staff-password'),{status:401})
 assert.throws(()=>auth.login('staff','wrong'),{status:401})
 requireStoreAccess(login.user,'kitchen');requireStoreAccess(login.user,'drinks')
})
test('changing the configured password applies to the next server instance',()=>{
 const first=createStaffAuth({password:'first-password'}), login=first.login('staff','first-password')
 const next=createStaffAuth({password:'next-password'})
 assert.throws(()=>next.login('staff','first-password'),{status:401})
 assert.equal(next.login('staff','next-password').user.role,'staff')
 assert.equal(next.get(login.token),null)
})
test('staff session expiry and sign-out revoke access',()=>{
 let now=0
 const auth=createStaffAuth({password:'test-only-staff-password',now:()=>now}), login=auth.login('staff','test-only-staff-password')
 now=8*60*60*1000;assert.equal(auth.get(login.token),null)
 const again=auth.login('staff','test-only-staff-password');auth.logout(again.token);assert.equal(auth.get(again.token),null)
})
test('staff sees full central orders; removed roles cannot access orders',()=>{
 const order={items:[{storeId:'kitchen'},{storeId:'drinks'}],total:80}
 assert.equal(staffOrder(order,{role:'staff'}),order)
 assert.throws(()=>staffOrder(order,{role:'admin'}),{status:403})
 assert.throws(()=>staffOrder(order,{role:'stall'}),{status:403})
})
