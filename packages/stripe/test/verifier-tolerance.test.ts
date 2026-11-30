import { describe, it, expect, vi } from 'vitest';
import type Stripe from 'stripe';
import { createStripeVerifier } from '../src/index.js';

function makeStripeStub() {
  const calls: unknown[][] = [];
  const stripe = {
    webhooks: {
      constructEventAsync: vi.fn(async (...args: unknown[]) => {
        calls.push(args);
        return {
          id: 'evt_1',
          object: 'event',
          type: 'customer.created',
          data: { object: { id: 'cus_1', object: 'customer' } },
        } as Stripe.Event;
      }),
    },
  } as unknown as Stripe;
  return { stripe, calls };
}

describe('createStripeVerifier constructEventAsync arguments', () => {
  it('calls constructEventAsync with three arguments when tolerance is omitted', async () => {
    const { stripe, calls } = makeStripeStub();
    const verifier = createStripeVerifier(stripe, 'whsec_test');
    await verifier('{}', { 'stripe-signature': 't=0,v1=sig' });

    expect(stripe.webhooks.constructEventAsync).toHaveBeenCalledOnce();
    expect(calls[0]).toHaveLength(3);
  });

  it('passes tolerance as the fourth argument when set', async () => {
    const { stripe, calls } = makeStripeStub();
    const verifier = createStripeVerifier(stripe, 'whsec_test', { tolerance: 10 });
    await verifier('{}', { 'stripe-signature': 't=0,v1=sig' });

    expect(calls[0]).toHaveLength(4);
    expect(calls[0][3]).toBe(10);
  });
});