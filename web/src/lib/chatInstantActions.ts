import { createDocumentRequest } from '@/lib/documentRequests';
import { DOCUMENT_REQUEST_TYPES, type DocumentRequestType } from '@/lib/documentRequestTypes';
import { markAllNotificationsRead } from '@/lib/notifications';
import { removeFromWishlist, saveToWishlist } from '@/lib/wishlist';
import { INSTANT_ACTION_NAMES, type ChatAction, type InstantActionName } from '@/types/actions';
import type { User } from '@/types/user';

export function isInstantAction(action: ChatAction): action is ChatAction & { type: 'client'; name: InstantActionName } {
  return action.type === 'client' && (INSTANT_ACTION_NAMES as readonly string[]).includes(action.name);
}

/**
 * Carries out an action Philip's code offered, after the customer confirmed it, with the same helpers
 * the pages use, and returns the sentence to show. It stays on the page the customer is on.
 */
export async function runInstantAction(action: ChatAction & { type: 'client'; name: InstantActionName }, user: User): Promise<string> {
  const text = (key: string) => {
    const value = action.payload?.[key];
    return typeof value === 'string' ? value : '';
  };
  try {
    switch (action.name) {
      case 'save_property':
        await saveToWishlist(user.id, text('propertyId'));
        return `Saved ${text('propertyName')} to your Saved Properties.`;
      case 'unsave_property':
        await removeFromWishlist(user.id, text('propertyId'));
        return `Removed ${text('propertyName')} from your Saved Properties.`;
      case 'request_document': {
        const documentType = text('documentType');
        if (!(DOCUMENT_REQUEST_TYPES as readonly string[]).includes(documentType)) throw new Error(`Unknown document type: ${documentType}`);
        await createDocumentRequest({ customerId: user.id, customerName: user.name, customerEmail: user.email, documentType: documentType as DocumentRequestType });
        return `Your request for a copy of your ${documentType} is sent to our accounting team. You can follow it on My Documents.`;
      }
      case 'mark_notifications_read':
        await markAllNotificationsRead(user.id);
        return 'All your notifications are marked as read.';
    }
  } catch (error) {
    console.error('Philip action failed', action.name, error);
    return "Sorry, I couldn't do that just now. Please try again.";
  }
}
