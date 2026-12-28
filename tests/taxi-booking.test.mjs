
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import vm from 'node:vm';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const bookingCode = server.slice(server.indexOf('const TAXI_APPOINTMENT_PRICE'), server.indexOf('app.get("/health"'));
const clinicsCode = server.slice(server.indexOf('const CLINICS ='), server.indexOf('function isDateKey('));

function harness() {
  const routes = new Map();
  const appointments = new Map();
  const read = ref => ({ exists: appointments.has(ref), data: () => appointments.get(ref) });
  const db = {
    collection(name) {
      assert.equal(name, 'appointments');
      return { doc: id => id, where: (_, __, date) => ({ date }) };
    },
    runTransaction: callback => callback({
      get: async ref => typeof ref === 'string' ? read(ref) : {
        docs: [...appointments.keys()].map(read).filter(doc => doc.data().date === ref.date),
      },
      create(ref, data) {
        assert.equal(appointments.has(ref), false);
        appointments.set(ref, data);
      },
    }),
  };
  const firestore = Object.assign(() => db, { FieldValue: { serverTimestamp: () => 'now' } });
  const context = {
    app: { post: (paths, handler) => [paths].flat().forEach(path => routes.set(path, handler)) },
    admin: { firestore },
    BOOKING_PREPAYMENT_REQUIRED: false,
    process: { env: { TAXI_BOOKING_DISCOUNTS: '{"TEST_ONLY":1500}', HGV_BOOKING_DISCOUNTS: '{"HGV_TEST":500}' } },
    randomBytes,
    console: { log() {}, error() {} },
    getClinicAvailabilityConfig: async () => ({}),
    isBookableAppointment: () => true,
    slotOverlapsAppointment: (time, appointment) => time === appointment.time,
    appointmentBlocksSlot: () => true,
    syncAppointmentCalendarEvent: async () => {},
    sendAppointmentEmails: async () => false,
    sendWhatsappBookingConfirmation: async () => {},
    displayAppointmentDate: date => date,
  };
  vm.runInNewContext(clinicsCode + bookingCode, context);
  return {
    appointments,
    async request(path, body) {
      const result = { status: 200 };
      const res = {
        status(code) { result.status = code; return this; },
        json(data) { result.data = data; },
        set() {},
      };
      await routes.get(path)({ path, body }, res);
      return result;
    },
  };
}

const appointment = {
  medicalType: 'Taxi / private-hire medical',
  clinic: 'greenwich',
  council: 'TfL',
  date: '2099-01-03',
  time: '10:00am',
  firstName: 'Test',
  lastName: 'Booking',
  email: 'booking@example.invalid',
  phone: '07000000000',
};
const taxiRoute = '/api/taxi-book-appointment';
const proRoute = '/api/book-appointment';

test('taxi bookings use the server price and reject unconfigured discount codes', async () => {
  const { request, appointments } = harness();
  const fullPrice = await request('/api/taxi-booking-quote', {});
  assert.equal(fullPrice.data.remainingAmount, 9500);
  assert.equal((await request(taxiRoute, { ...appointment, discountCode: 'INVALID' })).status, 400);
  assert.equal(appointments.size, 0);
  const accepted = await request(taxiRoute, { ...appointment, medicalType: 'HGV', discountCode: 'test_only', remainingAmount: 1 });
  assert.equal(accepted.data.booking.medicalType, 'Taxi / Private-Hire Medical');
  assert.equal(accepted.data.booking.remainingAmount, 8000);
  const saved = appointments.get('greenwich_2099-01-03_1000am');
  assert.equal(saved.appointmentPrice, 9500);
  assert.equal(saved.discountAmount, 1500);
  assert.equal(saved.remainingAmount, 8000);
});

for (const [first, second] of [[taxiRoute, proRoute], [proRoute, taxiRoute]]) {
  test(first + ' blocks the same clinic slot for ' + second, async () => {
    const { request, appointments } = harness();
    assert.equal((await request(first, appointment)).status, 200);
    assert.equal((await request(second, appointment)).status, 409);
    assert.equal((await request(second, { ...appointment, clinic: 'leicester' })).status, 200);
    assert.equal(appointments.size, 2);
    const original = [...appointments.values()].find(record => record.bookingSource === undefined);
    assert.equal(original.remainingAmount, 4900);
  });
}


test('HGV booking prices and conflicts are shared across the three sites', async () => {
  const { request, appointments } = harness();
  const route = '/api/hgv-book-appointment';
  assert.equal((await request(route, appointment)).status, 400);
  const result = await request(route, { ...appointment, medicalType: 'D4 / Coach Medical', discountCode: 'hgv_test' });
  assert.equal(result.status, 200);
  assert.equal(result.data.booking.remainingAmount, 6000);
  assert.equal([...appointments.values()][0].bookingSource, 'hgvdrivermedicals.com');
  assert.equal([...appointments.values()][0].discountCode, 'HGV_TEST');
  assert.equal((await request(taxiRoute, appointment)).status, 409);
  assert.equal((await request(proRoute, appointment)).status, 409);
});
