# Real-World Concurrency Scenarios

This document describes real-world race conditions and concurrent scenarios that the test suite validates.

## Scenario 1: Overbooking During Peak Hours

**Real-world situation**: Booking API goes viral on social media. 100 people try to book the last 2 spots in a resort simultaneously.

### What Happens Without Protection ❌

```timeline
T=0ms   │ User1: "Get capacity..." → 2 spots available
T=0ms   │ User2: "Get capacity..." → 2 spots available  
T=0ms   │ User3: "Get capacity..." → 2 spots available
        │ ...100 users getting same capacity info...
T=5ms   │ User1: "Book 1 spot"      → SUCCESS (1 left)
T=5ms   │ User2: "Book 1 spot"      → SUCCESS (1 left)
T=5ms   │ User3: "Book 1 spot"      → SUCCESS ⚠️ OVERBOOKED!
T=5ms   │ User4-100: All succeed    → 97 MORE OVERBOOKINGS!
        └────────────────────────────
Result: 100 people booked 2 spots = 98 overbookings
```

### With Proper Concurrency Control ✅

```timeline
T=0ms   │ User1: "Book 1 spot"      
T=0ms   │ User2: "Book 1 spot"
T=0ms   │ User3: "Book 1 spot"
        │ Database locks resort record
T=1ms   │ User1 acquires lock → Check capacity (2) → Book → Commit
        │                      └─ Capacity now 1
T=2ms   │ User2 acquires lock → Check capacity (1) → Book → Commit
        │                      └─ Capacity now 0
T=3ms   │ User3 acquires lock → Check capacity (0) → REJECT
T=3ms   │ User4-100: All rejected → Appropriate error message
        └────────────────────────────
Result: 2 bookings succeed, 98 get "fully booked" error
```

**Test that validates this**: `concurrent-operations.test.sql` - Test 3 & 4

---

## Scenario 2: Account Recreation Attack/Race Condition

**Real-world situation**: User deletes account, immediately tries to recreate it. Or attacker tries to register multiple accounts with same email simultaneously.

### What Happens Without Protection ❌

```
AttackSim: 3 concurrent registration attempts, same email
├─ Request 1: "register admin@resort.com"
│  └─ Check: Email exists? NO
│  └─ Create account ✓
├─ Request 2: "register admin@resort.com" (arrives same time)
│  └─ Check: Email exists? NO (not yet synced)
│  └─ Create account ✓ ⚠️ DUPLICATE!
└─ Request 3: "register admin@resort.com" (arrives same time)
   └─ Check: Email exists? NO (not yet synced)
   └─ Create account ✓ ⚠️ DUPLICATE!

Result: 3 accounts with same email
Consequence: User logs in with account #2, but profile settings 
            show up from account #3, booking history is scattered
```

### With Proper Concurrency Control ✅

```
AttackSim: 3 concurrent registration attempts, same email
├─ Request 1: Try to create "admin@resort.com"
│  └─ Database UNIQUE constraint enforced
│  └─ Account created ✓
├─ Request 2: Try to create "admin@resort.com"
│  └─ UNIQUE constraint violation
│  └─ Error: "Email already exists"
└─ Request 3: Try to create "admin@resort.com"
   └─ UNIQUE constraint violation
   └─ Error: "Email already exists"

Result: 1 account created, 2 rejections with clear error
Consequence: Only 1 account exists, user gets immediate feedback
```

**Test that validates this**: `concurrent-operations.test.ts` - Test 1

---

## Scenario 3: Status Update Race Condition

**Real-world situation**: Admin approves a booking while user cancels it simultaneously.

### What Happens Without Protection ❌

```timeline
Booking #12345: Current Status = "Pending"

T=0ms   │ Admin: "Update status to Approved"
T=0ms   │ User: "Cancel booking"
        │
T=5ms   │ Admin read booking (status=Pending)
T=5ms   │ User read booking (status=Pending)
        │
T=10ms  │ Admin write (status=Approved)
T=11ms  │ User write (status=Cancelled) ← OVERWRITES admin's change!
        │
T=12ms  │ Database: Booking status = Cancelled
        │          But admin sees "Approved" in their UI
        │
Result: Inconsistent state between database and UI
        Resort manager thinks booking approved, but it's cancelled
```

### With Optimistic Locking ✅

```timeline
Booking #12345: Current Status = "Pending", Version = 1

T=0ms   │ Admin: "Update status to Approved, version 1"
T=0ms   │ User: "Cancel booking, version 1"
        │
T=5ms   │ Admin read booking (status=Pending, version=1)
T=5ms   │ User read booking (status=Pending, version=1)
        │
T=10ms  │ Admin write: 
        │   UPDATE bookings 
        │   SET status='Approved', version=2 
        │   WHERE id=12345 AND version=1 ✓ SUCCESS
        │
T=11ms  │ User write:
        │   UPDATE bookings 
        │   SET status='Cancelled', version=2 
        │   WHERE id=12345 AND version=1 ✗ FAILS
        │   (version is now 2, not 1)
        │
        │ User sees: "Booking was modified by someone else, refresh to see"
        │
Result: Atomic, consistent state. User gets feedback about conflict
```

**Test that validates this**: `concurrent-operations.test.sql` - Test 7

---

## Scenario 4: Double-Charging Bug

**Real-world situation**: Payment processing during concurrent booking + approval transitions.

### What Happens Without Protection ❌

```
Booking Timeline:
T=0s:  User creates booking → charge_pending = true, amount_charged = 0
T=1s:  Booking created with status='Pending'

T=5s:  Admin approves booking          User checks status
       └─ Set status='Approved'        └─ Sees 'Pending', clicks "Pay Now"
       └─ Charge customer $500         └─ POST /payment endpoint
       └─ payment_processed = true

T=5.1s: Payment request arrives, sees:
        - status = 'Pending' (not yet updated in cache)
        - payment_processed = false (stale read)
        └─ Charges customer AGAIN! $500 ⚠️ DOUBLE CHARGE!

Result: Customer charged $1000 instead of $500
        Support nightmare, payment disputes, refunds
```

### With Proper Transaction Isolation ✅

```
Booking Timeline:
T=0s:  User creates booking → status = 'Pending'

T=5s:  Admin approves booking          User checks status
       └─ BEGIN TRANSACTION             └─ Sees 'Pending', clicks "Pay Now"
       └─ Set status='Approved'         └─ POST /payment endpoint
       └─ Charge customer $500          └─ Waits for server response...
       └─ payment_processed = true
       └─ COMMIT

T=5.1s: Payment request arrives, reads status:
        └─ Database read shows 'Approved'
        └─ Transaction isolation prevents read of stale data
        └─ Check: Is payment_processed already true?
        └─ YES, so reject with "Already paid" ✓

Result: Customer charged $500 exactly once
        System prevents duplicate payment automatically
```

**Prevention requires**:
- Database transactions at the booking level
- Idempotent payment operations
- Idempotency keys for payment requests

---

## Scenario 5: Ghost Read / Lost Update

**Real-world situation**: Guide availability calendar + concurrent booking assignment

### What Happens Without Protection ❌

```
Guide "Maria" availability: [Dec 10, Dec 11, Dec 12]

T=0s:  Admin1: "Assign Maria to Dec 10 booking"
T=0s:  Admin2: "Remove Maria from Dec 11 (she's busy)"
T=0s:  Admin3: "View Maria's assignments"

T=10ms: Admin1 reads Maria's availability
        └─ available_dates = [Dec 10, Dec 11, Dec 12]
        └─ Marks Dec 10 as assigned
        
T=15ms: Admin2 reads Maria's availability
        └─ available_dates = [Dec 10, Dec 11, Dec 12]
        └─ Removes Dec 11
        
T=20ms: Admin1 writes changes
        └─ available_dates = [Dec 11, Dec 12] ← LOST Dec 10 assignment!
        
T=25ms: Admin2 writes changes
        └─ available_dates = [Dec 10, Dec 12] ← LOST Dec 11 removal!

Result: Inconsistent state. Admin3 sees different data each time
        Maria might get double-booked on Dec 10
```

### With Proper Versioning ✅

```
Guide "Maria" availability: [Dec 10, Dec 11, Dec 12], version=1

T=0s:  Admin1: "Assign Maria to Dec 10"
       └─ Read version=1, available=[Dec 10, Dec 11, Dec 12]
       
T=0s:  Admin2: "Remove Maria from Dec 11"
       └─ Read version=1, available=[Dec 10, Dec 11, Dec 12]

T=20ms: Admin1 writes:
        UPDATE guides 
        SET available=[Dec 11, Dec 12], version=2 
        WHERE id=maria AND version=1 ✓ SUCCESS
        └─ version incremented to 2
        
T=25ms: Admin2 writes:
        UPDATE guides 
        SET available=[Dec 10, Dec 12], version=2 
        WHERE id=maria AND version=1 ✗ FAILS
        └─ Version is 2, not 1 (Admin1 already updated)
        └─ Admin2 gets: "Conflict: Please refresh and try again"

Admin2 refreshes: sees available=[Dec 11, Dec 12]
Admin2 retries: removes Dec 11 from [Dec 11, Dec 12] = [Dec 12]
Final result: available=[Dec 12] ✓ Both operations reflected
```

---

## Scenario 6: Cascade Delete Race Condition

**Real-world situation**: Resort owner deletes resort while booking approval is in progress.

### What Happens Without Protection ❌

```
Resort #1 has 5 pending bookings

T=0s:  Owner: "Delete resort"
       └─ Sends DELETE /resorts/1
       
T=0s:  Admin: "Approve booking for resort #1"
       └─ Sends PATCH /bookings/b1 {status: approved}

T=5ms: Booking approval process reads resort_id=1
       └─ Resort not found in cache (might be deleted)
       └─ Foreign key constraint violated ✗
       └─ ERROR: "Invalid resort"
       
T=10ms: Resort deletion completes
        └─ Bookings table has broken foreign keys
        └─ OR: Bookings orphaned without cascade delete
        └─ Database inconsistency

Result: Corrupted state, support tickets, manual cleanup needed
```

### With Proper CASCADE DELETE ✅

```
Resort #1 has 5 pending bookings

T=0s:  Owner: "Delete resort"
       └─ Sends DELETE /resorts/1
       └─ Database has: ON DELETE CASCADE
       
T=0s:  Admin: "Approve booking for resort #1"
       └─ Sends PATCH /bookings/b1 {status: approved}

T=5ms: DELETE acquires lock on resort #1
       └─ Cascades to delete all bookings for resort #1
       └─ b1, b2, b3, b4, b5 all deleted
       
T=10ms: Booking approval finds booking b1
        └─ Record already deleted by cascade
        └─ Returns: 404 Not Found
        └─ Admin sees clear error: "Booking no longer exists"

Result: Consistent state maintained automatically
        No orphaned records
```

**Test that validates this**: `concurrent-operations.test.sql` - Test 6

---

## Scenario 7: Account Role Escalation Race Condition

**Real-world situation**: Support staff creates barangay admin role while user creation is in progress.

### What Happens Without Protection ❌

```
User account creation for "john@example.com"

T=0s:  User: "Register as guide"
       └─ POST /auth/signup {email, password}
       
T=0s:  Admin: "Make john@example.com a barangay admin"
       └─ POST /admin/assign-role {user_email, role: barangay_admin}

T=10ms: User account created, auth.user_id = "uuid-123"
        
T=15ms: Admin role assignment reads user by email
        └─ Finds user "john@example.com", id="uuid-123"
        └─ But John's guide profile not created yet
        └─ Role assigned but profile inconsistent
        
T=20ms: Guide profile creation happens
        └─ Guide role created separately
        └─ Now John is both guide AND barangay_admin
        
Result: User has unexpected permissions
        John can review attractions for his barangay
        But also approve his own guide application ⚠️
```

### With Proper Transaction Ordering ✅

```
User account creation for "john@example.com"

Standard flow:
1. User registers → auth account created
2. System creates default guide profile
3. All in same transaction
4. Admin role assignment happens AFTER (separate transaction)

Role assignment:
1. BEGIN TRANSACTION
2. Lock user record
3. Check: Is user initialized? (guide profile exists?)
4. If NO: Error "User not ready for role assignment"
5. If YES: Assign role
6. COMMIT

Result: Clear separation of concerns
        No permission escalation possible
        Atomic user creation
```

---

## Key Takeaways

| Scenario | Root Cause | Protection | Test |
|----------|-----------|-----------|------|
| Overbooking | Race in capacity check | Pessimistic lock (FOR UPDATE) | Test 1 |
| Duplicate accounts | Race in uniqueness check | UNIQUE constraint + 1st-write-wins | Test 1 |
| Lost updates | Concurrent overwrites | Optimistic locking (version/ETag) | Test 7 |
| Double-charge | Stale read of payment status | Transaction isolation | Test 2 |
| Ghost reads | Concurrent deletes | ON DELETE CASCADE + FK constraint | Test 6 |
| Role escalation | Race in role assignment | Atomic transactions, locking | Test 5 |

---

## Prevention Checklist

✅ **Database Level**
- [ ] Unique constraints on critical fields (email, etc)
- [ ] Foreign key constraints with ON DELETE CASCADE
- [ ] Check constraints for capacity/limits
- [ ] Transactions for multi-step operations

✅ **Application Level**
- [ ] Optimistic locking (version fields)
- [ ] Idempotency keys for payments
- [ ] Proper error handling for conflicts
- [ ] Retry logic with exponential backoff

✅ **Testing**
- [ ] Concurrency tests with 5+ simultaneous operations
- [ ] Load tests with 50+ virtual users
- [ ] Edge case testing (deletion during update)
- [ ] Regression tests after each deployment

---

## Learning Resources

1. **Race Conditions**: Understand the common patterns
2. **ACID Properties**: Atomicity, Consistency, Isolation, Durability
3. **Locking Strategies**: Pessimistic vs Optimistic
4. **Transaction Isolation Levels**: Read Uncommitted → Serializable
5. **Distributed Systems**: CAP theorem, eventual consistency

