// Server-only: delete attendees for good (setup/17 LAB.REMOVE_ATTENDEE), then their Fast-forward task copies.
// Those tasks (RUN_CATCHUP_TASK_<USER>, lib/catchup.ts) belong to HOL_ADMIN, this app, not the procedure's role.
import { callVariant } from "@/lib/lab-mode"
import { querySnowflake } from "@/lib/snowflake"
import { userKey } from "@/lib/lab-scope"

/** user: one attendee's user name, or "*" for every attendee */
export async function removeAttendee(user: string): Promise<any> {
  const result = await callVariant("CALL BANKING_HOL.LAB.REMOVE_ATTENDEE(?)", [user])
  for (const u of (result?.removed ?? []) as string[]) {
    await querySnowflake(`DROP TASK IF EXISTS BANKING_HOL.LAB.RUN_CATCHUP_TASK_${userKey(u)}`).catch(() => {})
  }
  return result
}
