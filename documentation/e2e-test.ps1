# End-to-end test of the running app (needs MySQL + app running and a FRESH database: npm run db:reset).
# Usage: .\documentation\e2e-test.ps1
$base = "http://localhost:3000"
$dir = Join-Path $env:TEMP "eventra-e2e"; New-Item -ItemType Directory -Force $dir | Out-Null
$mysql = "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe"
$env:MYSQL_PWD = (Get-Content C:\dev\eventra\.env | Where-Object { $_ -like 'DB_PASSWORD=*' }).Substring(12)
$script:pass = 0; $script:fail = 0
function Check($name, $cond) { if ($cond) { $script:pass++; "PASS  $name" } else { $script:fail++; "FAIL  $name" } }
function Sql($q) { (& $mysql -u root eventra_db -N -B -e $q 2>$null) -join "`n" }
function Jar($n) { $j = "$dir\e2e_$n.txt"; Remove-Item $j -ErrorAction SilentlyContinue; $j }
function Page($jar, $url) { (curl.exe -s -L -b $jar -c $jar "$base$url") -join "`n" }
function Status($jar, $url) { curl.exe -s -o NUL -w "%{http_code}" -b $jar -c $jar "$base$url" }
function Token($jar) { $b = Page $jar '/dashboard'; [regex]::Match($b, 'name="_csrf" value="([0-9a-f]+)"').Groups[1].Value }
function Login($jar, $email, $pw) {
  $t = [regex]::Match((Page $jar '/login'), 'name="_csrf" value="([0-9a-f]+)"').Groups[1].Value
  curl.exe -s -o NUL -b $jar -c $jar --data-urlencode "_csrf=$t" --data-urlencode "email=$email" --data-urlencode "password=$pw" "$base/login" | Out-Null
}
function Post($jar, $url, $fields) {
  $a = @('-s', '-L', '-b', $jar, '-c', $jar, '--data-urlencode', ("_csrf=" + (Token $jar)))
  foreach ($k in $fields.Keys) { $a += '--data-urlencode'; $a += "$k=$($fields[$k])" }
  $a += "$base$url"
  (curl.exe @a) -join "`n"
}
function PostStatus($jar, $url, $fields) {
  $a = @('-s', '-o', 'NUL', '-w', '%{http_code}', '-b', $jar, '-c', $jar, '--data-urlencode', ("_csrf=" + (Token $jar)))
  foreach ($k in $fields.Keys) { $a += '--data-urlencode'; $a += "$k=$($fields[$k])" }
  $a += "$base$url"
  curl.exe @a
}

$admin = Jar admin; $s1 = Jar s1; $s2 = Jar s2; $p1 = Jar p1; $p2 = Jar p2; $p3 = Jar p3; $p4 = Jar p4; $p5 = Jar p5
Login $admin 'admin@eventra.test' 'Admin@123'
Login $s1 'staff1@eventra.test' 'Staff@123'
Login $s2 'staff2@eventra.test' 'Staff@123'
Login $p1 'p01@eventra.test' 'Participant@123'
Login $p2 'p02@eventra.test' 'Participant@123'
Login $p3 'p03@eventra.test' 'Participant@123'
Login $p4 'p04@eventra.test' 'Participant@123'
Login $p5 'p15@eventra.test' 'Participant@123'

"=== RESERVATIONS ==="
$b = Post $s1 '/staff/reservations' @{ venueId = 2; start = '2025-01-01T09:00'; end = '2025-01-01T12:00'; purpose = 'past' }
Check "past start rejected" ($b -match 'must be in the future')
$b = Post $s1 '/staff/reservations' @{ venueId = 2; start = '2027-03-10T12:00'; end = '2027-03-10T09:00'; purpose = 'bad' }
Check "end before start rejected" ($b -match 'end time must be after')
$b = Post $s1 '/staff/reservations' @{ venueId = 2; start = '2027-03-10T09:00'; end = '2027-03-10T12:00'; purpose = 'E2E test event' }
Check "staff requests venue" ($b -match 'Reservation requested')
$resId = Sql "SELECT MAX(reservation_id) FROM reservations"
Check "reservation is pending" ((Sql "SELECT status FROM reservations WHERE reservation_id=$resId") -eq 'pending')
Check "participant blocked from staff page (403)" ((Status $p1 '/staff/reservations') -eq '403')
Check "staff blocked from admin review (403)" ((PostStatus $s1 "/admin/reservations/$resId/review" @{ decision = 'approve' }) -eq '403')
$b = Post $s2 '/staff/reservations' @{ venueId = 2; start = '2027-03-10T10:00'; end = '2027-03-10T11:00'; purpose = 'overlapping rival' }
$rival = Sql "SELECT MAX(reservation_id) FROM reservations"
$b = Post $admin "/admin/reservations/$resId/review" @{ decision = 'approve' }
Check "admin approves reservation" ($b -match 'Reservation approved')
$b = Post $admin "/admin/reservations/$rival/review" @{ decision = 'approve' }
Check "OVERLAP trigger blocks double booking" ($b -match 'already booked')
$b = Post $admin "/admin/reservations/$rival/review" @{ decision = 'reject' }
Check "admin rejects the rival" ($b -match 'Reservation rejected')
$b = Post $admin "/admin/reservations/$rival/review" @{ decision = 'approve' }
Check "cannot re-review a rejected reservation" ($b -match 'Only pending')

"=== EVENTS ==="
$ev = @{ reservationId = $resId; categoryId = 1; title = 'E2E Test Seminar'; description = 'Automated test'; capacity = 2; price = 100; deadline = '2027-03-09T09:00' }
$big = $ev.Clone(); $big.capacity = 500
Check "capacity above venue size rejected" ((Post $s1 '/manage/events' $big) -match 'cannot exceed the venue capacity')
$late = $ev.Clone(); $late.deadline = '2027-03-11T09:00'
Check "deadline after start rejected" ((Post $s1 '/manage/events' $late) -match 'before the event starts')
Check "staff2 cannot use staff1's reservation" ((Post $s2 '/manage/events' $ev) -match 'Choose one of your approved')
Check "staff1 creates draft event" ((Post $s1 '/manage/events' $ev) -match 'created as a draft')
$evId = Sql "SELECT MAX(event_id) FROM events"
Check "event is draft" ((Sql "SELECT status FROM events WHERE event_id=$evId") -eq 'draft')
Check "draft hidden from participant (404)" ((Status $p1 "/events/$evId") -eq '404')
Check "register to draft blocked" ((Post $p1 "/events/$evId/register" @{}) -match 'not open for registration')
Check "staff2 cannot edit staff1's event" ((Post $s2 "/manage/events/$evId" $ev) -match 'Event not found')
Check "staff1 publishes event" ((Post $s1 "/manage/events/$evId/status" @{ action = 'publish' }) -match 'Event published')
Check "complete before it ends is refused" ((Post $s1 "/manage/events/$evId/status" @{ action = 'complete' }) -match 'only be completed after it ends')

"=== REGISTRATION / WAITLIST / PAYMENT ==="
Check "p1 registers -> confirmed" ((Post $p1 "/events/$evId/register" @{}) -match 'seat is confirmed')
Check "p2 registers -> confirmed" ((Post $p2 "/events/$evId/register" @{}) -match 'seat is confirmed')
Check "p3 registers -> waitlisted (event full)" ((Post $p3 "/events/$evId/register" @{}) -match 'added to the waitlist')
Check "duplicate registration blocked" ((Post $p1 "/events/$evId/register" @{}) -match 'already registered')
Check "pending payment auto-created for p1" ((Sql "SELECT p.status FROM payments p JOIN registrations r USING(registration_id) WHERE r.event_id=$evId AND r.user_id=4") -eq 'pending')
Check "waitlisted p3 has no payment yet" ((Sql "SELECT COUNT(*) FROM payments p JOIN registrations r USING(registration_id) WHERE r.event_id=$evId AND r.user_id=6") -eq '0')
$reg1 = Sql "SELECT registration_id FROM registrations WHERE event_id=$evId AND user_id=4"
$reg3 = Sql "SELECT registration_id FROM registrations WHERE event_id=$evId AND user_id=6"
Check "p1 pays" ((Post $p1 "/participant/registrations/$reg1/pay" @{ method = 'gcash' }) -match 'Payment recorded')
Check "payment is paid via gcash" ((Sql "SELECT CONCAT(status,'/',method) FROM payments WHERE registration_id=$reg1") -eq 'paid/gcash')
Check "p4 cannot cancel p1's registration" ((Post $p4 "/participant/registrations/$reg1/cancel" @{}) -match 'Registration not found')
Check "p1 cancels (refund message)" ((Post $p1 "/participant/registrations/$reg1/cancel" @{}) -match 'payment was refunded')
Check "p1 payment refunded" ((Sql "SELECT status FROM payments WHERE registration_id=$reg1") -eq 'refunded')
Check "WAITLIST PROMOTION: p3 now confirmed" ((Sql "SELECT status FROM registrations WHERE registration_id=$reg3") -eq 'confirmed')
Check "promoted p3 got a pending payment" ((Sql "SELECT status FROM payments WHERE registration_id=$reg3") -eq 'pending')
Check "p1 can re-register after cancelling (waitlist now)" ((Post $p1 "/events/$evId/register" @{}) -match 'added to the waitlist')
Check "seat count never exceeds capacity" ((Sql "SELECT taken FROM v_event_details WHERE event_id=$evId") -eq '2')

"=== CHECK-IN ==="
$reg2 = Sql "SELECT registration_id FROM registrations WHERE event_id=$evId AND user_id=5"
Check "staff1 checks in p2" ((Post $s1 "/manage/registrations/$reg2/checkin" @{}) -match 'checked in')
Check "p2 is attended" ((Sql "SELECT status FROM registrations WHERE registration_id=$reg2") -eq 'attended')
Check "cannot check in a waitlisted person" ((Post $s1 "/manage/registrations/$(Sql "SELECT registration_id FROM registrations WHERE event_id=$evId AND user_id=4")/checkin" @{}) -match 'Only confirmed')
Check "staff2 cannot check in at staff1's event" ((Post $s2 "/manage/registrations/$reg2/checkin" @{}) -match 'Registration not found')
Check "attendees page lists people" ((Page $s1 "/manage/events/$evId/attendees") -match 'Participant|Juan|Maria')

"=== EDIT RULES ==="
$edit = $ev.Clone(); $edit.capacity = 1; $edit.title = 'E2E Test Seminar (edited)'
Check "capacity below seats taken refused" ((Post $s1 "/manage/events/$evId" $edit) -match 'cannot be lower than')
$edit.capacity = 2
Check "valid edit saved" ((Post $s1 "/manage/events/$evId" $edit) -match 'Event updated')
Check "price locked once people registered" ((Sql "SELECT price FROM events WHERE event_id=$evId") -eq '100.00')

"=== CANCEL EVENT ==="
Check "staff1 cancels event" ((Post $s1 "/manage/events/$evId/status" @{ action = 'cancel' }) -match 'Event cancelled')
Check "all registrations cancelled/attended only" ((Sql "SELECT COUNT(*) FROM registrations WHERE event_id=$evId AND status IN ('confirmed','waitlisted')") -eq '0')
Check "reservation freed (cancelled)" ((Sql "SELECT status FROM reservations WHERE reservation_id=$resId") -eq 'cancelled')
Check "no pending payments remain" ((Sql "SELECT COUNT(*) FROM payments p JOIN registrations r USING(registration_id) WHERE r.event_id=$evId AND p.status='pending'") -eq '0')
Check "cancelling twice is refused" ((Post $s1 "/manage/events/$evId/status" @{ action = 'cancel' }) -match 'already finished or cancelled|not possible')

"=== ADMIN MASTER DATA ==="
foreach ($p in '/admin/dashboard', '/admin/venues', '/admin/venues/new', '/admin/venues/1/edit', '/admin/categories', '/admin/users', '/admin/users/new', '/admin/reservations', '/admin/reservations?status=pending', '/admin/audit', '/admin/reports', '/manage/events', '/manage/events/new', '/events', '/events/1') {
  Check "admin GET $p = 200" ((Status $admin $p) -eq '200')
}
Check "admin creates venue" ((Post $admin '/admin/venues' @{ name = 'E2E Hall'; address = '1 Test St'; city = 'Pasig'; capacity = 50 }) -match 'Venue created')
Check "duplicate venue name rejected" ((Post $admin '/admin/venues' @{ name = 'E2E Hall'; address = 'x'; city = 'y'; capacity = 5 }) -match 'already exists')
Check "venue capacity 0 rejected" ((Post $admin '/admin/venues' @{ name = 'Zero'; address = 'x'; city = 'y'; capacity = 0 }) -match 'between 1')
$vid = Sql "SELECT venue_id FROM venues WHERE name='E2E Hall'"
Check "admin edits venue" ((Post $admin "/admin/venues/$vid" @{ name = 'E2E Hall'; address = '2 Test St'; city = 'Pasig'; capacity = 60 }) -match 'Venue updated')
Check "admin deactivates venue" ((Post $admin "/admin/venues/$vid/toggle" @{}) -match 'deactivated')
Check "admin adds category" ((Post $admin '/admin/categories' @{ name = 'E2E Cat'; description = 'tmp' }) -match 'Category added')
$cid = Sql "SELECT category_id FROM categories WHERE name='E2E Cat'"
Check "duplicate category rejected" ((Post $admin '/admin/categories' @{ name = 'E2E Cat'; description = '' }) -match 'already exists')
Check "admin deletes unused category" ((Post $admin "/admin/categories/$cid/delete" @{}) -match 'Category deleted')
Check "category in use cannot be deleted" ((Post $admin '/admin/categories/1/delete' @{}) -match 'in use')
Check "admin creates staff account" ((Post $admin '/admin/users' @{ roleName = 'staff'; firstName = 'E2E'; lastName = 'Staff'; email = 'e2e.staff@eventra.test'; phone = ''; password = 'Passw0rdE2E' }) -match 'account created')
Check "new staff can log in" ((Status (& { $j = Jar new; Login $j 'e2e.staff@eventra.test' 'Passw0rdE2E'; $j }) '/staff/dashboard') -eq '200')
Check "admin cannot deactivate self" ((Post $admin '/admin/users/1/toggle' @{}) -match 'cannot deactivate your own')
$newId = Sql "SELECT user_id FROM users WHERE email='e2e.staff@eventra.test'"
Check "admin deactivates user" ((Post $admin "/admin/users/$newId/toggle" @{}) -match 'deactivated')
$j = Jar dead; Login $j 'e2e.staff@eventra.test' 'Passw0rdE2E'
Check "deactivated user cannot log in" ((Status $j '/staff/dashboard') -ne '200')
Check "participant blocked from admin pages" ((Status $p1 '/admin/venues') -eq '403' -and (Status $p1 '/admin/reports') -eq '403' -and (Status $p1 '/admin/audit') -eq '403')
Check "staff blocked from admin pages" ((Status $s1 '/admin/users') -eq '403')

"=== AUDIT + REPORTS ==="
$audit = Page $admin '/admin/audit'
Check "audit log shows registration + reservation + event actions" (($audit -match 'registration_confirmed') -and ($audit -match 'reservation_approved') -and ($audit -match 'event_cancelled'))
Check "audit records WHO (staff name)" ($audit -match 'Marco Santos|Alyssa Reyes')
Check "refresh data mart" ((Post $admin '/admin/reports/refresh' @{}) -match 'Data mart refreshed')
$rep = Page $admin '/admin/reports'
Check "report lists the new test event" ($rep -match 'E2E Test Seminar')
Check "report totals match transactional data" ((Sql "SELECT COUNT(*) FROM fact_registrations") -eq (Sql "SELECT COUNT(*) FROM registrations"))

"=== CATALOGUE ==="
Check "participant browses events" ((Page $p1 '/events') -match 'Tech Summit 2026')
Check "search filters by title" ((Page $p1 '/events?q=Concert') -match 'Year-End Concert' -and -not ((Page $p1 '/events?q=Concert') -match 'Tech Summit'))
Check "event detail shows register button" ((Page $p5 '/events/1') -match 'Register now')
Check "full event shows waitlist button" ((Page $p5 '/events/3') -match 'Join the waitlist')
Check "my registrations page" ((Page $p1 '/participant/registrations') -match 'E2E Test Seminar')
Check "forged POST without CSRF is rejected" ((curl.exe -s -o NUL -w "%{http_code}" -b $p1 -c $p1 -X POST "$base/events/1/register") -eq '403')

"`nRESULT: $script:pass passed, $script:fail failed"
Remove-Item Env:MYSQL_PWD


