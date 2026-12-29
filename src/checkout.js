import { charge } from './payments.js';

export async function checkout(cart, card) {
  const total = cart.items.reduce((sum, item) => sum + item.price * item.count, 0);
  await charge(card, total);
  return { paid: total };
}
