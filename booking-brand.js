const taxiSources = new Set(['taxidrivermedicals.com', 'www.taxidrivermedicals.com', 'https://taxidrivermedicals.com', 'https://www.taxidrivermedicals.com']);
const hgvSources = new Set(['hgvdrivermedicals.com', 'www.hgvdrivermedicals.com', 'https://hgvdrivermedicals.com', 'https://www.hgvdrivermedicals.com']);
export function bookingBrand(appointment = {}) {
  const source = String(appointment.bookingSource || '').toLowerCase().replace(/\/$/, '');
  const taxi = taxiSources.has(source);
  if (hgvSources.has(source)) return {
    taxi: false, hgv: true, name: 'HGV Driver Medicals', email: 'info@hgvdrivermedicals.com',
    domain: 'hgvdrivermedicals.com', calendarLabel: 'HGV Medical', calendarColorId: '9', medicalLabel: 'driver medical'
  };
  return taxi ? {
    taxi: true, name: 'Taxi Driver Medicals', email: 'info@taxidrivermedicals.com',
    domain: 'taxidrivermedicals.com', calendarLabel: 'Taxi Medicals', calendarColorId: '6', medicalLabel: 'taxi medical'
  } : { taxi: false, name: 'Pro Driver Medicals', email: 'admin@prodrivermedicals.com', domain: 'prodrivermedicals.com', calendarLabel: 'Driver medical', calendarColorId: '10', medicalLabel: 'driver medical' };
}
