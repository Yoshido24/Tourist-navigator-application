# Concurrency Tests - Quick Start Guide

## 🚀 TL;DR - Run All Tests in 5 Minutes

### Step 1: Start Supabase
```bash
cd backend
supabase start
```

### Step 2: Run SQL Tests (Database Constraints)
```bash
psql -h localhost -p 54322 -U postgres -d postgres -f database/concurrent-operations.test.sql
```

**Expected Result**: All tests pass with NOTICE messages, no exceptions.

### Step 3: Run Integration Tests (API Level)
```bash
npm install  # if needed
npx ts-node backend/concurrent-operations.test.ts
```

**Expected Result**: 
```
✅ All tests passed!
Success Rate: 100.0%
```

### Step 4: Run Load Tests (Optional, requires k6)
```bash
# Install k6 first
npm install -g k6

# Run with 50 concurrent users
k6 run backend/concurrent-load.test.js \
  -e BASE_URL=http://127.0.0.1:54321 \
  -e SUPABASE_ANON_KEY=your-anon-key
```

---

## 📋 What Each Test Checks

| Test | File | Tests | Checks |
|------|------|-------|--------|
| **SQL Database** | `concurrent-operations.test.sql` | 8 tests | Constraints, cascade rules, referential integrity |
| **Integration** | `concurrent-operations.test.ts` | 5 tests | Account creation, overbooking, duplicates, status updates |
| **Load** | `concurrent-load.test.js` | Throughput | 50+ concurrent users, booking success rate, latency |

---

## ✅ Key Test Scenarios

### 1️⃣ Multiple Account Recreation
**What it tests**: Can 3 users register simultaneously without conflicts?
```
✅ PASS: All accounts created, no duplicates
❌ FAIL: Duplicate accounts or constraint violations
```

### 2️⃣ Concurrent Overbooking (Most Important)
**What it tests**: Can 5 people book a resort with capacity 2?
```
✅ PASS: Only 2 bookings succeed, 3 are rejected
❌ FAIL: All 5 succeed (overbooking allowed!)
```

### 3️⃣ Duplicate Booking Prevention
**What it tests**: Can same person book the same slot 3 times?
```
✅ PASS: Only 1-3 unique bookings, not 9
❌ FAIL: All 9 duplicates created
```

### 4️⃣ Status Update Race Condition
**What it tests**: What happens if 3 people change booking status simultaneously?
```
✅ PASS: Final status is consistent, no errors
❌ FAIL: Corrupted or missing status value
```

### 5️⃣ Account Deletion/Recreation
**What it tests**: Can an account be recreated after deletion?
```
✅ PASS: Account successfully recreated
❌ FAIL: Orphaned records, FK violations
```

---

## 📊 Interpreting Results

### SQL Test Output
```bash
$ psql -h localhost -p 54322 -U postgres -d postgres -f database/concurrent-operations.test.sql

NOTICE: ============================================
NOTICE: Concurrency Test Suite Completed
NOTICE: ============================================
NOTICE: Tests covered:
NOTICE: 1. Multiple concurrent account recreation
NOTICE: 2. Concurrent resort owner applications
NOTICE: 3. Overbooking scenario (exceeding capacity)
...
```

**Green = PASS** ✅ All tests completed without exceptions
**Red = FAIL** ❌ An exception was raised (see error message)

### Integration Test Output
```bash
$ npx ts-node backend/concurrent-operations.test.ts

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
```

**Success Rate 100%** = All concurrency checks passed ✅
**Success Rate < 80%** = Concurrency issues detected ❌

### Load Test Output (k6)
```bash
$ k6 run backend/concurrent-load.test.js

data_received..................: 45 kB
data_sent.......................: 32 kB
http_reqs........................: 1500
http_req_duration................: avg=245ms p(95)=512ms p(99)=1234ms
booking_success..................: 92.3%
booking_failed....................: 7.7%
overbooking_detected..............: 23
booking_latency...................: avg=180ms p(95)=450ms
✓ booking_success rate is > 80%
✓ booking_latency p(95) is < 1s
```

**Green checkmarks** = Performance thresholds met ✅
**Red X marks** = Thresholds failed ❌

---

## 🔍 Troubleshooting

### "Connection refused" error
```bash
# Supabase not running?
supabase start

# Check status
supabase status
```

### "UNIQUE constraint violated"
```
❌ Duplicate account/booking created
✓ Fix: Add UNIQUE constraint in database schema
```

### "Overbooking allowed"
```
❌ Bookings exceeded capacity
✓ Fix: Add capacity validation in booking creation function
```

### "Foreign key constraint failed"
```
❌ Orphaned records detected
✓ Fix: Add ON DELETE CASCADE to foreign key
```

### Tests hang
```bash
# Check for locks
psql -h localhost -p 54322 -U postgres -d postgres \
  -c "select * from pg_locks where locktype = 'transactionid';"

# Kill hanging queries
select pg_terminate_backend(pid) from pg_stat_activity 
where state = 'active' and duration > interval '5 minutes';
```

---

## 📈 Performance Baselines

| Metric | Expected | Alert |
|--------|----------|-------|
| Booking Creation Latency (p95) | <1 second | >1.5s |
| Account Creation Latency (p95) | <2 seconds | >3s |
| Booking Success Rate | >80% | <70% |
| Overbooking Incidents | 0 | >5 |

---

## 🛠️ Common Fixes

### Fix 1: Overbooking Prevention
```sql
-- Add check constraint
ALTER TABLE bookings 
ADD CONSTRAINT check_capacity 
CHECK (
  adults + COALESCE(kids, 0) <= (
    SELECT CAST(services->0->>'maxCapacity' AS INTEGER)
    FROM resorts WHERE id = resort_id
  )
);
```

### Fix 2: Prevent Duplicate Accounts
```sql
-- Ensure unique email per account
ALTER TABLE auth.users ADD CONSTRAINT unique_email UNIQUE(email);
ALTER TABLE guides ADD CONSTRAINT unique_guide_user UNIQUE(auth_user_id);
```

### Fix 3: Referential Integrity
```sql
-- Add cascade delete
ALTER TABLE bookings 
DROP CONSTRAINT bookings_resort_id_fkey;

ALTER TABLE bookings 
ADD CONSTRAINT bookings_resort_id_fkey 
FOREIGN KEY (resort_id) REFERENCES resorts(id) ON DELETE CASCADE;
```

---

## 📚 More Information

See [CONCURRENCY-TESTS.md](./CONCURRENCY-TESTS.md) for:
- Detailed test descriptions
- Advanced result analysis
- Database query examples
- Load testing configuration
- Best practices and patterns

---

## ✨ What's Being Tested

| Component | Scenario | Critical? |
|-----------|----------|-----------|
| Account Creation | 3 concurrent signups | 🔴 YES |
| Booking Capacity | 5 bookings, capacity 2 | 🔴 YES |
| Duplicate Prevention | Same booking 3x | 🟠 Important |
| Status Transitions | 3 concurrent updates | 🟡 Medium |
| Account Deletion | Recreate after delete | 🟡 Medium |

---

## 🎯 Next Steps

1. **All tests pass?** ✅ → Concurrency is safe
2. **Some tests fail?** ⚠️ → Review the fixes above
3. **Many tests fail?** ❌ → Check database schema and constraints
4. **Tests hang?** 🔄 → Look for lock contention

---

## 💡 Tips

- Run tests **after each major code change**
- Monitor production with similar load patterns
- Adjust `concurrent-load.test.js` for your expected user base
- Keep SQL tests in version control for regression detection
