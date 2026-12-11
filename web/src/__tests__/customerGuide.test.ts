import { describe, expect, it } from 'vitest';
import { CUSTOMER_FEATURE_GUIDES, customerGuideKnowledge, findCustomerFeature } from '@/lib/customerGuide';

describe('customer UI knowledge follows the platform without changing policy retrieval', () => {
  it('keeps IDs unique and each instruction tied to a real client destination', () => {
    expect(new Set(CUSTOMER_FEATURE_GUIDES.map(g => g.id)).size).toBe(CUSTOMER_FEATURE_GUIDES.length);
    const web = new Set(['profile', 'balance', 'documents', 'myProperties', 'appointments', 'inquiries', 'wishlist', 'properties', 'interiors', 'notifications', 'chat_history', 'image_search', 'home', 'reset-password']);
    const android = new Set(['menu', 'balance', 'documents', 'myProperties', 'appointments', 'inquiries', 'wishlist', 'properties', 'interiors', 'notifications', 'chat_history', 'image_search', 'dashboard', 'ar_viewer']);
    for (const guide of CUSTOMER_FEATURE_GUIDES) {
      expect(web.has(guide.web.target), guide.id).toBe(true);
      expect(android.has(guide.android.target), guide.id).toBe(true);
    }
  });

  it('injects Android controls for a phone question, without website menu instructions', () => {
    const knowledge = customerGuideKnowledge('How do I change my password?', 'android', [], 'menu');
    expect(knowledge).toContain('Change Password');
    expect(knowledge).toContain('Home');
    expect(knowledge).not.toContain('account menu beside');
    expect(customerGuideKnowledge('What is the price of Tierra Vista?', 'web', [], 'properties')).toBe('');
  });

  it('keeps a referring help question attached to the latest feature in the conversation', () => {
    const knowledge = customerGuideKnowledge('Where is that button?', 'web', [{ role: 'user', content: 'I want to use the loan calculator' }]);
    expect(knowledge).toContain('Loan Calculator');
    expect(knowledge).not.toContain('Android app');
  });

  it.each([
    ['Saan ang loan calculator?', 'loan-calculator'],
    ['Where can I change my password?', 'password-change'],
    ['How do I cancel a document request?', 'document-cancel'],
    ['Can I send you an image?', 'image-search'],
  ])('recognizes the UI request %s', (message, id) => {
    expect(findCustomerFeature(message)?.id).toBe(id);
  });
});
