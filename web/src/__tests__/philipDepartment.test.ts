import { describe, it, expect } from 'vitest';
import { departmentForTopic, routeActionsByTopic } from '@/lib/philip/department';

describe('departmentForTopic (Bench 2026-10-04: a financial question went to the broker)', () => {
  it('money matters go to the accountant', () => {
    for (const text of [
      "it's about my monthly amortization",
      'What are my finances like?',
      'I have a concern about my payment',
      'Can someone explain my statement of account?',
      'Do I have any refunds?',
      'how do I pay my down payment',
      'my quotation for Tierra Vista',
      'Can I use Pag-IBIG financing?',
      'magkano pa ang utang ko',
      'late na ang hulog ko',
      'I was charged a penalty',
    ]) {
      expect(departmentForTopic([text]), text).toBe('accountant');
    }
  });

  it('venues and events go to marketing', () => {
    for (const text of ['Can I book the clubhouse for a birthday party?', 'Do you have a function hall for events?', 'venue for our company event']) {
      expect(departmentForTopic([text]), text).toBe('marketing');
    }
  });

  it('property concerns go to the broker, matching the published passages (reservation fee, HOA dues -> broker)', () => {
    for (const text of ['I want to view a commercial unit', 'how much is the reservation fee?', 'what are the HOA dues?', 'Is Tierra Vista still available?']) {
      expect(departmentForTopic([text]), text).toBe('broker');
    }
  });

  it('naming the team is a topic ("I want to talk to a broker"), but money still outranks it', () => {
    expect(departmentForTopic(['I want to talk to a broker'])).toBe('broker');
    expect(departmentForTopic(['pakausap po sa ahente'])).toBe('broker');
    expect(departmentForTopic(['Can I speak to an accountant?'])).toBe('accountant');
    expect(departmentForTopic(['I want to talk to the marketing team'])).toBe('marketing');
    expect(departmentForTopic(['can a broker explain my amortization?'])).toBe('accountant');
  });

  it('no topic -> null (the caller asks what it is about)', () => {
    expect(departmentForTopic(['I want to talk to someone'])).toBeNull();
    expect(departmentForTopic(['yes', 'ok'])).toBeNull();
  });

  it('reads the most recent turn that names a topic: a bare "yes" inherits the question it answers', () => {
    expect(departmentForTopic(['yes', "it's about my monthly amortization", 'I need help with my account'])).toBe('accountant');
    expect(departmentForTopic(['yes please', 'Can I book the clubhouse for a party?'])).toBe('marketing');
  });

  it('money outranks a property name in the same sentence ("the amortization for Tierra Vista" is an accounting matter)', () => {
    expect(departmentForTopic(['what is the monthly amortization for Tierra Vista?'])).toBe('accountant');
  });
});

describe('routeActionsByTopic: code decides the team, never the model', () => {
  const escalate = (department?: string) => ({ type: 'client', name: 'escalate_inquiry', payload: { message: 'q', ...(department ? { department } : {}) } });

  it('overrides a model that sent an amortization question to the broker', () => {
    const [a] = routeActionsByTopic([escalate('broker')], ['yes', "it's about my monthly amortization"]);
    expect(a.payload?.department).toBe('accountant');
  });

  it("keeps the model's team when the conversation names no topic, and fills broker when it gave none", () => {
    expect(routeActionsByTopic([escalate('marketing')], ['I want to talk to someone'])[0].payload?.department).toBe('marketing');
    expect(routeActionsByTopic([escalate()], ['I want to talk to someone'])[0].payload?.department).toBe('broker');
  });

  it('a consultation booking takes the type of its team (web getDepartmentForType and Android map type -> team)', () => {
    const book = { type: 'client', name: 'schedule_appointment', payload: { type: 'Residential Consultation', noProperty: true } };
    expect(routeActionsByTopic([book], ['I want to talk to someone about my balance'])[0].payload?.type).toBe('Payment/Balance Consultation');
    expect(routeActionsByTopic([book], ['someone to help me book the clubhouse for an event'])[0].payload?.type).toBe('Venues & Events Consultation');
  });

  it('never retypes a property viewing', () => {
    const viewing = { type: 'client', name: 'schedule_appointment', payload: { type: 'Viewing', propertyName: 'Tierra Vista' } };
    expect(routeActionsByTopic([viewing], ['book a viewing of Tierra Vista, and how do I pay?'])[0].payload?.type).toBe('Viewing');
  });

  it('leaves every other action untouched', () => {
    const nav = { type: 'navigate', target: 'balance' };
    expect(routeActionsByTopic([nav], ['my balance'])[0]).toEqual(nav);
  });
});
