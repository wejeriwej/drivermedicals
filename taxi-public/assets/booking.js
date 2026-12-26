const apiOrigin = 'https://motor-medicals-api.onrender.com';
const form = document.querySelector('#booking');
const { clinic, date, time, authority, otherCouncil, discountCode } = form.elements;
const otherAuthority = document.querySelector('#other-authority');
const leicesterCouncilNote = document.querySelector('#leicester-council-note');
const apply = document.querySelector('#apply');
const confirm = document.querySelector('#confirm');
const bookingStatus = document.querySelector('#booking-status');
const quoteStatus = document.querySelector('#quote-message');
const total = document.querySelector('#total');
const pounds = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const params = new URLSearchParams(location.search);
const basePrice = 9500;
let datesRequest;
let timesRequest;
let pending = false;
let quotedCode = '';

async function api(path, { body, signal } = {}) {
  const request = body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }
    : { signal, cache: 'no-store' };
  const response = await fetch(apiOrigin + '/api/' + path, request);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The booking service is unavailable. Try again or call 07501 762582.');
  return result;
}

function placeholder(select, text) {
  select.replaceChildren(new Option(text, ''));
  select.disabled = true;
}

function showMessage(element, message, error = false) {
  element.textContent = message;
  element.classList.toggle('error', error);
}

function syncConfirm() {
  confirm.disabled = pending || !time.value;
}

async function loadDates() {
  leicesterCouncilNote.hidden = clinic.value !== 'leicester';
  datesRequest?.abort();
  timesRequest?.abort();
  placeholder(time, 'Choose a date first');
  placeholder(date, clinic.value ? 'Loading dates…' : 'Choose a clinic first');
  showMessage(bookingStatus, '');
  syncConfirm();
  if (!clinic.value) return;
  const controller = new AbortController();
  datesRequest = controller;
  try {
    const { dates } = await api('available-dates?clinic=' + encodeURIComponent(clinic.value), { signal: controller.signal });
    if (controller.signal.aborted) return;
    const available = dates.filter(day => day.available);
    placeholder(date, available.length ? 'Select a date' : 'No dates currently available');
    for (const day of available) date.add(new Option(day.label, day.date));
    date.disabled = !available.length;
  } catch (error) {
    if (controller.signal.aborted) return;
    placeholder(date, 'Dates could not load');
    showMessage(bookingStatus, 'Dates could not load. Select the clinic again or call 07501 762582.', true);
  }
}

async function loadTimes() {
  timesRequest?.abort();
  placeholder(time, date.value ? 'Loading times…' : 'Choose a date first');
  showMessage(bookingStatus, '');
  syncConfirm();
  if (!date.value) return;
  const controller = new AbortController();
  timesRequest = controller;
  try {
    const { slots } = await api('available-slots/' + encodeURIComponent(date.value) + '?clinic=' + encodeURIComponent(clinic.value), { signal: controller.signal });
    if (controller.signal.aborted) return;
    const available = slots.filter(slot => slot.available);
    placeholder(time, available.length ? 'Select a time' : 'No times left on this date');
    for (const slot of available) time.add(new Option(slot.time, slot.time));
    time.disabled = !available.length;
  } catch (error) {
    if (controller.signal.aborted) return;
    placeholder(time, 'Times could not load');
    showMessage(bookingStatus, 'Times could not load. Choose the date again or call 07501 762582.', true);
  }
}

function updateAuthority() {
  const isOther = authority.value === 'Other licensing authority';
  otherAuthority.hidden = !isOther;
  otherCouncil.required = isOther;
}

async function quoteDiscount() {
  const code = discountCode.value.trim();
  if (!code) {
    showMessage(quoteStatus, 'Enter a code to check your discount.', true);
    return;
  }
  apply.disabled = true;
  showMessage(quoteStatus, 'Checking your code…');
  try {
    const price = await api('taxi-booking-quote', { body: { discountCode: code } });
    if (discountCode.value.trim() !== code) return;
    quotedCode = code;
    total.value = pounds.format(price.remainingAmount / 100);
    showMessage(quoteStatus, pounds.format(price.discountAmount / 100) + ' discount applied.');
  } catch (error) {
    if (discountCode.value.trim() === code) showMessage(quoteStatus, error.message, true);
  } finally {
    apply.disabled = false;
  }
}

clinic.addEventListener('change', loadDates);
window.addEventListener('pageshow', () => {
  leicesterCouncilNote.hidden = clinic.value !== 'leicester';
});
date.addEventListener('change', loadTimes);
time.addEventListener('change', () => { showMessage(bookingStatus, ''); syncConfirm(); });
authority.addEventListener('change', updateAuthority);
apply.addEventListener('click', quoteDiscount);
discountCode.addEventListener('input', () => {
  quotedCode = '';
  total.value = pounds.format(basePrice / 100);
  showMessage(quoteStatus, '');
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (pending || !time.value || !form.reportValidity()) return;
  const code = discountCode.value.trim();
  if (code && code !== quotedCode) {
    await quoteDiscount();
    if (discountCode.value.trim() === quotedCode) showMessage(bookingStatus, 'Review your updated price, then confirm the appointment.');
    return;
  }
  const body = Object.fromEntries(new FormData(form));
  body.council = authority.value.startsWith('Other') ? otherCouncil.value.trim() : authority.value;
  delete body.authority;
  delete body.otherCouncil;
  pending = true;
  syncConfirm();
  apply.disabled = true;
  confirm.textContent = 'Confirming appointment…';
  showMessage(bookingStatus, '');
  try {
    const result = await api('taxi-book-appointment', { body });
    if (!result.success || !result.booking) throw new Error('Booking confirmation could not be loaded. Call 07501 762582 to check your appointment.');
    const { date: bookedDate, time: bookedTime, clinic: address, remainingAmount } = result.booking;
    document.querySelector('#appointment-details').textContent =
      bookedDate + ' at ' + bookedTime + ' · ' + address.replace(/^5 Peyton Place\b/, 'Peyton Place') + ' · Pay ' + pounds.format(remainingAmount / 100) + ' at the clinic.';
    document.querySelector('#confirmation-email').textContent = result.confirmationEmailSent
      ? 'We sent your booking and preparation details by email.'
      : 'Your slot is confirmed. If your email does not arrive, contact the clinic for your preparation details.';
    document.querySelector('#booking-fields').hidden = true;
    const confirmation = document.querySelector('#confirmation');
    confirmation.hidden = false;
    confirmation.focus();
  } catch (error) {
    if (error.message.includes('has just been booked')) {
      await loadTimes();
    }
    showMessage(bookingStatus, error.message, true);
  } finally {
    pending = false;
    apply.disabled = false;
    confirm.textContent = 'Confirm appointment ↗';
    syncConfirm();
  }
});

if (['greenwich', 'leicester'].includes(params.get('clinic'))) {
  clinic.value = params.get('clinic');
  loadDates();
}
if (params.get('council') === 'tfl') authority.selectedIndex = 1;
if (params.get('council') === 'wolverhampton') authority.selectedIndex = 2;
updateAuthority();
