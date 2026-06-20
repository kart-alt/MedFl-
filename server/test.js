const assert = require('assert');
const queueState = require('./queueState');

console.log('🧪 Running Queue Cure Unit Tests...');

try {
  // Reset state before starting
  queueState.resetState();

  // Test 1: Initial empty state
  const initialState = queueState.getState();
  assert.strictEqual(initialState.patients.length, 0);
  assert.strictEqual(initialState.currentPatientId, null);
  assert.strictEqual(initialState.avgConsultTimeMinutes, 10);
  console.log('✅ Test 1: Initial state is correct');

  // Test 2: Add patients
  const p1 = queueState.addPatient('Rohan', '+91 98765 43210');
  const p2 = queueState.addPatient('Priya');
  const stateAfterAdd = queueState.getState();
  
  assert.strictEqual(stateAfterAdd.patients.length, 2);
  assert.strictEqual(stateAfterAdd.patients[0].name, 'Rohan');
  assert.strictEqual(stateAfterAdd.patients[0].tokenNumber, 1);
  assert.strictEqual(stateAfterAdd.patients[0].phoneNumber, '+91 98765 43210');
  assert.strictEqual(stateAfterAdd.patients[1].name, 'Priya');
  assert.strictEqual(stateAfterAdd.patients[1].tokenNumber, 2);
  assert.strictEqual(stateAfterAdd.patients[1].phoneNumber, '');
  console.log('✅ Test 2: Patient registration, token assignment, and phone numbers work');

  // Test 3: Basic ETA calculations
  // No current patient yet, so ETA should assume default consult time
  // Rohan (index 0 waiting): wait time = 0 * 10 = 0
  // Priya (index 1 waiting): wait time = 1 * 10 = 10
  assert.strictEqual(stateAfterAdd.patients[0].estimatedWaitMinutes, 0);
  assert.strictEqual(stateAfterAdd.patients[1].estimatedWaitMinutes, 10);
  console.log('✅ Test 3: Initial ETA calculations are correct');

  // Test 4: Call Next patient
  // Rohan should become 'current', Priya stays 'waiting'
  queueState.callNext();
  const stateAfterCall = queueState.getState();
  
  const rohan = stateAfterCall.patients.find(p => p.name === 'Rohan');
  const priya = stateAfterCall.patients.find(p => p.name === 'Priya');
  
  assert.strictEqual(rohan.status, 'current');
  assert.notStrictEqual(rohan.consultStartedAt, null);
  assert.strictEqual(priya.status, 'waiting');
  assert.strictEqual(stateAfterCall.currentPatientId, rohan.id);
  
  // Since Rohan is current, remaining time is approx 10 min.
  // Priya (index 0 waiting): wait time = remaining time = 10
  assert.strictEqual(priya.estimatedWaitMinutes, 10);
  console.log('✅ Test 4: Promoting patient with callNext works');

  // Test 5: Change settings average time
  queueState.setAvgTime(15);
  const stateAfterAvgChange = queueState.getState();
  assert.strictEqual(stateAfterAvgChange.avgConsultTimeMinutes, 15);
  // Wait time should recalculate immediately
  // Priya should now wait ~15 minutes
  const priyaAfterChange = stateAfterAvgChange.patients.find(p => p.name === 'Priya');
  assert.strictEqual(priyaAfterChange.estimatedWaitMinutes, 15);
  console.log('✅ Test 5: Settings update updates wait ETAs instantly');

  // Test 6: Remove patient (no-show)
  queueState.addPatient('Amit'); // token 3
  assert.strictEqual(queueState.getState().patients.length, 3);
  
  const amit = queueState.getState().patients.find(p => p.name === 'Amit');
  queueState.removePatient(amit.id);
  
  assert.strictEqual(queueState.getState().patients.length, 2);
  assert.strictEqual(queueState.getState().patients.find(p => p.name === 'Amit'), undefined);
  console.log('✅ Test 6: Removing no-show patients works');

  // Test 7: Blended rolling average logic
  queueState.resetState();
  queueState.setAvgTime(10); // default is 10 min
  
  // Register 3 patients
  const pt1 = queueState.addPatient('Pt1');
  const pt2 = queueState.addPatient('Pt2');
  const pt3 = queueState.addPatient('Pt3');

  // 1. Call Pt1 (becomes current)
  queueState.callNext();
  
  // Mock the consultStartedAt to be exactly 8 minutes ago (so we simulated an 8-minute consult)
  const currentPt = queueState.getState().patients.find(p => p.status === 'current');
  currentPt.consultStartedAt = Date.now() - (8 * 60 * 1000); 

  // 2. Call Pt2 (Pt1 becomes done, Pt2 becomes current)
  // This records a consult duration of approximately 8 minutes in recentConsultDurations
  queueState.callNext();

  const finishedState = queueState.getState();
  assert.strictEqual(finishedState.recentConsultDurations.length, 1);
  const recordedDuration = finishedState.recentConsultDurations[0];
  
  // Assert recorded duration is close to 8 minutes
  assert.ok(Math.abs(recordedDuration - 8) < 0.1);

  // Blended average calculation should be: 0.4 * 10 (base) + 0.6 * 8 (rolling) = 4 + 4.8 = 8.8 minutes.
  // Pt3 is waiting at index 0. Wait time = remaining of current (Pt2, just started, so remaining is 8.8)
  // Math.round(8.8) should be 9 minutes.
  const pt3State = finishedState.patients.find(p => p.name === 'Pt3');
  assert.strictEqual(pt3State.estimatedWaitMinutes, 9);
  
  console.log('✅ Test 7: Blended rolling average calculation is accurate');

  console.log('\n🎉 All tests passed successfully!');

} catch (err) {
  console.error('\n❌ Test execution failed:');
  console.error(err);
  process.exit(1);
}
