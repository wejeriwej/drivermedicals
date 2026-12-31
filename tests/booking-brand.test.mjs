import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {bookingBrand} from '../booking-brand.js';
const source=readFileSync(new URL('../server.js',import.meta.url),'utf8');
const taxi={bookingSource:'taxidrivermedicals.com',firstName:'Test',lastName:'Customer',email:'customer@example.com',phone:'07501762582',medicalType:'Taxi / Private-Hire Medical',council:'TfL',clinic:'London Clinic',date:'2027-01-05',time:'10:00am',appointmentPrice:9500,remainingAmount:9500,whatsappReminderConsent:true};

test('brand selection uses the booking website, not medical type',()=>{
 assert.equal(bookingBrand(taxi).name,'Taxi Driver Medicals');assert.equal(bookingBrand(taxi).email,'info@taxidrivermedicals.com');
 assert.equal(bookingBrand({...taxi,bookingSource:undefined}).name,'Pro Driver Medicals');
 assert.equal(bookingBrand({...taxi,bookingSource:'hgvdrivermedicals.com'}).name,'HGV Driver Medicals');
 assert.equal(bookingBrand({...taxi,bookingSource:'taxidrivermedicals.com.evil.example'}).taxi,false);
});
function emailContext(clinicIdValue="greenwich"){const sent=[];const updates=[];
 const context=vm.createContext({clinicId:()=>clinicIdValue,bookingBrand,bookingSenderEmail:'admin@prodrivermedicals.com',console,
 admin:{firestore:{FieldValue:{arrayUnion:x=>[x]}}},
 clinicDetails:()=>({id:clinicIdValue,address:'5 Peyton Place, Greenwich, London, SE10 8RS'}),
 displayAppointmentDate:date=>date,bookingAdminEmailsForClinic:()=>['admin.prodrivermedicals@gmail.com'],
 sendBookingEmail:async data=>sent.push(data)});
 vm.runInContext(source.slice(source.indexOf('function escapeHtml('),source.indexOf('const bookingCalendarId')),context);
 vm.runInContext(source.slice(source.indexOf('async function sendAppointmentEmails('),source.indexOf('const confirmationTasks')),context);
 return {sent,updates,send:a=>context.deliverAppointmentEmails(a,{update:async values=>updates.push(values)})};
}
test('Taxi customer and admin confirmations use Taxi sender and brand throughout',async()=>{
 const h=emailContext();assert.equal(await h.send(taxi),true);assert.ok(h.sent.length>1);
 for(const email of h.sent){assert.equal(email.senderName,'Taxi Driver Medicals');assert.equal(email.senderEmail,'info@taxidrivermedicals.com');assert.equal(email.replyTo,'info@taxidrivermedicals.com');assert.doesNotMatch(decodeURIComponent(email.html.replace(/%(?![0-9A-Fa-f]{2})/g,"%25")),/Pro Driver Medicals|prodrivermedicals\.com|PDM Leicester/);assert.match(email.html,/Taxi Driver Medicals/)}
 assert.equal(h.sent[0].subject,'Your Taxi Driver Medicals Appointment Confirmation');
 assert.match(decodeURIComponent(h.sent[0].html.replace(/%(?![0-9A-Fa-f]{2})/g,"%25")),/with Taxi Driver Medicals/);
 assert.match(h.sent[0].html,/95\.00/);
});
test('other sites retain existing branding and sender',async()=>{
 const h=emailContext();await h.send({...taxi,bookingSource:'prodrivermedicals.com'});
 assert.equal(h.sent[0].senderName,'Pro Driver Medicals');assert.equal(h.sent[0].senderEmail,'admin@prodrivermedicals.com');assert.match(h.sent[0].html,/Pro Driver Medicals/);
});

test('HGV, bus, coach and D4 confirmations omit the entire records box in customer and admin copies',async()=>{
 for (const medicalType of ['HGV / LGV Medical','Bus / Coach Medical','PCV Medical','D4 Medical']) {
  for (const bookingSource of ['prodrivermedicals.com','hgvdrivermedicals.com']) {
   const h=emailContext();await h.send({...taxi,medicalType,bookingSource,council:''});
   assert.ok(h.sent.length>1);
   for (const email of h.sent) {
    assert.doesNotMatch(email.html,/RECORDS REQUIRED|Recent GP medical summary|border:4px solid #c74412|Open email app to request records|<strong[^>]*>Medical records<\/strong>/i);
    assert.match(email.html,/Form of ID/);
   }
  }
 }
});

test('taxi confirmations retain their records box in customer and admin copies across both brands',async()=>{
 for (const bookingSource of ['prodrivermedicals.com','taxidrivermedicals.com']) {
  for (const medicalType of ['Taxi / Private-Hire Medical','Taxi and HGV medical','PCO Medical']) {
   const h=emailContext();await h.send({...taxi,medicalType,bookingSource});
   for (const email of h.sent) {
    assert.match(email.html,/RECORDS REQUIRED/);
    assert.match(email.html,/border:4px solid #c74412/);
    assert.match(email.html,/<strong[^>]*>Medical records<\/strong>/);
   }
  }
 }
});
test('email provider request sets actual From and Reply-To to the Taxi mailbox',async()=>{
 let payload;const context=vm.createContext({process:{env:{BREVO_API_KEY:'test-key'}},bookingSenderEmail:'admin@prodrivermedicals.com',bookingEmailTransport:null,fetch:async(_url,options)=>{payload=JSON.parse(options.body);return {ok:true,json:async()=>({messageId:'test'})}}});
 vm.runInContext(source.slice(source.indexOf('async function sendBookingEmail('),source.indexOf('const app = express')),context);
 await context.sendBookingEmail({to:'customer@example.com',subject:'Test',html:'Test',senderName:'Taxi Driver Medicals',senderEmail:'info@taxidrivermedicals.com'});
 assert.deepEqual(payload.sender,{name:'Taxi Driver Medicals',email:'info@taxidrivermedicals.com'});assert.equal(payload.replyTo.email,'info@taxidrivermedicals.com');
});
test('Taxi messages cannot silently fall back to the Pro Gmail sender',async()=>{
 const context=vm.createContext({process:{env:{}},bookingSenderEmail:'admin@prodrivermedicals.com',bookingEmailTransport:{sendMail:()=>assert.fail('wrong sender fallback')}});
 vm.runInContext(source.slice(source.indexOf('async function sendBookingEmail('),source.indexOf('const app = express')),context);
 await assert.rejects(context.sendBookingEmail({to:'customer@example.com',senderEmail:'info@taxidrivermedicals.com'}),/verified sender/);
});
test('Taxi calendar creation uses Taxi Medicals while sharing the same calendar',async()=>{
 const requests=[];const firestore=Object.assign(()=>{}, {FieldValue:{serverTimestamp:()=>123,delete:()=>null}});
 const context=vm.createContext({bookingBrand,bookingCalendarAuth:{request:async r=>requests.push(r)},bookingCalendarId:'shared-calendar',calendarEventId:()=> 'existing-booking-event',calendarDateTime:()=> '2027-01-05T10:00:00',clinicDetails:()=>({id:'greenwich',address:'5 Peyton Place'}),admin:{firestore},console});
 vm.runInContext(source.slice(source.indexOf('async function createAppointmentCalendarEvent('),source.indexOf('async function backfillUpcomingCalendarEvents(')),context);
 assert.equal(await context.createAppointmentCalendarEvent(taxi,{id:'booking',update:async()=>{}}),true);
 assert.equal(requests[0].data.summary,'Taxi Medicals – Test Customer');assert.equal(requests[0].data.id,'existing-booking-event');assert.equal(requests[0].params.sendUpdates,'none');
});
test('Taxi WhatsApp template routing is separate for both clinics',()=>{
 const context=vm.createContext({bookingBrand,clinicId:x=>String(x).toLowerCase().includes('leicester')?'leicester':'greenwich'});
 vm.runInContext(source.slice(source.indexOf('function isTaxiMedical('),source.indexOf('async function sendWhatsappAppointmentMessage(')),context);
 assert.equal(context.whatsappTemplateName(taxi),'taxi_driver_medicals_london_taxi_v2');
 assert.equal(context.whatsappTemplateName({...taxi,clinicId:'leicester'}),'taxi_driver_medicals_leicester_taxi_v2');
 assert.equal(context.whatsappMedicalLabel(taxi),'Taxi medical');
 assert.equal(context.whatsappMedicalLabel({...taxi,bookingSource:undefined}),'Taxi medical');
 assert.equal(context.whatsappMedicalLabel({...taxi,bookingSource:'prodrivermedicals.com',medicalType:'PCO medical'}),'Taxi medical');
 assert.equal(context.whatsappTemplateName({...taxi,bookingSource:undefined}),'appointment_notice_london_taxi_v3');
});
test('Taxi template bodies contain only Taxi branding',()=>{
 const templates=readFileSync(new URL('../TAXI-WHATSAPP-TEMPLATES.md',import.meta.url),'utf8');
 assert.match(templates,/taxi_driver_medicals_london_taxi/);assert.match(templates,/taxi_driver_medicals_leicester_taxi/);assert.doesNotMatch(templates,/Pro Driver Medicals/);assert.match(templates,/Taxi Driver Medicals/);
});

test('Revised WhatsApp requests use English and preserve four booking variables',async()=>{
 let payload;
 const context=vm.createContext({bookingBrand,clinicId:()=> 'greenwich',normaliseWhatsappNumber:()=> '447501762582',displayAppointmentDate:x=>x,whatsappConfig:{phoneNumberId:'test',accessToken:'test',language:'en'},fetch:async(_url,options)=>{payload=JSON.parse(options.body);return {ok:true,json:async()=>({messages:[{id:'test'}]})}}});
 vm.runInContext(source.slice(source.indexOf('function isTaxiMedical('),source.indexOf('async function sendWhatsappBookingConfirmation(')),context);
 await context.sendWhatsappAppointmentMessage(taxi,'confirmation',null);
 assert.equal(payload.template.language.code,'en');
 assert.equal(payload.template.components[0].parameters.length,4);
 await context.sendWhatsappAppointmentMessage({...taxi,bookingSource:undefined},'confirmation',null);
 assert.equal(payload.template.language.code,'en');
});

test('London replacement uses the approved legacy template only on a definite pending-template rejection',async()=>{
 const requests=[];let failureCode=132001;
 const context=vm.createContext({bookingBrand,clinicId:()=> 'greenwich',normaliseWhatsappNumber:()=> '447501762582',displayAppointmentDate:x=>x,whatsappConfig:{phoneNumberId:'test',accessToken:'test',language:'en'},fetch:async(_url,options)=>{const payload=JSON.parse(options.body);requests.push(payload);return /_v[23]$/.test(payload.template.name)?{ok:false,status:400,json:async()=>({error:{code:failureCode}})}:{ok:true,json:async()=>({messages:[{id:'legacy'}]})}}});
 vm.runInContext(source.slice(source.indexOf('function isTaxiMedical('),source.indexOf('async function sendWhatsappBookingConfirmation(')),context);
 const appointment={...taxi,bookingSource:'prodrivermedicals.com'};
 assert.equal(await context.sendWhatsappAppointmentMessage(appointment,'reminder','tomorrow'),'legacy');
 assert.deepEqual(requests.map(x=>x.template.name),['appointment_notice_london_taxi_v3','appointment_notice_london_taxi_v2','appointment_notice_london_taxi']);
 assert.equal(requests[1].template.components[0].parameters[1].text,'Taxi medical');
 failureCode=131000;requests.length=0;
 await assert.rejects(context.sendWhatsappAppointmentMessage(appointment,'reminder','tomorrow'),/WhatsApp API returned/);
 assert.equal(requests.length,1);
});



test('Taxi fallback preserves brand and original UK English language only on missing template',async()=>{
 const requests=[];
 const context=vm.createContext({bookingBrand,clinicId:()=> 'leicester',normaliseWhatsappNumber:()=> '447501762582',displayAppointmentDate:x=>x,whatsappConfig:{phoneNumberId:'test',accessToken:'test',language:'en'},fetch:async(_url,options)=>{const p=JSON.parse(options.body);requests.push(p);return p.template.name.endsWith('_v2')?{ok:false,status:400,json:async()=>({error:{code:132001}})}:{ok:true,json:async()=>({messages:[{id:'accepted'}]})}}});
 vm.runInContext(source.slice(source.indexOf('function isTaxiMedical('),source.indexOf('async function sendWhatsappBookingConfirmation(')),context);
 assert.equal(await context.sendWhatsappAppointmentMessage(taxi,'confirmation',null),'accepted');
 assert.deepEqual(requests.map(x=>[x.template.name,x.template.language.code]),[['taxi_driver_medicals_leicester_taxi_v2','en'],['taxi_driver_medicals_leicester_taxi','en_GB']]);
});
test('revised routing covers both taxi clinics and Greenwich D4 without changing Leicester D4',()=>{
 const c=vm.createContext({bookingBrand,clinicId:x=>x,whatsappConfig:{language:'en'}});
 vm.runInContext(source.slice(source.indexOf('function isTaxiMedical('),source.indexOf('async function sendWhatsappAppointmentMessage(')),c);
 assert.equal(c.whatsappTemplateName({...taxi,bookingSource:undefined,clinicId:'leicester'}),'appointment_notice_leicester_taxi_v2');
 assert.equal(c.whatsappTemplateName({...taxi,bookingSource:undefined,medicalType:'Bus / Coach',clinicId:'greenwich'}),'appointment_notice_london_other_v2');
 assert.equal(c.whatsappTemplateName({...taxi,bookingSource:undefined,medicalType:'HGV / LGV',clinicId:'leicester'}),'appointment_notice_leicester_other');
});

test('HGV website emails use HGV branding for customers and clinic admin copies',async()=>{
 for (const clinic of ['greenwich','leicester']) {
  const h=emailContext(clinic);await h.send({...taxi,bookingSource:'hgvdrivermedicals.com',medicalType:'HGV / LGV Medical',council:''});
  assert.ok(h.sent.length>1);
  assert.equal(h.sent[0].subject,'Your HGV Driver Medicals Appointment Confirmation');
  for (const email of h.sent) {
   assert.equal(email.senderName,'HGV Driver Medicals');
   assert.match(email.html,/HGV Driver Medicals/);
   assert.doesNotMatch(email.html,/Pro Driver Medicals|PDM Leicester|taxidrivermedicals|RECORDS REQUIRED/);
  }
 }
});
test('HGV source matching accepts only the intended domain variants',()=>{
 for (const bookingSource of ['hgvdrivermedicals.com','www.hgvdrivermedicals.com','https://hgvdrivermedicals.com/','https://www.hgvdrivermedicals.com']) assert.equal(bookingBrand({bookingSource}).hgv,true);
 for (const bookingSource of ['hgvdrivermedicals.com.evil.example','https://evil.example/hgvdrivermedicals.com','prodrivermedicals.com','taxidrivermedicals.com']) assert.notEqual(bookingBrand({bookingSource}).hgv,true);
});
test('HGV WhatsApp uses its own English templates for both clinics and never falls back to Pro branding',async()=>{
 const requests=[];let missing=false;
 const c=vm.createContext({bookingBrand,clinicId:x=>x,normaliseWhatsappNumber:()=> '447501762582',displayAppointmentDate:x=>x,whatsappConfig:{phoneNumberId:'test',accessToken:'test',language:'en_GB'},fetch:async(_url,options)=>{requests.push(JSON.parse(options.body));return missing?{ok:false,status:400,json:async()=>({error:{code:132001}})}:{ok:true,json:async()=>({messages:[{id:'accepted'}]})}}});
 vm.runInContext(source.slice(source.indexOf('function isTaxiMedical('),source.indexOf('async function sendWhatsappBookingConfirmation(')),c);
 for(const clinicId of ['greenwich','leicester']) {
  const a={...taxi,bookingSource:'hgvdrivermedicals.com',medicalType:'Bus / Coach Medical',clinicId};
  await c.sendWhatsappAppointmentMessage(a,'confirmation',null);
  const p=requests.at(-1);
  assert.equal(p.template.name,'hgv_driver_medicals_'+(clinicId==='leicester'?'leicester':'london')+'_other');
  assert.equal(p.template.language.code,'en');
  assert.equal(p.template.components[0].parameters[1].text,'Bus/Coach Medical');
 }
 requests.length=0;missing=true;
 await assert.rejects(c.sendWhatsappAppointmentMessage({...taxi,bookingSource:'hgvdrivermedicals.com'},'reminder','tomorrow'),/WhatsApp API returned/);
 assert.equal(requests.length,1);
});

test('HGV mail uses its verified From and Reply-To in the authenticated Brevo account',async()=>{
 let payload,headers;
 const c=vm.createContext({process:{env:{TAXI_BREVO_API_KEY:'shared-verified-account',BREVO_API_KEY:'pro-account'}},bookingSenderEmail:'admin@prodrivermedicals.com',bookingEmailTransport:null,fetch:async(_url,options)=>{payload=JSON.parse(options.body);headers=options.headers;return {ok:true,json:async()=>({messageId:'test'})}}});
 vm.runInContext(source.slice(source.indexOf('async function sendBookingEmail('),source.indexOf('const app = express')),c);
 await c.sendBookingEmail({to:'customer@example.com',html:'Test',senderName:'HGV Driver Medicals',senderEmail:'info@hgvdrivermedicals.com'});
 assert.equal(headers['api-key'],'shared-verified-account');
 assert.deepEqual(payload.sender,{name:'HGV Driver Medicals',email:'info@hgvdrivermedicals.com'});
 assert.equal(payload.replyTo.email,'info@hgvdrivermedicals.com');
});

test('Pro confirmations use admin at the Pro domain through the authenticated Brevo account',async()=>{
 const h=emailContext();await h.send({...taxi,bookingSource:'prodrivermedicals.com'});
 for(const message of h.sent){assert.equal(message.senderEmail,'admin@prodrivermedicals.com');assert.equal(message.replyTo,'admin@prodrivermedicals.com');}
 let payload,headers;
 const c=vm.createContext({process:{env:{TAXI_BREVO_API_KEY:'taxi-account',BREVO_API_KEY:'verified-pro-account'}},bookingSenderEmail:'admin.prodrivermedicals@gmail.com',bookingEmailTransport:null,fetch:async(_url,options)=>{payload=JSON.parse(options.body);headers=options.headers;return {ok:true,json:async()=>({messageId:'test'})}}});
 vm.runInContext(source.slice(source.indexOf('async function sendBookingEmail('),source.indexOf('const app = express')),c);
 await c.sendBookingEmail(h.sent[0]);
 assert.equal(headers['api-key'],'verified-pro-account');assert.equal(payload.sender.email,'admin@prodrivermedicals.com');assert.equal(payload.replyTo.email,'admin@prodrivermedicals.com');
});
