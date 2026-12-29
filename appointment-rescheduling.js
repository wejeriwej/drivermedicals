// Moving a booking keeps its identity and serializes against every site booking
// either day. All validation is repeated inside the transaction.
export function appointmentRescheduler({ db, fields, availabilityRef, normaliseAvailability, clinicId, isBookable, blocksSlot, overlaps }) {
  return async function reschedule(ref, { date, time, expectedVersion }, now = new Date()) {
    return db.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw Object.assign(new Error('Appointment not found'), { status: 404 });
      const a = snapshot.data();
      if (a.status !== 'confirmed') throw Object.assign(new Error('Only confirmed appointments can be rescheduled'), { status: 409 });
      if (a.date === date && a.time === time) return { changed: false };
      if ((a.scheduleVersion || 0) !== expectedVersion) throw Object.assign(new Error('This booking changed. Reload appointments before rescheduling.'), { status: 409 });
      if (Object.keys(a.activeBookingEffects || {}).length || Object.values(a.whatsappReminders || {}).some(item => item.status === 'sending')) {
        throw Object.assign(new Error('A booking message or calendar update is in progress. Wait a moment and retry.'), { status: 409 });
      }
      const clinic = clinicId(a.clinicId || a.clinic);
      const config = await tx.get(availabilityRef);
      const availability = normaliseAvailability(config.exists ? config.data() : {});
      const locks = [...new Set([a.date, date])].sort().map(day => db.collection('bookingDayLocks').doc(`${clinic}_${day}`));
      for (const lock of locks) await tx.get(lock);
      const target = await tx.get(db.collection('appointments').where('date', '==', date));
      const duration = Number(a.durationMinutes) || (clinic === 'leicester' ? 20 : 30);
      if (!isBookable(date, time, availability, clinic)) throw Object.assign(new Error('That appointment time is closed or no longer bookable. Choose another time.'), { status: 409 });
      if (target.docs.some(doc => doc.id !== ref.id && clinicId(doc.data().clinicId || doc.data().clinic) === clinic && blocksSlot(doc.data()) && overlaps(time, doc.data(), clinic, duration))) {
        throw Object.assign(new Error('That time has just been booked. Choose another time.'), { status: 409 });
      }
      for (const lock of locks) tx.set(lock, { updatedAt: fields.serverTimestamp() });
      tx.update(ref, {
        date, time, scheduleVersion: (a.scheduleVersion || 0) + 1,
        rescheduledAt: fields.serverTimestamp(), reminderBasisAt: fields.serverTimestamp(),
        rescheduledBy: 'clinic-admin', calendarRescheduleStatus: 'pending',
        'whatsappReminders.reminder': fields.delete(),
        rescheduleHistory: fields.arrayUnion({ date: a.date, time: a.time, movedAt: now.toISOString(), version: a.scheduleVersion || 0 })
      });
      return { changed: true };
    });
  };
}
