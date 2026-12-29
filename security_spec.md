# Pomotask Firestore Security Specification

## 1. Core Data Invariants
1. **Master Gate Membership**: Every sub-resource under `/groups/{groupId}` (`tasks`, `subtasks`, `comments`, `attachments`, `messages`, `members`) verifies live membership in `/groups/{groupId}/members/{request.auth.uid}`. Removing a member immediately revokes all group access.
2. **PII Isolation**: User email addresses and notification preferences live exclusively in `/users/{userId}/private/{docId}` readable only by the owner or global admin. Public directory entries in `/userProfiles/{userId}` contain zero PII.
3. **RBAC Privilege Protection**: Global admin status is determined strictly by the trusted `/admins/{uid}` collection or verified bootstrapped admin email (`email_verified == true`). Non-admins cannot self-assign `appRole: 'admin'` or mutate `/admins`.
4. **Tiered Task Assignment Authority**: In group tasks, only global admins, group leaders (`role == 'leader'`), or the task's `creatorId` can reassign `assigneeId` or edit task core metadata. Assignees/members can only update execution progress (`status`, `completedPomodoros`, `completedAt`, counters, `googleEventId`).
5. **Terminal State Locking**: Once a task reaches `status == 'archived'`, no non-admin updates are permitted.
6. **Atomic Group Sync**: Creating a group membership requires atomic creation of `/users/{memberUid}/groupRefs/{groupId}` verified via `existsAfter()`.
7. **Temporal & Volumetric Integrity**: All `createdAt`/`updatedAt`/`completedAt` timestamps on write must equal `request.time`; every string and list is strictly size-bounded; all document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars).

## 2. The Dirty Dozen Adversarial Payloads
1. **Self-Admin Escalation**: Non-admin creates `/userProfiles/{uid}` with `appRole: 'admin'`. -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Member updates task with extra ghost key `isVerified: true`. -> `PERMISSION_DENIED`.
3. **Email Spoofing**: Unverified token (`email_verified: false`) matching admin email attempts read/write on `/admins`. -> `PERMISSION_DENIED`.
4. **PII Cross-Read**: User B attempts `get` on `/users/userA/private/settings`. -> `PERMISSION_DENIED`.
5. **Unauthorized Reassignment**: Regular group member (not creator, not leader, not admin) attempts to change `assigneeId` on a group task. -> `PERMISSION_DENIED`.
6. **Terminal State Tampering**: Regular member attempts to modify an `'archived'` task back to `'in_progress'`. -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Attacker writes document with 500-character or slash-injected ID. -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: User creates a task with backdated `createdAt` not equal to `request.time`. -> `PERMISSION_DENIED`.
9. **Orphaned Membership Write**: User creates `/groups/g1/members/u1` without atomically creating `/users/u1/groupRefs/g1`. -> `PERMISSION_DENIED`.
10. **Non-Member Group Task Scraping**: Non-member attempts `list` on `/groups/g1/tasks`. -> `PERMISSION_DENIED`.
11. **Direct Chat Intrusion**: User C attempts to read or post into `/directChats/uA_uB/messages`. -> `PERMISSION_DENIED`.
12. **Value Poisoning on Allowed Key**: Assignee updates allowed key `completedPomodoros` to a string `"999"` or negative number `-5`. -> `PERMISSION_DENIED`.
