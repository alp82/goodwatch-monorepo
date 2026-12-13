import { communityAction } from "~/server/community/action.server"
import { follow, unfollow } from "~/server/community/follow.server"
export const action = communityAction((user, handle, on) => (on ? follow : unfollow)(user, handle))
