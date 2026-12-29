import { bookingBrand } from '../booking-brand.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {appointmentRescheduler} from '../appointment-rescheduling.js';
const source=readFileSync(new URL('../server.js',import.meta.url),'utf8');
const overlapContext=vm.createContext({});
vm.runInContext(source.slice(source.indexOf('function timeSlotMinutes('),source.indexOf('function isFutureSlot(')),overlapContext);
const original={status:'confirmed',clinicId:'greenwich',date:'2027-01-05',time:'10:00am',durationMinutes:30,createdAt:'2026-12-01T12:00:00Z',whatsappReminderConsent:true,whatsappReminders:{confirmation:{status:'sent'},reminder:{status:'sent'}},googleCalendarEventId:'original-event',bookingSource:'taxidrivermedicals.com'};
function harness(bookings={a:original},{closed=false}={}){
 const records=new Map(Object.entries(structuredClone(bookings)));let queue=Promise.resolve();
 const deleted=Symbol('delete');const stamp=()=>new Date('2027-01-06T12:00:00Z');
 const ref=id=>({id});
 const config={id:'config',config:true};
 const snapshot=(id,data)=>({id,exists:!!data,data:()=>structuredClone(data)});
 const fields={delete:()=>deleted,serverTimestamp:stamp,arrayUnion:value=>({union:value})};
 function update(id,values){let a=records.get(id)||{};for(const [key,value] of Object.entries(values)){
  const parts=key.split('.');let dest=a;for(const part of parts.slice(0,-1))dest=dest[part]||=( {} );
  const field=parts.at(-1);if(value===deleted)delete dest[field];else if(value?.union)(dest[field]||=[]).push(value.union);else dest[field]=value;
 }records.set(id,a)}
 const db={collection:name=>({doc:id=>({id: name==='bookingDayLocks'?`lock:${id}`:id}),where:(_field,_op,date)=>({query:true,date})}),runTransaction:fn=>{
  const task=queue.then(async()=>{const writes=[];const result=await fn({get:async r=>r.config?snapshot('config',{}):r.query?{docs:[...records].filter(([id,a])=>!id.startsWith('lock:')&&a.date===r.date).map(([id,a])=>snapshot(id,a))}:snapshot(r.id,records.get(r.id)),set:(r,v)=>writes.push(()=>update(r.id,v)),update:(r,v)=>writes.push(()=>update(r.id,v))});for(const write of writes)write();return result});queue=task.catch(()=>{});return task;
 }};
 const move=appointmentRescheduler({db,fields,availabilityRef:config,normaliseAvailability:x=>x,clinicId:x=>x||'greenwich',isBookable:()=>!closed,blocksSlot:a=>a.status==='confirmed'||a.status==='payment_pending',overlaps:overlapContext.slotOverlapsAppointment});
 return {records,move,ref};
}
const target={date:'2027-01-08',time:'11:00am',expectedVersion:0};
test('move preserves booking identity and contact data, resets only the future reminder',async()=>{
 const h=harness();assert.deepEqual(await h.move(h.ref('a'),target),{changed:true});
 const a=h.records.get('a');assert.equal(a.date,target.date);assert.equal(a.time,target.time);assert.equal(a.scheduleVersion,1);
 assert.equal(a.googleCalendarEventId,'original-event');assert.equal(a.bookingSource,'taxidrivermedicals.com');assert.equal(a.whatsappReminderConsent,true);
 assert.equal(a.whatsappReminders.confirmation.status,'sent');assert.equal(a.whatsappReminders.reminder,undefined);
 assert.equal(a.createdAt,original.createdAt);assert.ok(a.reminderBasisAt instanceof Date);assert.equal(a.calendarRescheduleStatus,'pending');
 assert.equal(a.rescheduleHistory[0].date,original.date);assert.ok(h.records.has('lock:greenwich_2027-01-05'));assert.ok(h.records.has('lock:greenwich_2027-01-08'));
 assert.equal([...h.records.values()].filter(x=>x.status==='confirmed'&&x.date===original.date).length,0);
});
for(const status of ['confirmed','payment_pending'])test(`target ${status} booking from another site prevents move and preserves old slot`,async()=>{
 const h=harness({a:original,b:{...original,...target,status,bookingSource:'hgvdrivermedicals.com'}});
 await assert.rejects(h.move(h.ref('a'),target),e=>e.status===409);assert.equal(h.records.get('a').date,original.date);
});
test('cancelled target record does not block a move',async()=>{
 const h=harness({a:original,b:{...original,...target,status:'cancelled'}});await h.move(h.ref('a'),target);assert.equal(h.records.get('a').date,target.date);
});
test('two administrators competing for the same target cannot both move',async()=>{
 const h=harness({a:original,b:{...original,date:'2027-01-07'}});
 const results=await Promise.allSettled([h.move(h.ref('a'),target),h.move(h.ref('b'),target)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);
});
test('closed target is rejected without changing the booking',async()=>{
 const h=harness(undefined,{closed:true});await assert.rejects(h.move(h.ref('a'),target),e=>e.status===409);assert.equal(h.records.get('a').date,original.date);
});
for(const a of [{...original,status:'cancelled'},{...original,activeBookingEffects:{sending:true}},{...original,whatsappReminders:{reminder:{status:'sending'}}},{...original,scheduleVersion:2}])test('cancelled, busy or stale booking cannot be moved',async()=>{
 const h=harness({a});await assert.rejects(h.move(h.ref('a'),target),e=>e.status===409);assert.equal(h.records.get('a').date,original.date);
});
test('retrying the same move is a no-op and does not reset reminders again',async()=>{
 const h=harness();await h.move(h.ref('a'),target);h.records.get('a').whatsappReminders.reminder={status:'sent'};
 assert.deepEqual(await h.move(h.ref('a'),target),{changed:false});assert.equal(h.records.get('a').scheduleVersion,1);assert.equal(h.records.get('a').whatsappReminders.reminder.status,'sent');
});
test('legacy twenty-minute Leicester bookings keep their full overlap',async()=>{
 const a={...original,clinicId:'leicester',durationMinutes:20},b={...a,date:target.date,time:'11:10am'};
 const h=harness({a,b});await assert.rejects(h.move(h.ref('a'),target),e=>e.status===409);
});
test('stale reminder snapshot cannot claim delivery after rescheduling',async()=>{
 let writes=0;const firestore=()=>({runTransaction:fn=>fn({get:async()=>({exists:true,data:()=>({status:'confirmed',whatsappReminderConsent:true,scheduleVersion:1})}),set:()=>writes++})});
 const context=vm.createContext({admin:{firestore}});
 vm.runInContext(source.slice(source.indexOf('async function claimWhatsappReminder('),source.indexOf('async function processAppointmentReminders(')),context);
 assert.equal(await context.claimWhatsappReminder({},'reminder',new Date(),0),null);assert.equal(writes,0);
});
function calendarHarness(failStatus){const requests=[],updates=[];const firestore=Object.assign(()=>{}, {FieldValue:{serverTimestamp:()=>123,delete:()=>null}});
 const context=vm.createContext({bookingBrand, bookingCalendarAuth:{request:async r=>{requests.push(r);if(failStatus)throw Object.assign(new Error('Unavailable'),{response:{status:failStatus}})}},bookingCalendarId:'clinic-calendar',calendarEventId:()=> 'deterministic-event',calendarDateTime:(d,t,n=0)=>`${d} ${t} +${n}`,clinicId:x=>x,admin:{firestore},createAppointmentCalendarEvent:async()=>true});
 vm.runInContext(source.slice(source.indexOf('async function updateRescheduledCalendarEvent('),source.indexOf('async function createAppointmentCalendarEvent(')),context);
 return {requests,updates,sync:a=>context.updateRescheduledCalendarEvent(a,{update:async v=>updates.push(v)})};
}
test('calendar PATCH moves the existing event silently and preserves duration',async()=>{
 const h=calendarHarness();assert.equal(await h.sync({...original,...target}),true);assert.equal(h.requests.length,1);
 const r=h.requests[0];assert.equal(r.method,'PATCH');assert.match(r.url,/original-event$/);assert.equal(r.params.sendUpdates,'none');assert.equal(r.data.start.timeZone,'Europe/London');assert.match(r.data.end.dateTime,/\+30$/);assert.equal(h.updates[0].calendarRescheduleStatus,'updated');
});
test('calendar failure remains pending for automatic retry',async()=>{
 const h=calendarHarness(503);assert.equal(await h.sync(original),false);assert.equal(h.updates[0].calendarRescheduleStatus,'pending');
});
test('missing calendar event is recreated and its correct ID is stored',async()=>{
 const h=calendarHarness(404);assert.equal(await h.sync(original),true);assert.equal(h.updates[0].googleCalendarEventId,'deterministic-event');
});
