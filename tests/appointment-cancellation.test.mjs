import test from 'node:test';
import assert from 'node:assert/strict';
import { appointmentCoordinator } from '../appointment-cancellation.js';

function harness(initial={status:'confirmed'}) {
 let data=structuredClone(initial), requests=[], failStatus=null;
 const removed=Symbol('delete');
 function update(values){for(const [key,value] of Object.entries(values)){
  const [parent,child]=key.split('.');
  if(child){data[parent]||={};if(value===removed)delete data[parent][child];else data[parent][child]=value}
  else if(value===removed)delete data[key];else data[key]=value;
 }}
 const ref={id:'original-booking',get:async()=>({exists:!!data,data:()=>structuredClone(data)}),update:async v=>update(v)};
 const db={runTransaction:async fn=>fn({get:r=>r.get(),update:(_r,v)=>update(v)})};
 const coordinator=appointmentCoordinator({db,fields:{delete:()=>removed,serverTimestamp:()=>123},calendarId:'private@example.com',eventIdFor:()=> 'deterministic-original',calendarAuth:{request:async request=>{requests.push(request);if(failStatus)throw Object.assign(new Error('Calendar unavailable'),{response:{status:failStatus}})}}});
 return {ref,coordinator,requests,get data(){return data},fail:status=>failStatus=status};
}

test('cancellation releases booking, stops reminders and silently deletes calendar event',async()=>{
 const h=harness({status:'confirmed',googleCalendarEventId:'stored-event',whatsappReminderConsent:true});
 assert.deepEqual(await h.coordinator.cancel(h.ref),{cancelled:true,calendarUpdated:true});
 assert.equal(h.data.status,'cancelled');assert.equal(h.data.whatsappReminderConsent,false);
 assert.equal(h.data.remindersStopped,true);assert.equal(h.data.cancellationNotificationsSuppressed,true);
 assert.equal(h.requests.length,1);assert.equal(h.requests[0].method,'DELETE');
 assert.equal(h.requests[0].params.sendUpdates,'none');assert.match(h.requests[0].url,/stored-event$/);
 assert.equal(h.data.calendarCancellationStatus,'removed');
});
test('repeated cancellation is idempotent',async()=>{
 const h=harness();await h.coordinator.cancel(h.ref);await h.coordinator.cancel(h.ref);
 assert.equal(h.requests.length,1);assert.equal(h.data.cancelledAt,123);
});
test('failed calendar deletion is pending and can be retried',async()=>{
 const h=harness();h.fail(503);assert.equal((await h.coordinator.cancel(h.ref)).calendarUpdated,false);
 assert.equal(h.data.status,'cancelled');assert.equal(h.data.calendarCancellationStatus,'pending');
 h.fail(null);assert.equal(await h.coordinator.removeCalendar(h.ref),true);
 assert.equal(h.data.calendarCancellationError,undefined);
});
for(const status of [404,410])test(`missing calendar event (${status}) counts as removed`,async()=>{
 const h=harness();h.fail(status);assert.equal((await h.coordinator.cancel(h.ref)).calendarUpdated,true);
 assert.match(h.requests[0].url,/deterministic-original$/);
});
test('an in-flight send prevents successful cancellation until it finishes',async()=>{
 const h=harness();let started,finish;
 const ready=new Promise(r=>started=r),gate=new Promise(r=>finish=r);
 const delivery=h.coordinator.effect(h.ref,async()=>{started();await gate;return 'sent'});
 await ready;await assert.rejects(h.coordinator.cancel(h.ref),e=>e.status===409);
 assert.equal(h.data.status,'confirmed');finish();await delivery;
 await h.coordinator.cancel(h.ref);let sent=false;
 assert.equal(await h.coordinator.effect(h.ref,async()=>{sent=true}),false);assert.equal(sent,false);
});
test('failed effects release their lock',async()=>{
 const h=harness();await assert.rejects(h.coordinator.effect(h.ref,async()=>{throw new Error('failure')}));
 assert.equal(Object.keys(h.data.activeBookingEffects).length,0);
 assert.equal((await h.coordinator.cancel(h.ref)).cancelled,true);
});
test('legacy reminder sending state also blocks cancellation',async()=>{
 const h=harness({status:'confirmed',whatsappReminders:{reminder:{status:'sending'}}});
 await assert.rejects(h.coordinator.cancel(h.ref),e=>e.status===409);assert.equal(h.requests.length,0);
});
test('pending payments cannot be silently converted into cancelled confirmed appointments',async()=>{
 const h=harness({status:'payment_pending'});await assert.rejects(h.coordinator.cancel(h.ref),e=>e.status===409);
});
test('unknown appointments return not found',async()=>{
 const h=harness(null);await assert.rejects(h.coordinator.cancel(h.ref),e=>e.status===404);
});
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
test('late payment callback cannot resurrect cancellation or send confirmations', async()=>{
 const ref={};let writes=0,sends=0;
 const firestore=()=>({collection:()=>({doc:()=>ref}),runTransaction:async fn=>fn({get:async()=>({exists:true,data:()=>({status:'cancelled',stripeCheckoutSessionId:'paid-session'})}),update:()=>writes++})});
 const context=vm.createContext({admin:{firestore},syncAppointmentCalendarEvent:()=>sends++,sendAppointmentEmails:()=>sends++,sendWhatsappBookingConfirmation:()=>sends++});
 vm.runInContext(source.slice(source.indexOf('async function completePaidAppointment('),source.indexOf('app.post("/api/create-booking-checkout"')),context);
 await context.completePaidAppointment({id:'paid-session',metadata:{appointmentId:'old-booking'},amount_total:6500});
 assert.equal(writes,0);assert.equal(sends,0);
});
test('both admin routes enforce existing dashboard authentication',()=>{
 const registered=[];const guard=()=>{};
 const context=vm.createContext({app:{get:(...args)=>registered.push(args),post:(...args)=>registered.push(args)},requireClinicAvailabilityAdmin:guard});
 vm.runInContext(source.slice(source.indexOf('// Private administration:'),source.indexOf('// Get available dates for the calendar')),context);
 assert.equal(registered.length,2);for(const route of registered)assert.equal(route[1],guard);
});
test('admin UI script is syntactically valid',()=>{
 const html=readFileSync(new URL('../public/manage-appointments/index.html',import.meta.url),'utf8');
 new vm.Script(html.split('<script type="module">')[1].split('</script>')[0]);
});

test('same-origin dashboard POSTs pass CORS, while unknown origins remain rejected',()=>{
 let options;
 const normalized=source.replaceAll('\r\n','\n');
 const end=normalized.indexOf('credentials: true\n}));')+'credentials: true\n}));'.length;
 const context=vm.createContext({app:{use(){}},cors:value=>{options=value;return ()=>{}}});
 vm.runInContext(normalized.slice(normalized.indexOf('const allowedOrigins = ['),end),context);
 let result;
 options.origin('https://motor-medicals-api.onrender.com',(error,allowed)=>result={error,allowed});
 assert.equal(result.error,null);assert.equal(result.allowed,true);
 options.origin('https://untrusted.example',(error,allowed)=>result={error,allowed});
 assert.match(result.error.message,/Not allowed by CORS/);assert.equal(result.allowed,undefined);
});
