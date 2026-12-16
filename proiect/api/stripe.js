import Stripe from 'stripe';
import { verifySupabaseUser } from './_auth.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await verifySupabaseUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Autentificare necesară.' });
  }

  const { action, priceId, subscriptionId } = req.body || {};

  try {
    if (action === 'create_subscription') {
      if (!priceId) {
        return res.status(400).json({ error: 'Lipsește priceId.' });
      }

      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { userId: user.id }
      });

      const subscription = await stripe.subscriptions.create({
        customer: customer.id,
        items: [{ price: priceId }],
        payment_behavior: 'default_incomplete',
        payment_settings: { save_default_payment_method: 'on_subscription' },
        expand: ['latest_invoice.payment_intent']
      });

      const clientSecret = subscription.latest_invoice?.payment_intent?.client_secret;
      if (!clientSecret) {
        return res.status(500).json({ error: 'Nu s-a putut genera PaymentIntent.' });
      }

      return res.status(200).json({
        subscriptionId: subscription.id,
        clientSecret,
        customerId: customer.id
      });
    }

    if (action === 'cancel_subscription') {
      if (!subscriptionId) {
        return res.status(400).json({ error: 'Lipsește subscriptionId.' });
      }

      const sub = await stripe.subscriptions.retrieve(subscriptionId);
      const customer = await stripe.customers.retrieve(sub.customer);
      if (customer?.metadata?.userId !== user.id) {
        return res.status(403).json({ error: 'Acces interzis la acest abonament.' });
      }

      await stripe.subscriptions.cancel(subscriptionId);
      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ error: 'Acțiune invalidă.' });
  } catch (e) {
    console.error('Stripe error:', e);
    return res.status(500).json({ error: e.message });
  }
}
