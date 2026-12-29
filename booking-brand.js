const taxiSources = new Set(['taxidrivermedicals.com', 'www.taxidrivermedicals.com', 'https://taxidrivermedicals.com', 'https://www.taxidrivermedicals.com']);
export function bookingBrand(appointment = {}) {
  const taxi = taxiSources.has(String(appointment.bookingSource || '').toLowerCase().replace(/\/$/, ''));
  return taxi ? {
    taxi: true, name: 'Taxi Driver Medicals', email: 'info@taxidrivermedicals.com',
    domain: 'taxidrivermedicals.com', calendarLabel: 'Taxi Medical', medicalLabel: 'taxi medical'
  } : { taxi: false, name: 'Pro Driver Medicals', email: null, domain: 'prodrivermedicals.com', calendarLabel: 'Driver medical', medicalLabel: 'driver medical' };
}
