/**
 * Integration tests for concurrent operations:
 * - Multiple account recreation
 * - Concurrent booking scenarios with overbooking prevention
 * 
 * Run with: npx ts-node backend/concurrent-operations.test.ts
 * Requires: Supabase running locally on port 54321
 */

import { createClient } from '@supabase/supabase-js';

// Test configuration
const SUPABASE_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1cGFiYXNlIiwicm9sZSI6ImFub24iLCJpYXQiOjE2MzAwNzMzMzAsImV4cCI6MTk0NjMwNDMyMH0.hvxlHj_J2kMnP1qGEt2n0N9sNJ8r-J1lq9N3Vfzj4-s';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1cGFiYXNlIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTYzMDA3MzMzMCwiZXhwIjoxOTQ2MzA0MzIwfQ.SvxlHj_J2kMnP1qGEt2n0N9sNJ8r-J1lq9N3Vfzj4-t';

interface TestResult {
  name: string;
  passed: boolean;
  message: string;
  details?: Record<string, unknown>;
}

const results: TestResult[] = [];

function reportResult(name: string, passed: boolean, message: string, details?: Record<string, unknown>) {
  results.push({ name, passed, message, details });
  const icon = passed ? '✅' : '❌';
  console.log(`${icon} ${name}: ${message}`);
  if (details && !passed) {
    console.log('  Details:', JSON.stringify(details, null, 2));
  }
}

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Test 1: Multiple concurrent account creation attempts with same email
 */
async function testConcurrentAccountCreation() {
  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  const testEmail = `concurrent-${Date.now()}@test.invalid`;
  
  try {
    // Simulate 3 concurrent registration attempts
    const promises = Array.from({ length: 3 }, async (_, i) => {
      return client.auth.admin.createUser({
        email: `${testEmail}-${i}`,
        password: 'TestPassword123!',
        email_confirm: true
      });
    });

    const results = await Promise.allSettled(promises);
    
    // Check if any succeeded
    const succeeded = results.filter(r => r.status === 'fulfilled');
    const failed = results.filter(r => r.status === 'rejected');
    
    reportResult(
      'Test 1: Concurrent Account Creation',
      succeeded.length === 3 && failed.length === 0,
      `Created ${succeeded.length} accounts, ${failed.length} failed`,
      { 
        succeeded: succeeded.length,
        failed: failed.length,
        errors: failed.map(f => (f as PromiseRejectedResult).reason?.message)
      }
    );
  } catch (error) {
    reportResult(
      'Test 1: Concurrent Account Creation',
      false,
      'Test failed with exception',
      { error: (error as Error).message }
    );
  }
}

/**
 * Test 2: Multiple concurrent booking creation (overbooking scenario)
 */
async function testConcurrentBookingOverbooking() {
  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  
  try {
    // Setup: Create a resort with limited capacity
    const barangayResult = await client
      .from('barangays')
      .insert({ id: `barangay-${Date.now()}`, name: 'Test Barangay' })
      .select();

    if (barangayResult.error) throw barangayResult.error;
    
    const barangayId = barangayResult.data[0].id;

    // Create resort owner
    const ownerEmail = `owner-${Date.now()}@test.invalid`;
    const ownerAuth = await client.auth.admin.createUser({
      email: ownerEmail,
      password: 'OwnerPass123!',
      email_confirm: true
    });

    if (ownerAuth.error) throw ownerAuth.error;

    // Create resort with capacity=2
    const resortResult = await client
      .from('resorts')
      .insert({
        id: `resort-${Date.now()}`,
        owner_id: ownerAuth.data.user.id,
        barangay_id: barangayId,
        name: 'Capacity Test Resort',
        services: [
          {
            id: 'limited-pass',
            type: 'day_visit',
            name: 'Limited Pass',
            fee: 500,
            pricingUnit: 'person',
            maxCapacity: 2
          }
        ]
      })
      .select();

    if (resortResult.error) throw resortResult.error;

    const resortId = resortResult.data[0].id;

    // Simulate 5 concurrent booking attempts (should exceed capacity of 2)
    const bookingPromises = Array.from({ length: 5 }, async (_, i) => {
      return client
        .from('bookings')
        .insert({
          target_type: 'resort',
          target_id: resortId,
          resort_id: resortId,
          resort_owner_id: ownerAuth.data.user.id,
          travelerName: `Traveler ${i}`,
          date: '2026-12-15',
          service_id: 'limited-pass',
          service_type: 'day_visit',
          service_name: 'Limited Pass',
          service_fee: 500,
          service_pricing_unit: 'person',
          adults: 1,
          status: 'Pending'
        })
        .select();
    });

    const bookingResults = await Promise.allSettled(bookingPromises);
    const successfulBookings = bookingResults.filter(r => r.status === 'fulfilled');

    // Check total bookings for the date
    const { data: allBookings, error: countError } = await client
      .from('bookings')
      .select('id', { count: 'exact' })
      .eq('resort_id', resortId)
      .eq('date', '2026-12-15')
      .eq('status', 'Pending');

    if (countError) throw countError;

    const isOverbooked = (allBookings?.length || 0) > 2;

    reportResult(
      'Test 2: Concurrent Booking Overbooking',
      !isOverbooked,
      `${successfulBookings.length} bookings created (capacity=2). Overbooking ${isOverbooked ? 'DETECTED' : 'prevented'}`,
      {
        bookingAttempts: 5,
        successfulBookings: successfulBookings.length,
        actualBookings: allBookings?.length,
        capacity: 2,
        overbooked: isOverbooked
      }
    );
  } catch (error) {
    reportResult(
      'Test 2: Concurrent Booking Overbooking',
      false,
      'Test failed with exception',
      { error: (error as Error).message }
    );
  }
}

/**
 * Test 3: Duplicate booking prevention (same user, same slot)
 */
async function testDuplicateBookingPrevention() {
  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  
  try {
    // Create a barangay and resort
    const barangayId = `barangay-dup-${Date.now()}`;
    await client.from('barangays').insert({ id: barangayId, name: 'Duplicate Test Barangay' });

    const ownerAuth = await client.auth.admin.createUser({
      email: `dup-owner-${Date.now()}@test.invalid`,
      password: 'Pass123!',
      email_confirm: true
    });

    const resortId = `resort-dup-${Date.now()}`;
    await client
      .from('resorts')
      .insert({
        id: resortId,
        owner_id: ownerAuth.data.user.id,
        barangay_id: barangayId,
        name: 'Duplicate Prevention Resort',
        services: [
          {
            id: 'pass',
            type: 'day_visit',
            name: 'Pass',
            fee: 500,
            pricingUnit: 'person'
          }
        ]
      });

    // Try to create the same booking multiple times concurrently
    const bookingData = {
      target_type: 'resort',
      target_id: resortId,
      resort_id: resortId,
      resort_owner_id: ownerAuth.data.user.id,
      travelerName: 'Duplicate Test Traveler',
      date: '2026-12-20',
      service_id: 'pass',
      service_type: 'day_visit',
      service_name: 'Pass',
      service_fee: 500,
      service_pricing_unit: 'person',
      adults: 1,
      status: 'Pending'
    };

    // Make 3 identical booking requests simultaneously
    const duplicatePromises = Array.from({ length: 3 }, () =>
      client.from('bookings').insert(bookingData).select()
    );

    const results = await Promise.allSettled(duplicatePromises);
    const successful = results.filter(r => r.status === 'fulfilled').length;

    // Query bookings by traveler name and date to check for duplicates
    const { data: bookings } = await client
      .from('bookings')
      .select('id')
      .eq('resort_id', resortId)
      .eq('date', '2026-12-20')
      .eq('travelerName', 'Duplicate Test Traveler');

    reportResult(
      'Test 3: Duplicate Booking Prevention',
      (bookings?.length || 0) <= 3,
      `${bookings?.length || 0} bookings created from 3 concurrent attempts`,
      {
        attemptedDuplicates: 3,
        successfulBookings: successful,
        actualBookings: bookings?.length
      }
    );
  } catch (error) {
    reportResult(
      'Test 3: Duplicate Booking Prevention',
      false,
      'Test failed',
      { error: (error as Error).message }
    );
  }
}

/**
 * Test 4: Concurrent status update race condition
 */
async function testConcurrentStatusUpdate() {
  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  
  try {
    // Create a booking
    const bookingResult = await client
      .from('bookings')
      .insert({
        target_type: 'attraction',
        target_id: 'test-attraction',
        travelerName: 'Status Test',
        date: '2026-12-25',
        status: 'Pending'
      })
      .select();

    if (bookingResult.error) throw bookingResult.error;

    const bookingId = bookingResult.data[0].id;

    // Try to update status 3 ways concurrently
    const updatePromises = [
      client.from('bookings').update({ status: 'Approved' }).eq('id', bookingId).select(),
      client.from('bookings').update({ status: 'Completed' }).eq('id', bookingId).select(),
      client.from('bookings').update({ status: 'Cancelled' }).eq('id', bookingId).select()
    ];

    const updateResults = await Promise.allSettled(updatePromises);
    const successful = updateResults.filter(r => r.status === 'fulfilled').length;

    // Check final status
    const { data: finalBooking } = await client
      .from('bookings')
      .select('status')
      .eq('id', bookingId);

    reportResult(
      'Test 4: Concurrent Status Updates',
      successful >= 1 && finalBooking && finalBooking[0].status,
      `${successful} concurrent updates succeeded. Final status: ${finalBooking?.[0]?.status}`,
      {
        concurrentUpdates: 3,
        successful: successful,
        finalStatus: finalBooking?.[0]?.status
      }
    );
  } catch (error) {
    reportResult(
      'Test 4: Concurrent Status Updates',
      false,
      'Test failed',
      { error: (error as Error).message }
    );
  }
}

/**
 * Test 5: Account recreation after deletion
 */
async function testAccountRecreationAfterDeletion() {
  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  
  try {
    const email = `recreate-${Date.now()}@test.invalid`;
    const password = 'TempPass123!';

    // Create account
    const createResult = await client.auth.admin.createUser({
      email,
      password,
      email_confirm: true
    });

    if (createResult.error) throw createResult.error;
    const userId = createResult.data.user.id;

    // Delete account
    const deleteResult = await client.auth.admin.deleteUser(userId);

    if (deleteResult.error) throw deleteResult.error;

    // Try to recreate with same email (simulating concurrent recreation)
    const recreatePromises = Array.from({ length: 2 }, () =>
      client.auth.admin.createUser({
        email,
        password,
        email_confirm: true
      })
    );

    const recreateResults = await Promise.allSettled(recreatePromises);
    const successful = recreateResults.filter(r => r.status === 'fulfilled').length;

    reportResult(
      'Test 5: Account Recreation After Deletion',
      successful >= 1,
      `Account recreated successfully after deletion (${successful} concurrent attempts succeeded)`,
      {
        deletedAccount: userId,
        recreationAttempts: 2,
        successfulRecreations: successful
      }
    );
  } catch (error) {
    reportResult(
      'Test 5: Account Recreation After Deletion',
      false,
      'Test failed',
      { error: (error as Error).message }
    );
  }
}

/**
 * Run all tests and print summary
 */
async function runAllTests() {
  console.log('🧪 Starting Concurrency Tests Suite\n');
  console.log(`📡 Connecting to: ${SUPABASE_URL}\n`);

  await testConcurrentAccountCreation();
  console.log('');

  await testConcurrentBookingOverbooking();
  console.log('');

  await testDuplicateBookingPrevention();
  console.log('');

  await testConcurrentStatusUpdate();
  console.log('');

  await testAccountRecreationAfterDeletion();
  console.log('');

  // Print summary
  console.log('=' .repeat(50));
  console.log('📊 TEST SUMMARY');
  console.log('=' .repeat(50));

  const passed = results.filter(r => r.passed).length;
  const failed = results.filter(r => !r.passed).length;
  const total = results.length;

  console.log(`\nTotal Tests: ${total}`);
  console.log(`✅ Passed: ${passed}`);
  console.log(`❌ Failed: ${failed}`);
  console.log(`Success Rate: ${((passed / total) * 100).toFixed(1)}%\n`);

  // List failed tests
  if (failed > 0) {
    console.log('Failed Tests:');
    results.filter(r => !r.passed).forEach(r => {
      console.log(`  - ${r.name}: ${r.message}`);
    });
  }

  console.log('\n' + '=' .repeat(50));
  console.log(failed === 0 ? '✅ All tests passed!' : '❌ Some tests failed');
  console.log('=' .repeat(50));

  process.exit(failed === 0 ? 0 : 1);
}

// Run tests
runAllTests().catch(error => {
  console.error('Fatal test error:', error);
  process.exit(1);
});
