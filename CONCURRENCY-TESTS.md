# Concurrency & Race Condition Test Suite

## Overview

This test suite validates the application's behavior under concurrent operations scenarios, specifically:

1. **Multiple Account Recreation** - Simultaneous account creation attempts
2. **Concurrent Bookings with Overbooking Prevention** - Multiple users booking the same resource simultaneously
3. **Duplicate Prevention** - Idempotent operations and constraint enforcement
4. **Race Conditions** - Status transitions and state management under concurrent modifications

## Test Files

### 1. `concurrent-operations.test.sql`
**Purpose**: Database-level concurrency and constraint testing
**Location**: `backend/database/concurrent-operations.test.sql`

#### Tests Included:

**Test 1: Multiple Concurrent Account Recreation**
- Simulates 3 concurrent attempts to create guide profiles
- Verifies unique constraints and prevents duplicate profiles per user
- **Expected**: Only one profile per user, no duplicates

**Test 2: Concurrent Resort Owner Applications**
- Multiple concurrent applications with same email
- Verifies application state management
- **Expected**: Consistent state, no race conditions in application processing

**Test 3: Overbooking Scenario - Basic**
- Resort with capacity of 2, 3 concurrent booking attempts
- **Expected**: Total bookings should not exceed capacity

**Test 4: Group Size Overbooking**
- Groups with combined size exceeding capacity
- Validates that adult + kids count respects capacity limits
- **Expected**: Combined group sizes should not exceed capacity

**Test 5: Concurrent Role Assignments**
- Multiple admins assigned to same barangay
- **Expected**: All assignments succeed (allowing multiple admins)

**Test 6: Account Deletion/Recreation Race Condition**
- Tests behavior when account is deleted and recreated simultaneously
- **Expected**: Referential integrity maintained, no orphaned records

**Test 7: Concurrent Status Transitions**
- Multiple concurrent attempts to change booking status
- **Expected**: Status transitions handled safely (last-write-wins or queue-based)

**Test 8: Idempotency Check**
- Duplicate account creation attempts
- **Expected**: Duplicate prevention or safe handling of duplicates

### 2. `concurrent-operations.test.ts`
**Purpose**: Integration testing via API/client SDK
**Location**: `backend/concurrent-operations.test.ts`

#### Tests Included:

**Test 1: Concurrent Account Creation**
- Creates 3 accounts simultaneously with different emails
- **Expected**: All 3 accounts created successfully

**Test 2: Concurrent Booking Overbooking**
- Creates resort with capacity=2
- Attempts 5 concurrent bookings
- **Expected**: Either:
  - Only 2 bookings succeed (capacity enforced), OR
  - Overbooking detected with error handling

**Test 3: Duplicate Booking Prevention**
- 3 concurrent identical booking requests
- **Expected**: All requests succeed but result in <= 3 bookings (not 9)

**Test 4: Concurrent Status Updates**
- 3 concurrent attempts to update booking status to different values
- **Expected**: One final consistent status value

**Test 5: Account Recreation After Deletion**
- Delete account and immediately recreate
- **Expected**: Account successfully recreated or appropriate error

## Running the Tests

### SQL Tests (Database-level)

#### Prerequisites
```bash
# Start Supabase locally
supabase start
```

#### Run Tests
```bash
# Using psql directly against local database
psql -h localhost -p 54322 -U postgres -d postgres -f backend/database/concurrent-operations.test.sql

# Or through Supabase CLI
supabase db test -- -f backend/database/concurrent-operations.test.sql
```

#### Expected Output
```
NOTICE: ============================================
NOTICE: Concurrency Test Suite Completed
NOTICE: ============================================
NOTICE: Tests covered:
NOTICE: 1. Multiple concurrent account recreation
NOTICE: 2. Concurrent resort owner applications
NOTICE: 3. Overbooking scenario (exceeding capacity)
...
```

### Integration Tests (API-level)

#### Prerequisites
```bash
# Install dependencies
npm install

# Start Supabase
supabase start

# Wait for services to be ready
```

#### Run Tests
```bash
# Run with TypeScript
npx ts-node backend/concurrent-operations.test.ts

# Or compile and run with Node
npx tsc backend/concurrent-operations.test.ts
node backend/concurrent-operations.test.js
```

#### Environment Variables
```bash
export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_ANON_KEY=<your-anon-key>
export SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
```

#### Expected Output
```
✅ Test 1: Concurrent Account Creation: Created 3 accounts, 0 failed
✅ Test 2: Concurrent Booking Overbooking: 5 bookings created (capacity=2). Overbooking prevented
✅ Test 3: Duplicate Booking Prevention: 3 bookings created from 3 concurrent attempts
✅ Test 4: Concurrent Status Updates: 3 concurrent updates succeeded. Final status: Cancelled
✅ Test 5: Account Recreation After Deletion: Account recreated successfully

==================================================
📊 TEST SUMMARY
==================================================

Total Tests: 5
✅ Passed: 5
❌ Failed: 0
Success Rate: 100.0%

==================================================
✅ All tests passed!
==================================================
```

## Analyzing Results

### Overbooking Prevention

**Check**: Are bookings exceeding capacity?

```sql
-- Query to verify no overbooking
SELECT resort_id, date, COUNT(*) as booking_count, 
       services->0->>'maxCapacity' as capacity
FROM bookings
WHERE status IN ('Pending', 'Approved', 'Completed')
GROUP BY resort_id, date, services
HAVING COUNT(*) > CAST(services->0->>'maxCapacity' AS INTEGER);
```

**Interpretation**:
- **No rows returned**: ✅ Overbooking prevention working
- **Rows returned**: ❌ Capacity constraints violated

### Duplicate Prevention

**Check**: Are duplicate accounts or bookings being created?

```sql
-- Check for duplicate guide profiles per user
SELECT auth_user_id, COUNT(*) as guide_count
FROM guides
GROUP BY auth_user_id
HAVING COUNT(*) > 1;

-- Check for duplicate resort applications
SELECT email, COUNT(*) as app_count
FROM resort_manager_applications
WHERE status = 'Pending'
GROUP BY email
HAVING COUNT(*) > 1;
```

**Interpretation**:
- **No rows returned**: ✅ Duplicates prevented
- **Rows returned**: ❌ Duplicate constraint violations

### Referential Integrity

**Check**: Are orphaned records created by concurrent operations?

```sql
-- Check for bookings referencing deleted resorts
SELECT COUNT(*) as orphaned_bookings
FROM bookings b
LEFT JOIN resorts r ON b.resort_id = r.id
WHERE b.resort_id IS NOT NULL AND r.id IS NULL;

-- Check for guides without valid auth users
SELECT COUNT(*) as orphaned_guides
FROM guides g
LEFT JOIN auth.users u ON g.auth_user_id = u.id
WHERE g.auth_user_id IS NOT NULL AND u.id IS NULL;
```

**Interpretation**:
- **0 for all queries**: ✅ Referential integrity maintained
- **> 0 for any query**: ❌ Orphaned records detected (FK constraint violated)

## Common Issues & Solutions

### Issue 1: Overbooking Detected
**Problem**: Bookings exceed capacity
**Possible Causes**:
- Missing capacity validation in booking creation
- Race condition in capacity check
- Concurrent bookings not checking current capacity

**Solution**:
- Add `CHECK` constraint on capacity
- Use `SELECT ... FOR UPDATE` to lock rows during capacity check
- Implement optimistic locking with version numbers

### Issue 2: Duplicate Accounts Created
**Problem**: Multiple accounts with same email or profile
**Possible Causes**:
- Missing UNIQUE constraints
- Race condition during duplicate check

**Solution**:
```sql
-- Add unique constraint on email
ALTER TABLE auth.users ADD CONSTRAINT unique_email UNIQUE(email);

-- Add unique constraint on user-role combination
ALTER TABLE guides ADD CONSTRAINT unique_user_guide UNIQUE(auth_user_id);
```

### Issue 3: Orphaned Records
**Problem**: Records reference deleted data
**Possible Causes**:
- Missing ON DELETE CASCADE
- Concurrent delete and update operations

**Solution**:
```sql
-- Add proper foreign key with cascade
ALTER TABLE bookings 
  ADD CONSTRAINT fk_resort 
  FOREIGN KEY (resort_id) REFERENCES resorts(id) ON DELETE CASCADE;
```

### Issue 4: Status Transitions Failing
**Problem**: Concurrent status updates conflict
**Possible Causes**:
- No lock on booking during status change
- Multiple conflicting transitions

**Solution**:
- Use pessimistic locking: `SELECT ... FOR UPDATE`
- Implement state machine validation
- Use versioning/ETag approach

## Performance Considerations

### Load Testing

For higher concurrency (e.g., 100+ concurrent operations):

```bash
# Using Apache Bench
ab -n 1000 -c 100 http://localhost:3000/api/bookings

# Using hey (alternative)
hey -n 1000 -c 100 -m POST http://localhost:3000/api/bookings

# Using k6 (Grafana)
k6 run backend/concurrent-load.test.js
```

### Metrics to Monitor

- **Throughput**: Requests per second (RPS)
- **Latency**: p50, p95, p99 response times
- **Errors**: % of failed requests
- **Database Connections**: Active connections during load
- **Lock Contention**: Time spent waiting for locks

## Best Practices for Concurrency

1. **Always use transactions** for multi-step operations
2. **Apply locks pessimistically** (FOR UPDATE) for critical sections
3. **Validate constraints at database level**, not just application
4. **Use idempotent operations** where possible
5. **Implement exponential backoff** for retry logic
6. **Monitor database metrics** (lock wait time, connection pool)
7. **Test with production-like data volumes**
8. **Document state machine transitions** clearly

## Troubleshooting

### Test Hangs
- Check database connections: `select * from pg_stat_activity;`
- Look for locks: `select * from pg_locks;`
- Increase timeout: Modify test timeout values

### Authentication Errors
- Verify Supabase keys are correct
- Check CORS settings
- Ensure JWT tokens are valid

### Referential Integrity Errors
- Check foreign key constraints
- Verify CASCADE settings
- Review deletion order in tests

## References

- [PostgreSQL Concurrency Control](https://www.postgresql.org/docs/current/mvcc.html)
- [Supabase Row Level Security](https://supabase.com/docs/guides/auth/row-level-security)
- [Database Testing Best Practices](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)
- [Race Condition Patterns](https://en.wikipedia.org/wiki/Race_condition)
