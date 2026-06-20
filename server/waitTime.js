/**
 * Live Wait Time Calculation Module
 * 
 * Computes estimated wait times on the server to avoid client-side clock skew.
 * Implements a blended rolling average to dynamically adapt to the doctor's pace.
 */

/**
 * Calculates and mutates the patients array with their live ETAs.
 * @param {Object} state - The in-memory state object.
 * @returns {Object} The updated state object.
 */
function calculateETAs(state) {
  const now = Date.now();
  const baseAvg = state.avgConsultTimeMinutes || 10;
  const recent = state.recentConsultDurations || [];

  // 1. Calculate effective average consult time (T_avg)
  let effectiveAvg = baseAvg;
  if (recent.length > 0) {
    const rollingSum = recent.reduce((sum, val) => sum + val, 0);
    const rollingAvg = rollingSum / recent.length;
    // Blend: 40% manual default + 60% actual rolling average of last N consults
    effectiveAvg = (0.4 * baseAvg) + (0.6 * rollingAvg);
  }

  // 2. Find current patient and calculate elapsed/remaining time
  const currentPatient = state.patients.find(p => p.status === 'current');
  let remainingTime = 0;

  if (currentPatient && currentPatient.consultStartedAt) {
    const elapsedMinutes = (now - currentPatient.consultStartedAt) / 60000;
    remainingTime = Math.max(0, effectiveAvg - elapsedMinutes);
  }

  // 3. Calculate wait times for waiting patients
  // Filter and sort the waiting list by joinedAt to ensure queue order is correct
  const waitingPatients = state.patients
    .filter(p => p.status === 'waiting')
    .sort((a, b) => a.joinedAt - b.joinedAt);

  waitingPatients.forEach((patient, index) => {
    const rawWait = remainingTime + (index * effectiveAvg);
    patient.estimatedWaitMinutes = Math.max(0, Math.round(rawWait));
  });

  // 4. Compile historical doctor metrics for analytics
  const donePatients = state.patients.filter(p => p.status === 'done');
  state.analytics = {
    totalProcessed: donePatients.length,
    blendedAvgMinutes: Math.round(effectiveAvg * 10) / 10,
    historicalAvgMinutes: 0
  };

  if (donePatients.length > 0) {
    const totalDuration = donePatients.reduce((sum, p) => {
      if (p.consultStartedAt && p.consultEndedAt) {
        return sum + ((p.consultEndedAt - p.consultStartedAt) / 60000);
      }
      return sum;
    }, 0);
    state.analytics.historicalAvgMinutes = Math.round((totalDuration / donePatients.length) * 10) / 10;
  }

  return state;
}

module.exports = {
  calculateETAs
};
