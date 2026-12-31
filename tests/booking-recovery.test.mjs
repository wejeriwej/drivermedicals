import { bookingBrand } from '../booking-brand.js';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const emailCode = source.slice(source.indexOf('async function sendAppointmentEmails('), source.indexOf('const confirmationTasks'));
const appointment = { email: 'customer@example.com', paidAmount: 500, remainingAmount: 3800 };
function emailHarness(failRecipient) {
  const calls = [];
  const stored = {};
  const context = vm.createContext({
    bookingBrand, bookingSenderEmail: "admin@prodrivermedicals.com", console: { error() {} }, admin: { firestore: { FieldValue: { arrayUnion: value => [value] } } },
    bookingAdminEmailsForClinic: () => ['admin@example.com'],
    sendBookingEmail: async ({ to }) => { calls.push(to); if (to === failRecipient || (to === 'admin@example.com' && failRecipient === 'admin')) throw new Error('Provider unavailable'); },
    escapeHtml: value => String(value || ''), displayAppointmentDate: () => '',
    clinicDetails: () => ({ address: 'Test clinic' }),
    getRecordsGuidance: () => ({}), bookingEmailHtml: () => '', parkingNoticeHtml: () => '',
    recordsRequirementHtml: () => '', appointmentChecklistHtml: () => '', recordsRequestHtml: () => ''
  });
  vm.runInContext(emailCode, context);
  return { calls, stored, send: data => context.deliverAppointmentEmails(data, { update: async values => Object.assign(stored, values) }) };
}
test('admin is attempted even if customer email fails', async () => {
  const h = emailHarness(appointment.email);
  assert.equal(await h.send(appointment), false);
  assert.equal(h.calls.length, 2);
  assert.equal(h.stored.adminConfirmationEmailSent, true);
  assert.equal(h.stored.customerConfirmationEmailSent, undefined);
});
test('admin failure is retryable without resending customer confirmation', async () => {
  const first = emailHarness('admin');
  assert.equal(await first.send(appointment), false);
  const retry = emailHarness();
  assert.equal(await retry.send({ ...appointment, ...first.stored }), true);
  assert.equal(retry.calls.length, 1);
  assert.equal(retry.calls[0], 'admin@example.com');
});
test('successful deliveries are not repeated', async () => {
  const h = emailHarness();
  assert.equal(await h.send({ ...appointment, customerConfirmationEmailSent: true, adminConfirmationEmailSent: true }), true);
  assert.equal(h.calls.length, 0);
});
test('unpaid holds expire without releasing confirmed bookings', () => {
  const code = source.slice(source.indexOf('function appointmentBlocksSlot('), source.indexOf('function escapeHtml('));
  const context = vm.createContext({ Date });
  vm.runInContext(code, context);
  assert.equal(context.appointmentBlocksSlot({ status: 'payment_pending', expiresAt: { toMillis: () => Date.now() - 1 } }), false);
  assert.equal(context.appointmentBlocksSlot({ status: 'payment_pending', expiresAt: { toMillis: () => Date.now() + 60000 } }), true);
  assert.equal(context.appointmentBlocksSlot({ status: 'confirmed' }), true);
  assert.equal(context.appointmentBlocksSlot({ status: 'cancelled' }), false);
});

test('Leicester has ten-minute Monday starts through 11:50am', () => {
  const code = source.slice(source.indexOf('function leicesterAppointmentTimeSlots('), source.indexOf('const CLINIC_AVAILABILITY_CONFIG'));
  const context = vm.createContext({});
  vm.runInContext(code, context);
  const slots = context.leicesterAppointmentTimeSlots();
  assert.equal(slots.length, 18);
  assert.deepEqual(Array.from(slots.slice(0, 3)), ['9:00am', '9:10am', '9:20am']);
  assert.deepEqual(Array.from(slots.slice(-3)), ['11:30am', '11:40am', '11:50am']);
});

test('new Leicester starts respect existing twenty-minute bookings', () => {
  const code = source.slice(source.indexOf('function timeSlotMinutes('), source.indexOf('function isFutureSlot('));
  const context = vm.createContext({ Number });
  vm.runInContext(code, context);
  const oldBooking = { time: '7:00pm' };
  assert.equal(context.slotOverlapsAppointment('7:10pm', oldBooking, 'leicester'), true);
  assert.equal(context.slotOverlapsAppointment('7:20pm', oldBooking, 'leicester'), false);
  const newBooking = { time: '7:00pm', durationMinutes: 10 };
  assert.equal(context.slotOverlapsAppointment('7:10pm', newBooking, 'leicester'), false);
});

test('full legacy Leicester hours upgrade without opening custom closures', () => {
  const slotCode = source.slice(source.indexOf('function leicesterAppointmentTimeSlots('), source.indexOf('const CLINIC_AVAILABILITY_CONFIG'));
  const availabilityCode = source.slice(source.indexOf('function slotsForDate('), source.indexOf('function requireClinicAvailabilityAdmin('));
  const context = vm.createContext({
    normaliseSingleAvailability: () => ({ closedDates: [], overrides: {} }),
    defaultSlotsForClinic: (_date, clinic) => clinic === 'leicester' ? context.leicesterAppointmentTimeSlots() : []
  });
  vm.runInContext(slotCode + availabilityCode, context);
  const legacy = context.leicesterAppointmentTimeSlots(1250).filter((_, index) => index <= 60 && index % 2 === 0);
  const full = { clinics: { leicester: { closedDates: [], overrides: { '2026-12-14': { slots: legacy } } } } };
  assert.equal(context.slotsForDate('2026-12-14', full, 'leicester').length, 18);
  const custom = { clinics: { leicester: { closedDates: [], overrides: { '2026-12-14': { slots: legacy.slice(0, 8) } } } } };
  assert.equal(context.slotsForDate('2026-12-14', custom, 'leicester').length, 16);
  const override = custom.clinics.leicester.overrides['2026-12-14'];
  override.slots = ['12:00pm', '12:10pm'];
  assert.equal(context.slotsForDate('2026-12-14', custom, 'leicester').length, 0);
  override.slots.push('11:50am');
  assert.deepEqual(Array.from(context.slotsForDate('2026-12-14', custom, 'leicester')), ['11:50am']);
});

test('calendar backfill includes every upcoming confirmed booking without an event', async () => {
  const code = source.slice(source.indexOf('async function backfillUpcomingCalendarEvents('), source.indexOf('const whatsappConfig'));
  const synced = [];
  const documents = [
    { id: 'today', data: () => ({ status: 'confirmed', date: '2026-11-25' }), ref: { id: 'today' } },
    { id: 'future', data: () => ({ status: 'confirmed', date: '2026-12-01' }), ref: { id: 'future' } },
    { id: 'past', data: () => ({ status: 'confirmed', date: '2026-11-24' }), ref: { id: 'past' } },
    { id: 'pending', data: () => ({ status: 'payment_pending', date: '2026-12-02' }), ref: { id: 'pending' } },
    { id: 'existing', data: () => ({ status: 'confirmed', date: '2026-12-03', googleCalendarEventId: 'event-1' }), ref: { id: 'existing' } }
  ];
  const context = vm.createContext({
    bookingCalendarAuth: {},
    londonNow: () => ({ date: '2026-11-25' }),
    isDateKey: value => /^\d{4}-\d{2}-\d{2}$/.test(value),
    admin: { firestore: () => ({ collection: () => ({ get: async () => ({ docs: documents }) }) }) },
    syncAppointmentCalendarEvent: async (_appointment, ref) => { synced.push(ref.id); return true; },
    console: { log() {}, error() {} }
  });
  vm.runInContext(code, context);
  await context.backfillUpcomingCalendarEvents();
  assert.deepEqual(synced, ['today', 'future']);
});

test('WhatsApp reminders use London time, the 36-hour rule and quiet hours', () => {
  const code = source.slice(source.indexOf('const whatsappConfig'), source.indexOf('async function sendAppointmentEmails('));
  const context = {
    bookingBrand, process: { env: {} }, fetch() {}, console,
    app: { post() {} },
    admin: { firestore() {} },
    isDateKey: value => /^\d{4}-\d{2}-\d{2}$/.test(value),
    dateFromKey: value => { const [y, m, d] = value.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); },
    dateKey: date => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`,
    displayAppointmentDate: value => value,
    clinicDetails: () => ({ address: 'Clinic' }),
    clinicId: value => String(value || '').toLowerCase().includes('leicester') ? 'leicester' : 'greenwich'
  };
  vm.createContext(context);
  vm.runInContext(code, context);

  const winter = context.appointmentReminderSchedule({
    date: '2026-12-10', time: '9:00am', createdAt: new Date('2026-12-01T10:00:00Z')
  });
  assert.equal(winter.reminder.at.toISOString(), '2026-12-09T09:00:00.000Z');
  assert.equal(winter.reminder.timing, 'tomorrow');

  const shortNotice = context.appointmentReminderSchedule({
    date: '2026-12-10', time: '9:00am', createdAt: new Date('2026-12-09T10:00:00Z')
  });
  assert.equal(shortNotice.reminder.at.toISOString(), '2026-12-10T07:00:00.000Z');
  assert.equal(shortNotice.reminder.leadTimeHours, 3.5);
  assert.equal(shortNotice.reminder.timing, 'today');

  const lateEvening = context.appointmentReminderSchedule({
    date: '2026-12-10', time: '1:00am', createdAt: new Date('2026-12-08T10:00:00Z')
  });
  assert.equal(lateEvening.reminder.at.toISOString(), '2026-12-09T07:00:00.000Z');
  const movedShortNotice = context.appointmentReminderSchedule({
    date: '2026-12-10', time: '9:00am', createdAt: '2026-12-01T10:00:00Z', reminderBasisAt: '2026-12-09T10:00:00Z'
  });
  assert.equal(movedShortNotice.reminder.leadTimeHours, 3.5);
  assert.equal(movedShortNotice.reminder.at.toISOString(), '2026-12-10T07:00:00.000Z');
  const movedAdvance = context.appointmentReminderSchedule({
    date: '2027-06-10', time: '10:00am', createdAt: '2026-12-01T10:00:00Z', reminderBasisAt: '2027-06-01T10:00:00Z'
  });
  assert.equal(movedAdvance.reminder.leadTimeHours, 24);
  assert.equal(movedAdvance.reminder.at.toISOString(), '2027-06-09T09:00:00.000Z');
  assert.equal(context.normaliseWhatsappNumber('07501 762 582'), '447501762582');
  assert.equal(context.whatsappTemplateName({ clinic: 'Leicester Clinic', medicalType: 'Taxi / private-hire medical' }), 'appointment_notice_leicester_taxi_v2');
  assert.equal(context.whatsappTemplateName({ clinic: 'London Clinic', medicalType: 'Bus / coach medical' }), 'appointment_notice_london_other_v2');
});

test('appointment slots run every 30 minutes from 9am through 10pm', () => {
  const code = source.slice(source.indexOf('function appointmentTimeSlots('), source.indexOf('function dateKey('));
  const context = vm.createContext({});
  vm.runInContext(code, context);
  const slots = [...context.appointmentTimeSlots()];
  assert.equal(slots.length, 27);
  assert.equal(slots[0], '9:00am');
  assert.equal(slots[1], '9:30am');
  assert.equal(slots[2], '10:00am');
  assert.equal(slots.at(-1), '10:00pm');
});

test('bookable appointments are no longer restricted to Wednesdays', () => {
  const code = source.slice(source.indexOf('function appointmentTimeSlots('), source.indexOf('app.get("/api/admin/clinic-availability"'));
  const context = vm.createContext({ Date, Intl, APPOINTMENT_START_DATE: '2026-09-09' });
  vm.runInContext(code, context);
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const date = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrow.getUTCDate()).padStart(2, '0')}`;
  assert.equal(context.isBookableAppointment(date, '9:00am', context.normaliseAvailabilityConfig({})), true);
});

test('same-day evening bookings close at 2pm London time', () => {
    const code = source.slice(source.indexOf('function appointmentTimeSlots('), source.indexOf('app.get("/api/admin/clinic-availability"'));
  const bookingAt = instant => {
    class ClockDate extends Date {
      constructor(...args) { super(...(args.length ? args : [instant])); }
      static now() { return new Date(instant).getTime(); }
    }
    const context = vm.createContext({ Date: ClockDate, Intl, APPOINTMENT_START_DATE: '2026-09-09' });
    vm.runInContext(code, context);
    const availability = context.normaliseAvailabilityConfig({});
    return (date, time) => context.isBookableAppointment(date, time, availability);
  };
  const beforeCutoff = bookingAt('2026-11-05T13:59:00Z');
  assert.equal(beforeCutoff('2026-11-05', '5:00pm'), false);
  assert.equal(beforeCutoff('2026-11-05', '5:30pm'), true);
  assert.equal(beforeCutoff('2026-11-05', '10:00pm'), true);
  assert.equal(beforeCutoff('2026-11-06', '9:00am'), true);

  const atCutoff = bookingAt('2026-11-05T14:00:00Z');
  assert.equal(atCutoff('2026-11-05', '5:30pm'), false);
  assert.equal(atCutoff('2026-11-06', '9:00am'), true);

  // British Summer Time is UTC+1, so the cutoff is 13:00 UTC in July.
  assert.equal(bookingAt('2027-07-01T12:59:00Z')('2027-07-01', '5:30pm'), true);
  assert.equal(bookingAt('2027-07-01T13:00:00Z')('2027-07-01', '5:30pm'), false);
});

test('the instant calendar follows the same-day cutoff and evening slot rules', () => {
  const clientSource = readFileSync(new URL('../public/added.js', import.meta.url), 'utf8');
  const code = clientSource.slice(clientSource.indexOf('function fallbackDates()'), clientSource.indexOf('let dateAvailabilityRequest'));
  const context = vm.createContext({
    Date,
    APPOINTMENT_START_DATE: '2026-09-09',
    selectedClinicId: () => 'greenwich',
    londonNow: () => ({ date: '2026-11-05', minutes: 13 * 60 + 59 }),
    dateFromKey: value => new Date(`${value}T12:00:00Z`),
    dateKey: value => value.toISOString().slice(0, 10),
    calendarDateLabel: value => value,
    slotMinutes: time => {
      const [, hour, minute, period] = /^(\d+):(\d+)(am|pm)$/.exec(time);
      return Number(hour) % 12 * 60 + Number(minute) + (period === 'pm' ? 720 : 0);
    }
  });
  vm.runInContext(code, context);
  assert.equal(context.fallbackDates()[0].date, '2026-11-05');
  assert.equal(context.fallbackSlots('2026-11-05').find(slot => slot.time === '5:00pm').available, false);
  assert.equal(context.fallbackSlots('2026-11-05').find(slot => slot.time === '5:30pm').available, true);
  context.londonNow = () => ({ date: '2026-11-05', minutes: 14 * 60 });
  assert.equal(context.fallbackDates()[0].date, '2026-11-06');
  assert.equal(context.fallbackSlots('2026-11-05').find(slot => slot.time === '5:30pm').available, false);
});

test('calendar times preserve London wall time and appointment duration', () => {
  const code = source.slice(source.indexOf('function calendarDateTime('), source.indexOf('function calendarEventId('));
  const context = vm.createContext({ Date, isDateKey: value => /^\d{4}-\d{2}-\d{2}$/.test(value) });
  vm.runInContext(code, context);
  assert.equal(context.calendarDateTime('2026-12-01', '9:00am'), '2026-12-01T09:00:00');
  assert.equal(context.calendarDateTime('2026-07-01', '5:30pm', 30), '2026-07-01T18:00:00');
  assert.equal(context.calendarDateTime('2026-12-01', '10:00pm', 30), '2026-12-01T22:30:00');
});
