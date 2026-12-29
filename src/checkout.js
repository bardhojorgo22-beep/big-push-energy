import { charge, refund } from './payments.js';

const TRIES = 3;

// The bank's line drops now and then. Try again, but never charge twice for the same order.
async function chargeWithRetry(card, total, orderId) {
  for (let i = 1; ; i++) {
    try {
      return await charge(card, total, { idempotencyKey: orderId });
    } catch (error) {
      if (!error.temporary || i === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * i));
    }
  }
}

export async function checkout(cart, card) {
  const total = cart.items.reduce((sum, item) => sum + item.price * item.count, 0);
  const receipt = await chargeWithRetry(card, total, cart.orderId);
  return { paid: total, receipt, cancel: () => refund(receipt) };
}
