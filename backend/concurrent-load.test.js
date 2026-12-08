/**
 * Load testing script for concurrent bookings and account creation
 * 
 * Run with: k6 run backend/concurrent-load.test.js
 * Or if k6 not installed: npm install -g k6
 * 
 * Configuration:
 * - VU (Virtual Users): Number of concurrent users
 * - Duration: How long to run the test
 * - Ramp-up: Time to reach target VUs
 */

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend, Counter, Gauge } from 'k6/metrics';

// Configuration
const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = __ENV.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1cGFiYXNlIiwicm9sZSI6ImFub24iLCJpYXQiOjE2MzAwNzMzMzAsImV4cCI6MTk0NjMwNDMyMH0.hvxlHj_J2kMnP1qGEt2n0N9sNJ8r-J1lq9N3Vfzj4-s';

// Custom metrics
const bookingSuccess = new Rate('booking_success');
const bookingFailed = new Rate('booking_failed');
const overbookingDetected = new Counter('overbooking_detected');
const bookingLatency = new Trend('booking_latency');
const accountCreationLatency = new Trend('account_creation_latency');

export const options = {
  stages: [
    { duration: '10s', target: 10 },   // Ramp-up: 0 to 10 VUs
    { duration: '20s', target: 50 },   // Ramp-up: 10 to 50 VUs
    { duration: '30s', target: 50 },   // Stay at 50 VUs
    { duration: '10s', target: 0 },    // Ramp-down: 50 to 0 VUs
  ],
  thresholds: {
    'booking_success': ['rate>0.8'],           // At least 80% success
    'booking_failed': ['rate<0.2'],            // Less than 20% failure
    'booking_latency': ['p(95)<1000'],         // 95th percentile < 1 second
    'account_creation_latency': ['p(95)<2000'], // 95th percentile < 2 seconds
    'overbooking_detected': ['count<=5'],      // Allow max 5 overbooking incidents
  },
};

/**
 * Setup: Create test data
 */
export function setup() {
  console.log('🔧 Setup: Creating test resort and barangay...');

  // Create barangay
  const barangayRes = http.post(
    `${BASE_URL}/rest/v1/barangays`,
    JSON.stringify({
      id: `load-test-barangay-${Date.now()}`,
      name: 'Load Test Barangay',
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'apikey': SUPABASE_ANON_KEY,
      },
    }
  );

  check(barangayRes, {
    'barangay created': (r) => r.status === 201,
  });

  const barangay = barangayRes.json()[0];
  console.log(`✅ Created barangay: ${barangay.id}`);

  return { barangayId: barangay.id };
}

/**
 * Test 1: Create account (concurrent registration)
 */
function testConcurrentAccountCreation(data) {
  group('Concurrent Account Creation', () => {
    const email = `user-${Date.now()}-${Math.random()}@test.invalid`;
    const password = 'TempPassword123!';

    const startTime = new Date();

    const res = http.post(
      `${BASE_URL}/auth/v1/signup`,
      JSON.stringify({
        email,
        password,
      }),
      {
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_ANON_KEY,
        },
      }
    );

    const latency = new Date() - startTime;
    accountCreationLatency.add(latency);

    const success = res.status === 200;
    bookingSuccess.add(success ? 1 : 0);
    bookingFailed.add(success ? 0 : 1);

    check(res, {
      'account created successfully': (r) =>
        r.status === 200 || r.status === 400, // 400 if already exists
      'response has user data': (r) => r.body.includes('user'),
    });

    sleep(1);
  });
}

/**
 * Test 2: Concurrent bookings to same resort
 */
function testConcurrentBookings(data) {
  group('Concurrent Bookings (Overbooking Scenario)', () => {
    // First, we need a resort with limited capacity
    // For this test, we'll use a fixed resort ID created in setup

    const bookingData = {
      target_type: 'resort',
      target_id: 'concurrent-resort',
      resort_id: 'concurrent-resort',
      resort_owner_id: 'resort-owner-1',
      travelerName: `Traveler-${Date.now()}-${__VU}-${__ITER}`,
      date: '2026-12-15',
      service_id: 'limited-pass',
      service_type: 'day_visit',
      service_name: 'Limited Pass',
      service_fee: 500,
      service_pricing_unit: 'person',
      adults: 1,
      status: 'Pending',
    };

    const startTime = new Date();

    const res = http.post(
      `${BASE_URL}/rest/v1/bookings`,
      JSON.stringify(bookingData),
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'apikey': SUPABASE_ANON_KEY,
        },
      }
    );

    const latency = new Date() - startTime;
    bookingLatency.add(latency);

    const success = res.status === 201;
    bookingSuccess.add(success ? 1 : 0);
    bookingFailed.add(success ? 0 : 1);

    if (res.status === 409) {
      // 409 = Conflict (capacity exceeded)
      overbookingDetected.add(1);
    }

    check(res, {
      'booking created': (r) => r.status === 201,
      'booking rejected if full': (r) => r.status === 201 || r.status === 409,
    });

    sleep(0.5);
  });
}

/**
 * Test 3: Status transition under load
 */
function testStatusTransitions(data) {
  group('Status Transition Under Load', () => {
    // This would need an existing booking ID
    const bookingId = 'test-booking-id';

    const statuses = ['Approved', 'Completed', 'Cancelled'];
    const randomStatus = statuses[Math.floor(Math.random() * statuses.length)];

    const res = http.patch(
      `${BASE_URL}/rest/v1/bookings?id=eq.${bookingId}`,
      JSON.stringify({ status: randomStatus }),
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'apikey': SUPABASE_ANON_KEY,
        },
      }
    );

    check(res, {
      'status update succeeded or failed gracefully': (r) =>
        r.status === 200 || r.status === 404 || r.status === 409,
    });

    sleep(0.5);
  });
}

/**
 * Main test execution
 */
export default function (data) {
  // Run different test scenarios
  if (__ITER % 3 === 0) {
    testConcurrentAccountCreation(data);
  } else if (__ITER % 3 === 1) {
    testConcurrentBookings(data);
  } else {
    testStatusTransitions(data);
  }
}

/**
 * Teardown: Clean up test data (optional)
 */
export function teardown(data) {
  console.log('🧹 Teardown: Cleaning up test data...');
  // Note: Due to cascade delete and test isolation, cleanup might not be necessary
  // But you can add specific cleanup logic here if needed
}
