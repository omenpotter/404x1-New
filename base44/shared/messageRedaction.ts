// What a deleted chat message keeps.
//
// Message rows are publicly readable (Message.jsonc: read null), so a flag alone does not delete anything: the text, the
// image link and the quoted text stay readable by anyone who queries the entity directly. Every path that deletes a message
// therefore writes these fields together with `is_deleted: true`, and the quotes other messages hold of it are blanked too.
// `message` is a required string in the schema, so it becomes '' rather than null.
//
// tools/redact-deleted-messages.mjs applies the same fields to rows deleted before this existed; keep the two in step
// (a test checks they match).

export const DELETED_MESSAGE_FIELDS = Object.freeze({
  message: '',
  image_url: null,
  has_image: false,
  reply_to_message: null,
});

/** The update that deletes a message: the deletion flag, who deleted it and the blanked content, in one write. */
export function redactDeletedMessage(deletedBy: string): Record<string, unknown> {
  return { is_deleted: true, deleted_by: deletedBy, ...DELETED_MESSAGE_FIELDS };
}

/**
 * Blank the quoted text other messages hold of a deleted message. A reply stores its own copy of the text it answered, so
 * deleting the original alone would leave that copy readable. Best effort: the deletion itself has already been applied.
 */
export async function redactQuotesOf(entities: any, messageId: string): Promise<void> {
  if (!messageId) return;
  try {
    await entities.Message.updateMany({ reply_to_message_id: messageId }, { $set: { reply_to_message: null } });
  } catch (e) {
    console.error('quote redaction failed', messageId, (e as Error)?.message);
  }
}
