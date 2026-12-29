import { randomUUID } from 'node:crypto';

// Shared Firestore locks prevent cancellation racing an email, WhatsApp send or
// calendar insert on another server instance. Locks deliberately do not expire:
// a crashed worker must be reconciled, rather than risk sending after cancellation.
export function appointmentCoordinator({ db, fields, calendarAuth, calendarId, eventIdFor }) {
  async function effect(ref, callback) {
    const token = randomUUID();
    const current = await db.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists || snapshot.data().status !== 'confirmed') return null;
      const data = snapshot.data();
      tx.update(ref, { [`activeBookingEffects.${token}`]: true });
      return data;
    });
    if (!current) return false;
    try { return await callback(current); }
    finally { await ref.update({ [`activeBookingEffects.${token}`]: fields.delete() }); }
  }

  async function removeCalendar(ref) {
    const snapshot = await ref.get();
    const data = snapshot.data();
    if (!snapshot.exists || data.status !== 'cancelled') return false;
    if (data.calendarCancellationStatus === 'removed') return true;
    const eventId = data.googleCalendarEventId || eventIdFor(ref);
    try {
      if (!calendarAuth) throw new Error('Calendar integration is not configured');
      try {
        await calendarAuth.request({
          url: `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
          method: 'DELETE', params: { sendUpdates: 'none' }
        });
      } catch (error) {
        if (![404, 410].includes(Number(error.response?.status || error.code))) throw error;
      }
      await ref.update({ calendarCancellationStatus: 'removed', calendarCancelledAt: fields.serverTimestamp(), calendarCancellationError: fields.delete() });
      return true;
    } catch (error) {
      await ref.update({ calendarCancellationStatus: 'pending', calendarCancellationError: String(error.message).slice(0, 300) });
      return false;
    }
  }

  async function cancel(ref) {
    await db.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw Object.assign(new Error('Appointment not found'), { status: 404 });
      const data = snapshot.data();
      if (data.status === 'cancelled') return;
      if (data.status !== 'confirmed') throw Object.assign(new Error('Only confirmed appointments can be cancelled here'), { status: 409 });
      const sending = Object.values(data.whatsappReminders || {}).some(item => item.status === 'sending');
      if (Object.keys(data.activeBookingEffects || {}).length || sending) {
        throw Object.assign(new Error('A booking message or calendar update is in progress. Wait a moment and retry. If this persists, contact support; the booking has not been cancelled.'), { status: 409 });
      }
      tx.update(ref, {
        status: 'cancelled', cancelledAt: fields.serverTimestamp(), cancelledBy: 'clinic-admin',
        whatsappReminderConsent: false, remindersStopped: true,
        cancellationNotificationsSuppressed: true, calendarCancellationStatus: 'pending'
      });
    });
    return { cancelled: true, calendarUpdated: await removeCalendar(ref) };
  }
  return { effect, cancel, removeCalendar };
}
