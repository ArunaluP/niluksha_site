import { lockActivityLog } from "@/features/activity/lock";

/** POST /api/activity/lock — locks the Activity Log again (sent when the page is left or reloaded). */
export async function POST() {
  await lockActivityLog();
  return new Response(null, { status: 204 });
}
