if (['pro-driver-medicals-uk.web.app', 'pro-driver-medicals-uk.firebaseapp.com'].includes(window.location.hostname)) {
  window.location.replace(`https://prodrivermedicals.com${window.location.pathname}${window.location.search}${window.location.hash}`);
}

const firstHeroBenefit = document.querySelector('.hero ul li');
if (firstHeroBenefit) {
  firstHeroBenefit.textContent = '✓ No pre-payment required!';
  firstHeroBenefit.classList.add('hero-no-prepay');
}
// Keep the Stripe checkout UI and request path ready for a future return to
// pre-payment. Change this to true when the server setting is re-enabled.
const BOOKING_PREPAYMENT_REQUIRED = false;
const servicesSection = document.querySelector('#services');
const servicesBookCta = document.createElement('div');
servicesBookCta.className = 'services-book-cta';
servicesBookCta.innerHTML = '<a class="services-book-button" href="#book">Book now <span aria-hidden="true">→</span></a>';
servicesSection?.appendChild(servicesBookCta);

// Subtle homepage motion. Content remains fully visible when JavaScript is
// unavailable, and the CSS disables animation for reduced-motion visitors.
const homepageMotionTargets = document.querySelectorAll('#services, .highlights, .split-copy-only, .guide, .records, .faq');
if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.body.classList.add('motion-ready');
  homepageMotionTargets.forEach(element => element.classList.add('homepage-reveal'));
  const homepageObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-revealed');
      homepageObserver.unobserve(entry.target);
    });
  }, { threshold: 0.14, rootMargin: '0px 0px -45px' });
  homepageMotionTargets.forEach(element => homepageObserver.observe(element));
}
const whatsappIcon = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3a13 13 0 0 0-11.1 19.8L3 29l6.4-1.7A13 13 0 1 0 16 3Zm0 23.7c-2 0-4-.5-5.7-1.6l-.4-.2-3.8 1 1-3.7-.3-.4A10.6 10.6 0 1 1 16 26.7Zm5.8-7.9c-.3-.2-2.1-1-2.4-1.1s-.6-.2-.8.2-1 1.1-1.2 1.3-.4.3-.8.1a8.7 8.7 0 0 1-2.5-1.5 9.4 9.4 0 0 1-1.7-2.1c-.2-.4 0-.6.1-.7l.5-.6c.2-.2.2-.4.3-.6s0-.5 0-.6l-1.1-2.6c-.3-.8-.7-.6-.9-.6h-.8c-.3 0-.6.1-.9.5s-1.2 1.2-1.2 3 .1 3.5 1.3 5.1a11.7 11.7 0 0 0 4.5 4c1.6.7 2.3.8 3.2.6 1-.1 2.1-.9 2.4-1.7s.3-1.5.2-1.7-.3-.3-.6-.5Z"/></svg>';
function createWhatsappLink(className) {
  const link = document.createElement('a');
  link.className = `whatsapp-contact ${className}`;
  link.href = 'https://wa.me/447501762582';
  link.target = '_blank';
  link.rel = 'noopener';
  link.setAttribute('aria-label', 'Message Pro Driver Medicals on WhatsApp');
  link.innerHTML = whatsappIcon;
  return link;
}
const headerPhone = document.querySelector('header .call');
headerPhone?.after(createWhatsappLink('header-whatsapp'));
const footerPhone = document.querySelector('footer a[href^="tel:"]');
footerPhone?.after(createWhatsappLink('footer-whatsapp'));

const form = document.querySelector('#booking-form');
const voucherNote = document.querySelector('.voucher-note');
if (voucherNote) {
  voucherNote.textContent = 'Have a voucher? Enter it on the secure payment page.';
}
const paymentChoice = document.querySelector('.payment-choice');
if (paymentChoice && !BOOKING_PREPAYMENT_REQUIRED) {
  paymentChoice.querySelectorAll('input').forEach(input => { input.required = false; });
  paymentChoice.remove();
} else if (paymentChoice) {
  paymentChoice.hidden = false;
  paymentChoice.classList.add('payment-choice--enabled');
}

const type = document.querySelector('#medical-type');
const councilLabel = document.querySelector('#council-label');
const councilSelect = document.querySelector('#council-select');
let clinicSelect = document.querySelector('#clinic-select');
const calendarContainer = document.querySelector('#calendar-container');
const calendarStatus = document.querySelector('#calendar-status');
const dateFieldset = document.querySelector('#date-fieldset');
const times = document.querySelector('#time-options');
const timeFieldset = document.querySelector('#time-fieldset');
const dateField = document.querySelector('#appointment-date');
const timeField = document.querySelector('#appointment-time');
const success = document.querySelector('#success');
const API_BASE_URL = 'https://motor-medicals-api.onrender.com';
const apiUrl = path => `${API_BASE_URL}${path}`;
const pendingPaymentKey = 'pro-driver-medicals-pending-payment';
function showPendingPayment() {
  if (!BOOKING_PREPAYMENT_REQUIRED) {
    try { sessionStorage.removeItem(pendingPaymentKey); } catch (_) {}
    return;
  }
  document.querySelector('#pending-payment-notice')?.remove();
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingPaymentKey) || 'null');
    if (!pending) return;
    if (pending.expiresAt <= Date.now()) {
      sessionStorage.removeItem(pendingPaymentKey);
      return;
    }
    const url = new URL(pending.url);
    if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com') return;
    const notice = document.createElement('p');
    notice.id = 'pending-payment-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = 'You have an unfinished checkout. Your slot is temporarily held, not confirmed. ';
    const resume = document.createElement('a');
    resume.href = url.href;
    resume.textContent = 'Resume payment or check its status →';
    notice.append(resume);
    form?.querySelector('h3')?.after(notice);
    setTimeout(() => { notice.remove(); }, Math.min(pending.expiresAt - Date.now(), 31 * 60 * 1000));
  } catch (_) { /* Checkout remains usable when browser storage is unavailable. */ }
}
showPendingPayment();
window.addEventListener('pageshow', showPendingPayment);
const APPOINTMENT_START_DATE = '2026-09-09';

const clinics = {
  greenwich: { name: 'London Clinic – Greenwich, Peyton Place SE10 8RS', short: 'London Clinic location – <span>Greenwich</span> Peyton Place, SE10 8RS', availability: 'Weekday and weekend appointments, 9am–10pm.' },
  leicester: { name: 'Leicester Clinic – 12 Castle View, LE1 5WH', short: 'Leicester Clinic location – <span>12 Castle View</span>, LE1 5WH', availability: 'Monday appointments only, 9am–7pm.' }
};
if (!clinicSelect && type) {
  const label = document.createElement('label');
  label.innerHTML = 'Clinic location *<select id="clinic-select" name="clinic" required><option value="">Select a clinic location</option><option value="greenwich">London Clinic – Greenwich, Peyton Place SE10 8RS</option><option value="leicester">Leicester Clinic – 12 Castle View, LE1 5WH</option></select>';
  type.closest('label')?.before(label);
  clinicSelect = label.querySelector('select');
}
const selectedClinicId = () => clinicSelect?.value || '';
const clinicName = () => clinics[selectedClinicId()]?.name || '';
const requestedClinic = new URLSearchParams(window.location.search).get('clinic');
if (requestedClinic && clinics[requestedClinic] && clinicSelect) clinicSelect.value = requestedClinic;

const notice = document.querySelector('.notice');
if (notice?.firstChild) notice.firstChild.textContent = '£49 driver medicals in London and Leicester ';
const heroEyebrow = document.querySelector('.hero .eyebrow');
if (heroEyebrow) heroEyebrow.textContent = 'Driver medicals in London and Leicester';
const heroClinicDay = document.querySelector('.hero ul li:last-child');
if (heroClinicDay) heroClinicDay.textContent = '✓ Experienced GMC-registered Doctors';
const locationHighlight = document.querySelector('.highlights div:last-child');
if (locationHighlight) {
  locationHighlight.querySelector('b').textContent = 'Greenwich clinic';
  locationHighlight.querySelector('span').textContent = 'Free parking available';
}
const bookingHeading = document.querySelector('.booking > div h2');
if (bookingHeading) bookingHeading.textContent = 'Choose your appointment.';
const bookingIntroduction = document.querySelector('.booking > div > p:not(.eyebrow):not(.price)');
if (bookingIntroduction) bookingIntroduction.classList.add('booking-availability-intro');
document.querySelector('.booking > div > .eyebrow')?.remove();
const bookingClinic = document.querySelector('.booking-clinic strong');
if (bookingClinic) bookingClinic.innerHTML = 'Choose a clinic location';
const noPrepayment = document.querySelector('.booking > div > .price + p');
if (noPrepayment) {
  noPrepayment.className = 'no-prepayment';
  noPrepayment.innerHTML = '<strong>No prepayment needed!</strong><span>Pay at the clinic.</span>';
}
const bookingPrice = document.querySelector('.booking > div > .price');
const bookingClinicLine = bookingClinic?.closest('.booking-clinic');
if (bookingPrice && bookingClinicLine) bookingPrice.insertAdjacentElement('afterend', bookingClinicLine);
if (bookingPrice) {
  bookingPrice.className = 'booking-price-sign';
  bookingPrice.innerHTML = '<b>£49</b><span>Free eye test included</span>';
  bookingPrice.parentElement.appendChild(bookingPrice);
}
const dateLegend = document.querySelector('#date-fieldset legend');
if (dateLegend) dateLegend.textContent = 'Date & time:';

const councilAvailabilityNote = document.createElement('p');
councilAvailabilityNote.className = 'council-availability-note';
councilAvailabilityNote.hidden = true;
councilAvailabilityNote.innerHTML = '<strong>Is your licensing authority missing?</strong> We cannot complete a medical form for an authority that is not listed. Please contact your GP surgery or licensing authority to arrange the correct medical.';
councilLabel?.after(councilAvailabilityNote);
const bookingSubmitButton = form?.querySelector('button[type="submit"]');

const phoneBookingHelp = document.createElement('p');
phoneBookingHelp.className = 'booking-phone-help';
phoneBookingHelp.innerHTML = 'Finding it difficult to book an appointment? <a href="tel:+447501762582">Call 07501762582</a> and we will help you book over the phone.';
bookingSubmitButton?.after(phoneBookingHelp);

const bookingError = document.createElement('p');
bookingError.className = 'booking-error';
bookingError.hidden = true;
form?.querySelector('h3')?.after(bookingError);

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch (error) {
      // Use the compatibility fallback below.
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('Clipboard copy was blocked');
}

function addGpCopyOption(link, buttonClass = 'records-template copy-records-template') {
  if (!link) return null;
  const actions = document.createElement('div');
  actions.className = 'gp-request-actions';
  link.before(actions);
  actions.appendChild(link);

  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.className = buttonClass;
  copyButton.textContent = 'Copy GP request';
  actions.appendChild(copyButton);

  const status = document.createElement('p');
  status.className = 'gp-copy-status';
  status.setAttribute('role', 'status');
  actions.after(status);

  copyButton.addEventListener('click', async () => {
    try {
      await copyText(copyButton.dataset.copyText || '');
      status.textContent = 'Copied — paste this into your email.';
    } catch (error) {
      status.textContent = 'Copying was blocked. Select and copy the request from your email window instead.';
    }
  });

  return copyButton;
}

const staticGpLink = document.querySelector('#records a[href^="mailto:"]');
const staticGpCopyButton = addGpCopyOption(staticGpLink, 'button copy-records-button');
if (staticGpLink && staticGpCopyButton) {
  const staticMail = new URL(staticGpLink.href);
  staticGpCopyButton.dataset.copyText = `Subject: ${staticMail.searchParams.get('subject') || ''}\n\n${staticMail.searchParams.get('body') || ''}`;
  staticGpLink.textContent = 'Open email app →';
}

const bookingFieldErrors = {
  medicalType: 'Choose a medical type so we can prepare the correct assessment form.',
  council: 'Choose your licensing authority so we can confirm the records you must bring.',
  clinic: 'Choose the clinic location before selecting your appointment.',
  appointmentDate: 'Choose an available date before continuing.',
  appointmentTime: 'Choose an available time for your appointment.',
  paymentChoice: 'Choose whether you would like to pay the £5 deposit or the full £49 today.',
  firstName: 'Enter your first name so we know who the appointment is for.',
  lastName: 'Enter your last name so we can confirm your booking.',
  email: 'Enter a valid email address so we can send your appointment confirmation.',
  phone: 'Enter a phone number in case we need to contact you about your appointment.',
  documentsConfirmed: 'Please confirm that you will bring the listed documents to your appointment.'
};

function showBookingError(message) {
  bookingError.textContent = message;
  bookingError.hidden = false;
  bookingError.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function validationContainer(field) {
  if (field === dateField) return dateFieldset;
  if (field === timeField) return timeFieldset;
  if (field.type === 'radio') return field.closest('fieldset');
  return field.closest('label') || field.parentElement;
}

function removeFieldError(field) {
  const container = validationContainer(field);
  container?.classList.remove('has-field-error');
  container?.querySelector('.field-error')?.remove();
  field.removeAttribute('aria-invalid');
}

function showFieldError(field) {
  const container = validationContainer(field);
  if (!container || container.querySelector('.field-error')) return;
  const message = bookingFieldErrors[field.name || field.id]
    || (field.type === 'checkbox'
      ? 'Please tick this box before continuing.'
      : field.type === 'email' ? 'Enter a valid email address before continuing.' : 'Please complete this required field before continuing.');
  const error = document.createElement('p');
  error.className = 'field-error';
  error.setAttribute('role', 'alert');
  error.textContent = `* ${message}`;
  container.appendChild(error);
  container.classList.add('has-field-error');
  field.setAttribute('aria-invalid', 'true');
}

function validateBookingForm() {
  const fields = [...form.querySelectorAll('[required]')].filter(field => {
    if (field === councilSelect) return councilLabel.style.display !== 'none';
    return field.offsetParent !== null || field === dateField || field === timeField;
  });
  let firstInvalid = null;
  fields.forEach(field => {
    // Date and time are stored in hidden controls after the customer clicks a
    // calendar/time button. Hidden controls are excluded from native required
    // validation, so check their values explicitly.
    const isValid = (field === dateField || field === timeField)
      ? Boolean(field.value)
      : field.checkValidity();
    if (isValid) {
      removeFieldError(field);
    } else {
      showFieldError(field);
      firstInvalid ||= field;
    }
  });
  if (firstInvalid) {
    const target = validationContainer(firstInvalid);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => firstInvalid.focus({ preventScroll: true }), 350);
    return false;
  }
  return true;
}

form?.setAttribute('novalidate', '');
form?.addEventListener('input', event => removeFieldError(event.target));
form?.addEventListener('change', event => removeFieldError(event.target));

const menu = document.querySelector('.menu');
const nav = document.querySelector('nav');
menu.onclick = () => nav.classList.toggle('open');

document.querySelectorAll('[data-medical]').forEach(button => {
  button.onclick = () => {
    type.value = button.dataset.medical;
    updateMedicalTypeFields();
    document.querySelector('#book').scrollIntoView({ behavior: 'smooth' });
  };
});

// Council data
const councils = [
  { name: "London – Transport for London (TfL) – TPH/204 form (FULL medical records required)", popular: true },
  { name: "Wolverhampton City Council (Medical records)", popular: true },
  { name: "Allerdale Council (Medical summary required)", popular: false },
  { name: "Amber Valley Council (Medical summary required)", popular: false },
  { name: "Ashfield District Council (Medical summary required)", popular: false },
  { name: "Ashford Council (Medical summary required)", popular: false },
  { name: "Aylesbury Vale Council (Medical summary required)", popular: false },
  { name: "Barnsley Metropolitan Borough Council (Medical summary required)", popular: false },
  { name: "Barrow-in-Furness (Full Medical Records)", popular: false },
  { name: "Basingstoke and Deane Council (Medical summary required)", popular: false },
  { name: "Bath and North East Somerset BANES (Medical summary required)", popular: false },
  { name: "Bedford (Medical summary required)", popular: false },
  { name: "Blaby Council (Medical summary required)", popular: false },
  { name: "Blackburn Council (Medical summary required)", popular: false },
  { name: "Blackpool Council (Medical summary required)", popular: false },
  { name: "Bolsover Council (Medical summary required)", popular: false },
  { name: "Boston Council (Medical summary required)", popular: false },
  { name: "Bournemouth Council (Medical summary required)", popular: false },
  { name: "Bradford Council (Medical summary required)", popular: false },
  { name: "Broxbourne Council (Medical summary required)", popular: false },
  { name: "Braintree Council (Medical summary required)", popular: false },
  { name: "Burnley Council (Medical summary required)", popular: false },
  { name: "Bury City Council (Medical summary required)", popular: false },
  { name: "Calerdale Council (Full Medical Records)", popular: false },
  { name: "Cambridge Council (Medical summary required)", popular: false },
  { name: "Canterbury Council (Medical summary required)", popular: false },
  { name: "Carlisle Council (Full Medical Records)", popular: false },
  { name: "Central Bedfordshire Council (Medical Records Required)", popular: false },
  { name: "Charnwood Borough Council (Medical summary required)", popular: false },
  { name: "Chemlsford Council (Medical summary required)", popular: false },
  { name: "Cheltenham Borough Council (Medical summary required)", popular: false },
  { name: "Cherwell Council (Medical summary required)", popular: false },
  { name: "Cheshire West & Chester (Medical summary required)", popular: false },
  { name: "City of Lincoln (Full Medical Records)", popular: false },
  { name: "City of Bristol (Medical summary required)", popular: false },
  { name: "Cotswold District Council (Medical summary required)", popular: false },
  { name: "County Durham Council (Medical summary required)", popular: false },
  { name: "Coventry Council (Medical summary required)", popular: false },
  { name: "Chesterfield Council (Medical summary required)", popular: false },
  { name: "Chorley Council (Full Medical Records)", popular: false },
  { name: "Copeland Council (Full Medical Records)", popular: false },
  { name: "Cumberland Council (Full Medical Records)", popular: false },
  { name: "Darlington Council (Medical summary required)", popular: false },
  { name: "Dartford Council (Medical summary required)", popular: false },
  { name: "Derbyshire Dales (Medical summary required)", popular: false },
  { name: "Doncaster Council (Medical summary required)", popular: false },
  { name: "Dudley Council (Medical summary required)", popular: false },
  { name: "East Cambridgeshire Council (Medical summary required)", popular: false },
  { name: "East Hertfordshire Council (Medical summary required)", popular: false },
  { name: "East Lindsey District Council (Full Medical Records)", popular: false },
  { name: "East Staffordshire (Medical summary required)", popular: false },
  { name: "Eastleigh Council (Medical summary required)", popular: false },
  { name: "Eden District Council (Medical summary required)", popular: false },
  { name: "Erewash Borough Council (Medical summary required)", popular: false },
  { name: "Exeter Council (Medical summary required)", popular: false },
  { name: "Fenland Council (Medical summary required)", popular: false },
  { name: "Forest Heath Council (Medical summary required)", popular: false },
  { name: "Forest of Dean Council (Medical summary required)", popular: false },
  { name: "Fylde Council (Medical summary required)", popular: false },
  { name: "Gateshead Council (Medical summary required)", popular: false },
  { name: "Gloucester City Council (Medical summary required)", popular: false },
  { name: "Gravesham Council (Medical summary required)", popular: false },
  { name: "Harlow Council (Medical summary required)", popular: false },
  { name: "Halton Council (Medical summary required)", popular: false },
  { name: "Harborough Council (Full Medical Records)", popular: false },
  { name: "Hartlepool Council (Full Medical Records)", popular: false },
  { name: "Havant Council (Medical summary required)", popular: false },
  { name: "Herefordshire County Council (Medical summary required)", popular: false },
  { name: "High Peak Council (Medical summary required)", popular: false },
  { name: "Hinckley and Bosworth Council (Medical summary required)", popular: false },
  { name: "Horsham Council (Medical summary required)", popular: false },
  { name: "Hull City Council (Medical Summary Required)", popular: false },
  { name: "Huntingdonshire Council (Full Medical Records)", popular: false },
  { name: "Hyndburn Borough Council (Medical summary required)", popular: false },
  { name: "Ipswitch Council (Medical summary required)", popular: false },
  { name: "Isle of Wight Council (Medical summary required)", popular: false },
  { name: "King's Lynn and West Norfolk Council (Medical summary required)", popular: false },
  { name: "Kingston upon Hull Council (Medical summary required)", popular: false },
  { name: "Kirklees Council (Full Medical Records)", popular: false },
  { name: "Knowsley Council (Medical Summary Required)", popular: false },
  { name: "Leeds City Council (Medical Summary Required)", popular: false },
  { name: "Lichfield District Council (Medical summary required)", popular: false },
  { name: "Liverpool Council (Medical summary required)", popular: false },
  { name: "Luton Council (Medical summary required)", popular: false },
  { name: "Maidstone Council (Medical summary required)", popular: false },
  { name: "Maldon Council (Medical summary required)", popular: false },
  { name: "Malvern Hills Council (Medical summary required)", popular: false },
  { name: "Manchester City Council (Medical summary required)", popular: false },
  { name: "Melton Council (Medical summary required)", popular: false },
  { name: "Mendip Council (Medical summary required)", popular: false },
  { name: "Mid Devon Council (Medical summary required)", popular: false },
  { name: "Middlesborough Council (Full Medical Records)", popular: false },
  { name: "Milton Keynes Council (Medical summary required)", popular: false },
  { name: "Newcastle upon Tyne Council (Medical summary required)", popular: false },
  { name: "Newcastle under Lyme Council (Medical summary required)", popular: false },
  { name: "North East Derbyshire Council (Medical summary required)", popular: false },
  { name: "North Kesteven Council (Medical summary required)", popular: false },
  { name: "North Lincolnshire Council (Medical summary required)", popular: false },
  { name: "North Norfolk Council (Medical summary required)", popular: false },
  { name: "North Somerset Council (Medical summary required)", popular: false },
  { name: "North Tyneside Council (Medical summary required)", popular: false },
  { name: "North Warwickshire (Medical summary required)", popular: false },
  { name: "North West Leicestershire Council (Full Medical Records)", popular: false },
  { name: "North Yorkshire Council (Medical summary required)", popular: false },
  { name: "Northampton Council (Full Medical Records)", popular: false },
  { name: "Northumberland Council (Medical summary required)", popular: false },
  { name: "Nuneaton & Bedworth Council", popular: false },
  { name: "Oadby & Wigston Council (Medical summary required)", popular: false },
  { name: "Oldham Council (Medical summary required)", popular: false },
  { name: "Oxford Council (Medical summary required)", popular: false },
  { name: "Pendle Borough Council (Medical summary required)", popular: false },
  { name: "Peterborough Council (Medical summary required)", popular: false },
  { name: "Plymouth Council (Medical summary required)", popular: false },
  { name: "Poole Council (Medical summary required)", popular: false },
  { name: "Preston City Council (Medical summary required)", popular: false },
  { name: "Redcar and Cleveland Borough Council (Full Medical Records)", popular: false },
  { name: "Rochford Council (Medical summary required)", popular: false },
  { name: "Rotherham Met Borough Council (Medical summary required)", popular: false },
  { name: "Rochdale City Council (Medical summary required)", popular: false },
  { name: "Rugby Council (Medical summary required)", popular: false },
  { name: "Runnymede Council (Medical summary required)", popular: false },
  { name: "Rushcliffe Council (Medical summary required)", popular: false },
  { name: "Rutland County Council (Medical summary required)", popular: false },
  { name: "Salford City Council (Medical summary required)", popular: false },
  { name: "Sandwell Council (Medical summary required)", popular: false },
  { name: "Sedgemoor Council (Medical summary required)", popular: false },
  { name: "Sefton Council (Medical summary required)", popular: false },
  { name: "Selby (Medical summary required)", popular: false },
  { name: "Sheffield Council (Medical summary required)", popular: false },
  { name: "Shepway Council (Medical summary required)", popular: false },
  { name: "Shropshire Council (Medical summary required)", popular: false },
  { name: "Solihull Metropolitan Council (Medical summary required)", popular: false },
  { name: "South Cambridge Council (Medical Records Required)", popular: false },
  { name: "South Derbyshire Council (Medical summary required)", popular: false },
  { name: "South Gloucestershire Council (Medical summary required)", popular: false },
  { name: "South Holland Council (Full Medical Records)", popular: false },
  { name: "South Lakeland District Council (Full Medical Records)", popular: false },
  { name: "South Oxfordshire Council (Medical summary required)", popular: false },
  { name: "South Ribble Council (Medical summary required)", popular: false },
  { name: "South Staffordshire Council (Medical summary required)", popular: false },
  { name: "South Tyneside Council (Medical summary required)", popular: false },
  { name: "Southampton Council (Medical summary required)", popular: false },
  { name: "Southend on Sea Council (Medical summary required)", popular: false },
  { name: "St Albans Council (Medical summary required)", popular: false },
  { name: "St Edmundsbury Council (Medical summary required)", popular: false },
  { name: "St Helens Council (Medical summary required)", popular: false },
  { name: "Stafford Council (Medical summary required)", popular: false },
  { name: "Staffordshire Moorlands District Council (Medical summary required)", popular: false },
  { name: "Stockport Council (Full Records Required)", popular: false },
  { name: "Stoke-on-Trent Council (Medical Summary required)", popular: false },
  { name: "Stroud District Council(Medical summary required)", popular: false },
  { name: "Sunderland Council (Medical summary required)", popular: false },
  { name: "Swale Council (Medical summary required)", popular: false },
  { name: "Swindon Council (Medical summary required)", popular: false },
  { name: "Tameside Council (Medical Summary Required)", popular: false },
  { name: "Telford & Wrekin Council (Medical summary required)", popular: false },
  { name: "Test Valley Council (Medical summary required)", popular: false },
  { name: "Tewkesbury Council (Medical summary required)", popular: false },
  { name: "Thurrock Council (Medical summary required)", popular: false },
  { name: "Torbay Council (Medical summary required)", popular: false },
  { name: "Trafford Council (Full Medical Records)", popular: false },
  { name: "Transport For London (£75 (Full Medical Records)", popular: false },
  { name: "Uttlesford Council (Medical summary required)", popular: false },
  { name: "Vale of White Horse Council (Medical summary required)", popular: false },
  { name: "Wakefield Council (Full Medical Records)", popular: false },
  { name: "Warrington Council (Medical summary required)", popular: false },
  { name: "Warwick Council (Medical summary required)", popular: false },
  { name: "Waveney Council (Medical summary required)", popular: false },
  { name: "West Dorset Council (Medical summary required)", popular: false },
  { name: "West Lancashire Council (Medical summary required)", popular: false },
  { name: "West Lindsey District Council (Full Medical Records)", popular: false },
  { name: "Westmorland and Furness Council (Medical summary required)", popular: false },
  { name: "West Suffolk Council (Medical summary required)", popular: false },
  { name: "Weymouth and Portland Council (Medical summary required)", popular: false },
  { name: "Wigan Council (Medical summary required)", popular: false },
  { name: "Wiltshire Council (Medical summary required)", popular: false },
  { name: "Windsor and Maidenhead Council (Medical summary required)", popular: false },
  { name: "Wirral Council (Medical summary required)", popular: false },
  { name: "Wrexham Council (Medical summary required)", popular: false },
  { name: "Wycome Council (Medical summary required)", popular: false },
  { name: "York Council (Medical summary required)", popular: false },
  { name: "Council Not listed - Please Contact Us", popular: false }
];

function updateMedicalTypeFields() {
  if (type.value === 'Taxi / private-hire medical') {
    councilLabel.style.display = 'block';
    councilAvailabilityNote.hidden = false;
    populateCouncilDropdown();
  } else {
    councilLabel.style.display = 'none';
    councilAvailabilityNote.hidden = true;
    councilSelect.value = '';
  }

  dateFieldset.style.display = type.value && selectedClinicId() ? 'block' : 'none';

  if (!type.value) {
    timeFieldset.style.display = 'none';
    times.innerHTML = '';
    dateField.value = '';
    timeField.value = '';
  }

}

type.onchange = updateMedicalTypeFields;
clinicSelect?.addEventListener('change', () => {
  dateField.value = '';
  timeField.value = '';
  times.innerHTML = '';
  timeFieldset.style.display = 'none';
  const clinic = clinics[selectedClinicId()];
  if (bookingClinic) bookingClinic.innerHTML = clinic ? clinic.short : 'Choose a clinic location';
  if (bookingIntroduction && clinic) bookingIntroduction.textContent = clinic.availability;
  updateMedicalTypeFields();
  if (selectedClinicId()) loadAvailableDates();
});
const requestedMedical = new URLSearchParams(window.location.search).get('medical');
if (requestedMedical && Array.from(type.options).some(option => option.value === requestedMedical)) {
  type.value = requestedMedical;
  updateMedicalTypeFields();
}
const requestedCouncil = new URLSearchParams(window.location.search).get('council');
if (type.value === 'Taxi / private-hire medical' && requestedCouncil && Array.from(councilSelect.options).some(option => option.value === requestedCouncil)) {
  councilSelect.value = requestedCouncil;
  councilAvailabilityNote.hidden = true;
}
councilSelect.onchange = () => {
  councilAvailabilityNote.hidden = Boolean(councilSelect.value);
};

dateFieldset.style.display = 'none';

function populateCouncilDropdown() {
  councilSelect.innerHTML = '<option value="">Select your council</option>';
  
  const popularGroup = document.createElement('optgroup');
  popularGroup.label = '★ London / TfL – TPH/204 form';
  
  const allGroup = document.createElement('optgroup');
  allGroup.label = 'All councils';
  
  councils.forEach(council => {
    const option = document.createElement('option');
    option.value = council.name;
    const isLondonTfl = council.name.toLowerCase().includes('transport for london');
    option.textContent = isLondonTfl ? `★ ${council.name.toUpperCase()}` : council.name;
    if (isLondonTfl) option.style.fontWeight = '800';
    
    if (council.popular) {
      popularGroup.appendChild(option);
    } else {
      allGroup.appendChild(option);
    }
  });
  
  councilSelect.appendChild(popularGroup);
  councilSelect.appendChild(allGroup);
}

// Load available dates
function londonNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute)
  };
}

function dateFromKey(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

function displayAppointmentDate(value) {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function calendarDateLabel(value) {
  const date = dateFromKey(value);
  const day = date.getUTCDate();
  const remainder = day % 100;
  const suffix = remainder >= 11 && remainder <= 13
    ? 'th'
    : ({ 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] || 'th');
  const weekday = date.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short' });
  const month = date.toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short' });
  return `${weekday} ${day}${suffix} ${month}`;
}

function dateKey(date) {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0')
  ].join('-');
}

function slotMinutes(time) {
  const match = /^(\d{1,2}):(\d{2})(am|pm)$/.exec(time);
  if (!match) return NaN;
  let hour = Number(match[1]) % 12;
  if (match[3] === 'pm') hour += 12;
  return hour * 60 + Number(match[2]);
}

function fallbackDates() {
  const now = londonNow();
  const firstDay = dateFromKey(now.date);
  if (now.minutes >= 14 * 60) firstDay.setUTCDate(firstDay.getUTCDate() + 1);
  if (dateKey(firstDay) < APPOINTMENT_START_DATE) firstDay.setTime(dateFromKey(APPOINTMENT_START_DATE).getTime());

  return Array.from({ length: 56 }, (_, index) => {
    const day = new Date(firstDay);
    day.setUTCDate(day.getUTCDate() + index);
    return {
      date: dateKey(day),
      label: calendarDateLabel(dateKey(day)),
      available: dateKey(day) !== now.date || now.minutes < 14 * 60
    };
  }).map(entry => ({ ...entry, available: selectedClinicId() === 'leicester' ? entry.available && dateFromKey(entry.date).getUTCDay() === 1 : entry.available }));
}

function fallbackSlots(date) {
  const now = londonNow();
  const slots = [];
  const leicester = selectedClinicId() === 'leicester';
  for (let minute = 540; minute <= (leicester ? 1140 : 1320); minute += leicester ? 20 : 30) {
    const hour = Math.floor(minute / 60);
    const minutes = minute % 60;
    const suffix = hour >= 12 ? 'pm' : 'am';
    const displayHour = hour % 12 || 12;
    const time = `${displayHour}:${String(minutes).padStart(2, '0')}${suffix}`;
    slots.push({
      time,
      available: (!leicester || dateFromKey(date).getUTCDay() === 1) && (date > now.date || (date === now.date && now.minutes < 14 * 60 && slotMinutes(time) > 17 * 60 && slotMinutes(time) > now.minutes))
    });
  }
  return slots;
}

let dateAvailabilityRequest = 0;

function loadAvailableDates() {
  const requestId = ++dateAvailabilityRequest;
  // Show the date grid immediately. Live data replaces it when the API responds.
  const provisionalDates = fallbackDates();
  renderCalendar(provisionalDates);
  calendarContainer.removeAttribute('aria-busy');
  if (calendarStatus) {
    calendarStatus.hidden = false;
    calendarStatus.classList.remove('is-loading');
    calendarStatus.textContent = 'Dates shown. Checking live availability…';
  }

  const clinic = encodeURIComponent(selectedClinicId() || 'greenwich');
  return fetch(apiUrl(`/api/available-dates?clinic=${clinic}`)).then(async response => {
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
      throw new Error(`Availability API returned ${response.status}`);
    }
    const data = await response.json();
    if (!Array.isArray(data.dates)) throw new Error('Availability API returned invalid dates');
    if (requestId !== dateAvailabilityRequest) return;
    const dates = data.dates.filter(dateInfo => dateInfo.date >= APPOINTMENT_START_DATE);
    if (dateField.value && !dates.some(dateInfo => dateInfo.date === dateField.value && dateInfo.available)) {
      dateField.value = '';
      timeField.value = '';
      times.innerHTML = '';
      timeFieldset.style.display = 'none';
    }
    renderCalendar(dates);
    updateCalendarStatus(dates);
  }).catch(error => {
    if (requestId !== dateAvailabilityRequest) return;
    console.warn('Using automatic local date availability:', error);
    if (calendarStatus) {
      calendarStatus.textContent = 'Dates shown. We will confirm availability when you book.';
      calendarStatus.hidden = false;
    }
  });
}

function updateCalendarStatus(dates) {
  calendarContainer.removeAttribute('aria-busy');
  if (!calendarStatus) return;
  const availableCount = dates.filter(dateInfo => dateInfo.available).length;
  calendarStatus.classList.remove('is-loading');
  calendarStatus.textContent = availableCount
    ? `${availableCount} available date${availableCount === 1 ? '' : 's'} loaded. Choose one to continue.`
    : 'No dates are currently available. Please check back shortly.';
  calendarStatus.hidden = availableCount > 0;
}

let calendarDates = [];
let calendarMonthCursor = null;

function monthKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function renderCalendar(dates) {
  calendarDates = dates;
  const firstDate = dates.find(dateInfo => dateInfo.available)?.date || dates[0]?.date;
  if (!firstDate) {
    calendarContainer.innerHTML = '';
    return;
  }

  const firstMonth = dateFromKey(firstDate);
  if (!calendarMonthCursor || !dates.some(dateInfo => monthKey(dateFromKey(dateInfo.date)) === monthKey(calendarMonthCursor))) {
    calendarMonthCursor = new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth(), 1, 12));
  }
  renderCalendarMonth();
}

function renderCalendarMonth() {
  calendarContainer.innerHTML = '';
  const dateMap = new Map(calendarDates.map(dateInfo => [dateInfo.date, dateInfo]));
  const availableDates = calendarDates.filter(dateInfo => dateInfo.available);
  const availableMonths = [...new Set(availableDates.map(dateInfo => monthKey(dateFromKey(dateInfo.date))))];
  const currentMonthKey = monthKey(calendarMonthCursor);

  const calendar = document.createElement('div');
  calendar.className = 'month-calendar';

  const heading = document.createElement('div');
  heading.className = 'calendar-heading';
  const previous = document.createElement('button');
  previous.type = 'button';
  previous.className = 'calendar-nav calendar-previous';
  previous.setAttribute('aria-label', 'Previous month');
  previous.textContent = '‹';
  const title = document.createElement('strong');
  title.className = 'calendar-month-title';
  title.textContent = calendarMonthCursor.toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'calendar-nav calendar-next';
  next.setAttribute('aria-label', 'Next month');
  next.textContent = '›';

  const monthPosition = availableMonths.indexOf(currentMonthKey);
  previous.disabled = monthPosition <= 0;
  next.disabled = monthPosition < 0 || monthPosition >= availableMonths.length - 1;
  previous.onclick = () => {
    calendarMonthCursor.setUTCMonth(calendarMonthCursor.getUTCMonth() - 1);
    renderCalendarMonth();
  };
  next.onclick = () => {
    calendarMonthCursor.setUTCMonth(calendarMonthCursor.getUTCMonth() + 1);
    renderCalendarMonth();
  };
  heading.append(previous, title, next);

  const weekdays = document.createElement('div');
  weekdays.className = 'calendar-weekdays';
  ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach(day => {
    const label = document.createElement('span');
    label.textContent = day;
    weekdays.appendChild(label);
  });

  const grid = document.createElement('div');
  grid.className = 'calendar-grid';
  const firstOfMonth = new Date(Date.UTC(calendarMonthCursor.getUTCFullYear(), calendarMonthCursor.getUTCMonth(), 1, 12));
  const mondayOffset = (firstOfMonth.getUTCDay() + 6) % 7;
  const gridStart = new Date(firstOfMonth);
  gridStart.setUTCDate(gridStart.getUTCDate() - mondayOffset);

  for (let index = 0; index < 42; index += 1) {
    const day = new Date(gridStart);
    day.setUTCDate(gridStart.getUTCDate() + index);
    const key = dateKey(day);
    const dateInfo = dateMap.get(key);
    const dateButton = document.createElement('button');
    dateButton.type = 'button';
    dateButton.className = 'calendar-date';
    dateButton.textContent = String(day.getUTCDate());
    dateButton.dataset.date = key;
    dateButton.setAttribute('aria-label', day.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));

    if (day.getUTCMonth() !== calendarMonthCursor.getUTCMonth()) dateButton.classList.add('outside-month');
    if (dateInfo?.available) {
      dateButton.classList.add('has-appointments');
      dateButton.onclick = () => selectDate(key, dateButton);
    } else {
      dateButton.disabled = true;
    }
    if (dateField.value === key) dateButton.classList.add('selected');
    grid.appendChild(dateButton);
  }

  calendar.append(heading, weekdays, grid);
  calendarContainer.appendChild(calendar);
}

if (selectedClinicId()) loadAvailableDates();

// Refresh an open calendar when London reaches the 2pm same-day cutoff or a new day.
let calendarLondonDate = londonNow().date;
let sameDayCutoffHandled = londonNow().minutes >= 14 * 60;
setInterval(() => {
  const now = londonNow();
  if (now.date !== calendarLondonDate) {
    calendarLondonDate = now.date;
    sameDayCutoffHandled = now.minutes >= 14 * 60;
    if (selectedClinicId()) loadAvailableDates();
  } else if (!sameDayCutoffHandled && now.minutes >= 14 * 60) {
    sameDayCutoffHandled = true;
    if (selectedClinicId()) loadAvailableDates();
  }
}, 5000);

function selectDate(date, button) {
  const now = londonNow();
  if (date === now.date && now.minutes >= 14 * 60) {
    loadAvailableDates();
    return;
  }
  document.querySelectorAll('.calendar-date').forEach(btn => btn.classList.remove('selected'));
  button.classList.add('selected');
  dateField.value = date;
  removeFieldError(dateField);
  
  // Load available time slots for this date
  loadAvailableSlots(date);
}

function loadAvailableSlots(date) {
  // Show the standard clinic times straight away, then replace them with the
  // latest availability as soon as the booking service responds.
  renderTimeSlots(fallbackSlots(date));
  timeFieldset.style.display = 'block';

  fetch(apiUrl(`/api/available-slots/${date}?clinic=${encodeURIComponent(selectedClinicId() || 'greenwich')}`))
    .then(response => {
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
        throw new Error(`Availability API returned ${response.status}`);
      }
      return response.json();
    })
    .then(data => {
      if (!Array.isArray(data.slots)) throw new Error('Availability API returned invalid slots');
      // Ignore a late response if the customer has already chosen another date.
      if (dateField.value !== date) return;
      renderTimeSlots(data.slots);
    })
    .catch(error => console.warn('Using automatic local time availability:', error));
}

function renderTimeSlots(slots) {
  times.innerHTML = '';
  timeFieldset.querySelector(':scope > p')?.remove();
  
  slots.forEach(slotInfo => {
    const timeButton = document.createElement('button');
    timeButton.type = 'button';
    timeButton.className = 'slot';
    timeButton.textContent = slotInfo.time;
    
    if (!slotInfo.available) {
      if (slotInfo.heldUntil) {
        timeButton.textContent = `${slotInfo.time} — temporarily held`;
        timeButton.title = 'Payment is in progress. This slot becomes available again if checkout expires without payment.';
      }
      timeButton.classList.add('unavailable');
      timeButton.disabled = true;
      timeButton.style.textDecoration = 'line-through';
      timeButton.style.opacity = '1';
      timeButton.style.color = '#777';
      timeButton.style.backgroundColor = '#f1f1f1';
      timeButton.style.cursor = 'not-allowed';
    } else {
      timeButton.onclick = () => selectTime(slotInfo.time, timeButton);
    }
    
    times.appendChild(timeButton);
  });
}

function selectTime(time, button) {
  document.querySelectorAll('#time-options .slot').forEach(btn => btn.classList.remove('selected'));
  button.classList.add('selected');
  timeField.value = time;
  removeFieldError(timeField);
}

function openHealthChecklist() {
  if (document.querySelector('.health-check-overlay')) return;

  const overlay = document.createElement('div');
  overlay.className = 'health-check-overlay';
  overlay.innerHTML = `
    <section class="health-check-modal" role="dialog" aria-modal="true" aria-labelledby="health-check-title">
      <button class="health-check-close" type="button" aria-label="Close health checklist">×</button>
      <p class="eyebrow">Before booking</p>
      <h2 id="health-check-title">A quick health checklist</h2>
      <p class="health-check-intro">Answer these questions to prepare for your appointment.</p>
      <form id="health-check-form">
        <div class="health-question-card" role="group" aria-labelledby="diabetes-question">
          <p class="health-question" id="diabetes-question">Do you have diabetes? *</p>
          <div class="health-answer-options"><label><input type="radio" name="hasDiabetes" value="yes" required> Yes</label><label><input type="radio" name="hasDiabetes" value="no"> No</label></div>
        </div>
        <div class="health-follow-up" data-follow-up="diabetes" hidden>
          <div class="health-question-card" role="group" aria-labelledby="hypo-medicine-question">
            <p class="health-question" id="hypo-medicine-question">Do you use insulin or other medication that can cause low blood glucose (hypos)? *</p>
            <div class="health-answer-options"><label><input type="radio" name="usesInsulinOrHypoMeds" value="yes"> Yes</label><label><input type="radio" name="usesInsulinOrHypoMeds" value="no"> No</label></div>
          </div>
          <div class="health-guidance" data-guidance="diabetes" hidden></div>
        </div>
        <div class="health-question-card" role="group" aria-labelledby="epilepsy-question">
          <p class="health-question" id="epilepsy-question">Do you have epilepsy or a history of seizures? *</p>
          <div class="health-answer-options"><label><input type="radio" name="hasEpilepsy" value="yes" required> Yes</label><label><input type="radio" name="hasEpilepsy" value="no"> No</label></div>
        </div>
        <div class="health-guidance" data-guidance="epilepsy" hidden><strong>Important Group 2 guidance</strong><p>For HGV, bus and coach licensing, a person with epilepsy generally needs to have been seizure-free for 10 years and not taken epilepsy medicine during that period before a licence may be considered. A one-off seizure can have different requirements. Taxi/private-hire rules vary by authority — check with your licensing authority or treating clinician before booking.</p></div>
        <div class="health-question-card" role="group" aria-labelledby="blood-pressure-question">
          <p class="health-question" id="blood-pressure-question">Do you have high blood pressure, or take medicine for it? *</p>
          <div class="health-answer-options"><label><input type="radio" name="hasHighBloodPressure" value="yes" required> Yes</label><label><input type="radio" name="hasHighBloodPressure" value="no"> No</label></div>
        </div>
        <div class="health-guidance" data-guidance="blood-pressure" hidden><strong>Have your blood pressure well controlled before attending</strong><p>Please see your GP or treating clinician before the appointment if your blood pressure is not well controlled. For HGV, bus and coach (Group 2) licences, resting blood pressure consistently at or above 180/100 mmHg means you must stop driving and notify DVLA until it is controlled. Your clinician and licensing authority make the final decision.</p></div>
        <fieldset class="health-bring-checklist">
          <legend>Please confirm that you will bring the following to your appointment *</legend>
          <label><input type="checkbox" required> Photo ID</label>
          <label><input type="checkbox" required> Proof of address</label>
          <label><input type="checkbox" required> The full GP medical records or medical summary required for my booking</label>
          <label><input type="checkbox" required> An up-to-date medication list</label>
          <label><input type="checkbox" required> Any glasses or contact lenses I wear for driving</label>
        </fieldset>
        <button class="button" type="submit">I understand — continue to booking <span>→</span></button>
      </form>
    </section>
  `;

  const close = () => overlay.remove();
  const diabetesFollowUp = overlay.querySelector('[data-follow-up="diabetes"]');
  const diabetesGuidance = overlay.querySelector('[data-guidance="diabetes"]');
  const epilepsyGuidance = overlay.querySelector('[data-guidance="epilepsy"]');
  const bloodPressureGuidance = overlay.querySelector('[data-guidance="blood-pressure"]');
  const diabetesInputs = overlay.querySelectorAll('input[name="hasDiabetes"]');
  const epilepsyInputs = overlay.querySelectorAll('input[name="hasEpilepsy"]');
  const bloodPressureInputs = overlay.querySelectorAll('input[name="hasHighBloodPressure"]');
  const treatmentInputs = overlay.querySelectorAll('input[name="usesInsulinOrHypoMeds"]');

  diabetesInputs.forEach(input => input.addEventListener('change', () => {
    const hasDiabetes = input.value === 'yes';
    diabetesFollowUp.hidden = !hasDiabetes;
    diabetesFollowUp.querySelectorAll('input').forEach(field => field.required = hasDiabetes);
    if (!hasDiabetes) {
      diabetesFollowUp.querySelectorAll('input').forEach(field => field.checked = false);
      diabetesGuidance.hidden = true;
    }
  }));
  epilepsyInputs.forEach(input => input.addEventListener('change', () => {
    epilepsyGuidance.hidden = input.value !== 'yes';
  }));
  bloodPressureInputs.forEach(input => input.addEventListener('change', () => {
    bloodPressureGuidance.hidden = input.value !== 'yes';
  }));
  treatmentInputs.forEach(input => input.addEventListener('change', () => {
    const insulinOrHypoMeds = overlay.querySelector('input[name="usesInsulinOrHypoMeds"]:checked')?.value === 'yes';
    if (!insulinOrHypoMeds) {
      diabetesGuidance.hidden = true;
      return;
    }
    diabetesGuidance.hidden = false;
    diabetesGuidance.innerHTML = '<strong>Bring six weeks of readings, your meter and clinic letters</strong><p>If you use insulin or other medication that can cause hypos, bring six weeks of blood-glucose readings, your blood-glucose meter (or access to your continuous monitor), and any diabetes clinic letters to your appointment.</p>';
  }));
  overlay.querySelector('.health-check-close').addEventListener('click', close);
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  overlay.querySelector('#health-check-form').addEventListener('submit', event => {
    event.preventDefault();
    form.dataset.healthChecklistComplete = 'true';
    close();
    form.requestSubmit();
  });
  document.body.appendChild(overlay);
  overlay.querySelector('input[name="hasDiabetes"]').focus();
}

// Keep the booking form short: show the documents confirmation only after the
// customer chooses to continue, rather than as another long form section.
document.querySelector('.appointment-checklist')?.remove();

function openDocumentsConfirmation() {
  if (document.querySelector('.documents-confirmation-overlay')) return;
  const recordsToBring = type.value === 'HGV / LGV medical' || type.value === 'Bus / coach medical'
    ? 'A medical summary dated within the last 3 months'
    : 'The GP records or medical summary required by your council';
  const overlay = document.createElement('div');
  overlay.className = 'health-check-overlay documents-confirmation-overlay';
  overlay.innerHTML = `
    <section class="health-check-modal documents-confirmation-modal" role="dialog" aria-modal="true" aria-labelledby="documents-confirmation-title">
      <button class="health-check-close" type="button" aria-label="Close confirmation">×</button>
      <p class="eyebrow">Before booking</p>
      <h2 id="documents-confirmation-title">Please bring these to your appointment</h2>
      <ul class="documents-confirmation-list"><li>A form of ID</li><li>${recordsToBring}</li><li>An up-to-date medication list</li><li>Glasses or contact lenses you use for driving</li></ul>
      <form id="documents-confirmation-form" novalidate><label class="documents-confirmation-check"><input type="checkbox"> <span>I have read this and confirm I will bring these to my appointment.</span></label><p class="documents-confirmation-error" hidden role="alert">* Please tick the confirmation box before continuing.</p><button class="button" type="submit">Confirm appointment <span>→</span></button></form>
    </section>`;
  const close = () => overlay.remove();
  overlay.querySelector('.health-check-close').addEventListener('click', close);
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  overlay.querySelector('#documents-confirmation-form').addEventListener('submit', event => {
    event.preventDefault();
    const checkbox = overlay.querySelector('input[type="checkbox"]');
    const error = overlay.querySelector('.documents-confirmation-error');
    if (!checkbox.checked) {
      error.hidden = false;
      checkbox.focus();
      return;
    }
    form.dataset.documentsConfirmed = 'true';
    close();
    form.requestSubmit();
  });
  document.body.appendChild(overlay);
  const checkbox = overlay.querySelector('input');
  checkbox.addEventListener('change', () => { overlay.querySelector('.documents-confirmation-error').hidden = true; });
  checkbox.focus();
}

// Form submission
form.onsubmit = async (event) => {
  event.preventDefault();

  if (!validateBookingForm()) return;

  const formData = new FormData(form);
  const bookingData = {
    medicalType: formData.get('medicalType'),
    clinic: clinicName(),
    date: dateField.value,
    time: timeField.value,
    firstName: formData.get('firstName'),
    lastName: formData.get('lastName'),
    email: formData.get('email'),
    phone: formData.get('phone'),
    whatsappReminderConsent: formData.get('whatsappReminderConsent') === 'on',
    council: formData.get('council'),
    paymentChoice: BOOKING_PREPAYMENT_REQUIRED ? formData.get('paymentChoice') : 'pay_later'
  };
  
  try {
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = BOOKING_PREPAYMENT_REQUIRED ? 'Opening secure payment…' : 'Confirming appointment…';
    const response = await fetch(apiUrl(BOOKING_PREPAYMENT_REQUIRED ? '/api/create-booking-checkout' : '/api/book-appointment'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(bookingData)
    });
    
    const result = await response.json().catch(() => ({}));
    
    if (BOOKING_PREPAYMENT_REQUIRED && response.ok && result.url) {
      try {
        sessionStorage.setItem(pendingPaymentKey, JSON.stringify({
          url: result.url, expiresAt: result.expiresAt || Date.now() + 30 * 60 * 1000
        }));
      } catch (_) { /* Continue to Stripe even if storage is blocked. */ }
      window.location.assign(result.url);
    } else if (!BOOKING_PREPAYMENT_REQUIRED && response.ok && result.success) {
      window.location.assign(`/booking-success.html?confirmation_token=${encodeURIComponent(result.confirmationToken)}`);
    } else {
      showBookingError(result.error || (BOOKING_PREPAYMENT_REQUIRED ? 'Unable to start payment. Please try again.' : 'Unable to confirm the appointment. Please try again.'));
      submitButton.disabled = false;
      submitButton.textContent = BOOKING_PREPAYMENT_REQUIRED ? 'Continue to secure payment →' : 'Confirm appointment →';
    }
  } catch (error) {
    console.error('Error booking appointment:', error);
    showBookingError(BOOKING_PREPAYMENT_REQUIRED ? 'Unable to open secure payment. Please try again or call 07501762582.' : 'Unable to confirm the appointment. Please try again or call 07501762582.');
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = false;
    submitButton.textContent = BOOKING_PREPAYMENT_REQUIRED ? 'Continue to secure payment →' : 'Confirm appointment →';
  }
};

// Medical-type preparation guide
const guideMedical = document.querySelector('#guide-medical');
const guideCouncilLabel = document.querySelector('#guide-council-label');
const guideCouncil = document.querySelector('#guide-council');
const guideMessage = document.querySelector('#guide-message');
const guideBring = document.querySelector('#guide-bring');

function populateGuideCouncils() {
  if (!guideCouncil) return;
  guideCouncil.innerHTML = '<option value="">Select your council</option>';
  councils.forEach(({ name }) => {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    guideCouncil.appendChild(option);
  });
}

function guideItems(title, items) {
  guideBring.innerHTML = `<h3>${title}</h3>${items.map(([label, detail]) => `<p><b>${label}</b><span>${detail}</span></p>`).join('')}`;
}

function updateGuide() {
  const medical = guideMedical.value;
  guideCouncilLabel.hidden = medical !== 'Taxi / private-hire medical';

  if (medical === 'HGV / LGV medical' || medical === 'Bus / coach medical') {
    const label = medical === 'HGV / LGV medical' ? 'HGV / LGV' : 'bus / coach';
    guideMessage.hidden = false;
    guideMessage.textContent = `For a ${label} medical at our clinic, bring a current DVLA D4 form and a medical summary dated within the last 3 months.`;
    guideItems(`What to bring to your ${label} medical`, [
      ['DVLA D4 form', 'Bring the current form with your sections completed.'],
      ['Medical summary only', 'Bring a copy dated within the last 3 months.'],
      ['Glasses / contacts', 'Bring those you use for driving.'],
      ['Medication list', 'An up-to-date prescription or medication list.'],
      ['Photo ID', 'A driving licence, passport or accepted photo ID.']
    ]);
    return;
  }

  if (medical === 'Taxi / private-hire medical') {
    guideMessage.hidden = false;
    guideMessage.textContent = guideCouncil.value
      ? councilGuideText(guideCouncil.value)
      : 'Select your licensing authority to see its records requirement.';
    guideItems('What to bring to your taxi medical', [
      ['Council form', 'The current form for your licensing authority.'],
      ['Medical records', 'Bring the records or summary specified for your selected council.'],
      ['Glasses / contacts', 'Bring those you use for driving.'],
      ['Medication list', 'An up-to-date prescription or medication list.'],
      ['Photo ID', 'A driving licence, passport or accepted photo ID.']
    ]);
    return;
  }

  guideMessage.hidden = true;
  guideMessage.textContent = '';
  guideItems('What should I bring?', [
    ['Photo ID', 'A driving licence, passport or accepted photo ID.'],
    ['Medical information', 'Your medication list and any records requested for your medical type.'],
    ['Glasses / contacts', 'Bring those you use for driving.'],
    ['Correct form', 'Bring the current form for your application or renewal.']
  ]);
}

function councilGuideText(name) {
  const value = name.toLowerCase();
  if (value.includes('not listed')) return "Call 07501762582 before booking so we can confirm whether we can complete your authority's form.";
  if (value.includes('wolverhampton')) return 'Bring your full GP medical records and the current Wolverhampton medical certificate with its attached D4. Confirm any records freshness requirement with the council before booking.';
  if (value.includes('full medical records') || value.includes('full records') || value.includes('medical records required')) return 'Bring full GP medical records dated within the last 3 months and your current council form.';
  if (value.includes('medical summary')) return 'Bring a medical summary dated within the last 3 months and your current council form.';
  return 'Call 07501762582 before booking so we can confirm the records required by your authority.';
}

populateGuideCouncils();
guideMedical?.addEventListener('change', updateGuide);
guideCouncil?.addEventListener('change', updateGuide);

document.querySelector('#year').textContent = new Date().getFullYear();
