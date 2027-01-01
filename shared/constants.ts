export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_MIN = 10 ** (ROOM_CODE_LENGTH - 1);
export const ROOM_CODE_MAX = 10 ** ROOM_CODE_LENGTH;
export const CHAT_MESSAGE_LENGTH = 200;
/** How long someone waits after their own nomination is over, so that others get a turn. */
export const NOMINATE_AGAIN_MS = 10_000;
/** Who sent a message when it was the moderator, who has no seat. */
export const MODERATOR_ID = 'moderator';
