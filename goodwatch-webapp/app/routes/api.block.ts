import { communityAction } from "~/server/community/action.server"
import { block, unblock } from "~/server/community/block.server"
export const action = communityAction((user, handle, on) => (on ? block : unblock)(user.id, handle))
