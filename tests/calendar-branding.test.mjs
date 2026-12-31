import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {bookingBrand} from '../booking-brand.js';
const source=readFileSync(new URL('../server.js',import.meta.url),'utf8');
const appointment={firstName:'Alex',lastName:'Example',date:'2027-02-02',time:'10:00am',clinic:'leicester',status:'confirmed',medicalType:'HGV'};
for(const [bookingSource,label,color] of [['hgvdrivermedicals.com','HGV Medical','9'],['taxidrivermedicals.com','Taxi Medicals','6'],['prodrivermedicals.com','Driver medical','10']]) {
 test(bookingSource+' creation and rescheduling retain distinct source colour and title',async()=>{
  const requests=[];const fields={serverTimestamp:()=>0,delete:()=>null};
  const c=vm.createContext({bookingBrand,bookingCalendarAuth:{request:async r=>requests.push(r)},bookingCalendarId:'shared',calendarEventId:()=> 'event',calendarDateTime:()=> '2027-02-02T10:00:00',clinicDetails:()=>({id:'leicester',address:'12 Castle View'}),clinicId:()=> 'leicester',admin:{firestore:{FieldValue:fields}},console});
  vm.runInContext(source.slice(source.indexOf('async function updateRescheduledCalendarEvent('),source.indexOf('async function backfillUpcomingCalendarEvents(')),c);
  const ref={id:'booking',update:async()=>{}};
  assert.equal(await c.createAppointmentCalendarEvent({...appointment,bookingSource},ref),true);
  assert.equal(await c.updateRescheduledCalendarEvent({...appointment,bookingSource,googleCalendarEventId:'event'},ref),true);
  for(const r of requests){assert.equal(r.data.summary,label+' – Alex Example');assert.equal(r.data.colorId,'5');assert.equal(r.params.sendUpdates,'none');}
 });
}
test('upcoming branding migration skips past, cancelled, missing and already updated events; patches only presentation',async()=>{
 const requests=[],updates=[];
 const docs=[
  ['hgv',{...appointment,bookingSource:'hgvdrivermedicals.com',googleCalendarEventId:'hgv-event'}],
  ['taxi',{...appointment,bookingSource:'taxidrivermedicals.com',googleCalendarEventId:'taxi-event'}],
  ['past',{...appointment,date:'2026-01-01',googleCalendarEventId:'past-event'}],
  ['cancelled',{...appointment,status:'cancelled',googleCalendarEventId:'cancelled-event'}],
  ['missing',appointment],
  ['updated',{...appointment,calendarBrandingVersion:2,googleCalendarEventId:'done'}]
 ].map(([id,a])=>({id,data:()=>a,ref:{id,update:async u=>updates.push([id,u])}}));
 const c=vm.createContext({bookingBrand,clinicId:x=>x,bookingCalendarAuth:{request:async r=>requests.push(r)},bookingCalendarId:'shared',londonNow:()=>({date:'2027-01-01'}),isDateKey:()=>true,admin:{firestore:()=>({collection:()=>({get:async()=>({docs})})})},cancellations:{effect:async(ref,fn)=>fn(docs.find(d=>d.id===ref.id).data())},console});
 vm.runInContext(source.slice(source.indexOf('async function backfillUpcomingCalendarBranding('),source.indexOf('const whatsappConfig')),c);
 await c.backfillUpcomingCalendarBranding();
 assert.equal(requests.length,2);assert.equal(updates.length,2);
 assert.deepEqual(requests.map(r=>r.data.colorId),['5','5']);
 for(const r of requests){assert.equal(r.params.sendUpdates,'none');assert.deepEqual(Object.keys(r.data).sort(),['colorId','summary']);}
});
