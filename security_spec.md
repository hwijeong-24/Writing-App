# Wriary Firestore Security Specification

## 1. Data Invariants
1. Every `UserProfile` at `/users/{userId}` belongs strictly to the authenticated user whose `request.auth.uid == userId`, with `currentLevel` constrained to integers `1..3` and immutable `uid` and `createdAt`.
2. Every `DiaryRecord` at `/diaries/{diaryId}` belongs strictly to the authenticated student (`incoming().userId == request.auth.uid`) and cannot be created on behalf of another UID.
3. Saved `DiaryRecord` documents are immutable once created (`allow update, delete: if false;`) — neither students nor the teacher can edit or delete saved records.
4. Students can only `get` or `list` their own `DiaryRecord` documents (`resource.data.userId == request.auth.uid`).
5. Only the verified teacher account (`request.auth.token.email == 'dailylifehj@gmail.com' && request.auth.token.email_verified == true`) can read (`get` / `list`) all students' `DiaryRecord` documents.
6. No unverified email accounts (`email_verified != true`) can read teacher-level data or write records.
7. All string fields enforce `.size()` upper bounds and regex guards on IDs (`^[a-zA-Z0-9_\\-]+$`) and dates (`^[0-9]{4}-[0-9]{2}-[0-9]{2}$`).

## 2. "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unauthenticated read**: `get(/diaries/rec1)` with `auth == null`.
2. **Cross-student read**: Student A reads Student B's `/diaries/recB`.
3. **Blanket list query by student**: Student A runs `list(/diaries)` without `where('userId', '==', studentA.uid)`.
4. **Teacher email spoofing (unverified)**: User with `email: 'dailylifehj@gmail.com', email_verified: false` lists `/diaries`.
5. **Identity spoofing on create**: Student A creates `/diaries/rec1` with `userId: 'studentB'`.
6. **Ghost field / shadow field injection**: Student A creates `/diaries/rec1` with extra field `isTeacherApproved: true`.
7. **ID poisoning**: Student A creates `/diaries/../../bad` or a 200-char document ID.
8. **Level out of bounds**: Student A creates `/users/{uid}` with `currentLevel: 99`.
9. **Client timestamp forgery**: Student A creates `/diaries/rec1` with `createdAt` set to a past date instead of `request.time`.
10. **PII leak on `/users`**: Student A reads `/users/studentB` or lists `/users`.
11. **Record tampering / update**: Student A or Teacher attempts `update(/diaries/rec1)` to alter `finalDiary` or `hintsUsed`.
12. **Oversized payload ("Denial of Wallet")**: Student A creates `/diaries/rec1` with `firstDraft` > 3000 characters.
