// ── POST /functions/v1/stripe-webhook ────────────────────────────────────
// Supabase Edge Function: handles Stripe webhook events to keep the
// subscriptions table in sync with Stripe's billing lifecycle.
//
// ENV VARS (set in Supabase Dashboard → Edge Functions → Secrets):
//   STRIPE_SECRET_KEY       — sk_live_... or sk_test_...
//   STRIPE_WEBHOOK_SECRET   — whsec_... from Stripe Dashboard → Webhooks
//
// Stripe events handled:
//   - customer.subscription.created
//   - customer.subscription.updated
//   - customer.subscription.deleted
//   - invoice.payment_succeeded
//   - invoice.payment_failed

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@13?target=deno';

serve(async (req: Request) => {
  // Webhook endpoint — no CORS needed (Stripe server-to-server)
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
    apiVersion: '2023-10-16',
  });

  const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')!;
  const body = await req.text();
  const sig = req.headers.get('stripe-signature');

  if (!sig) {
    return new Response('Missing stripe-signature header', { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err) {
    console.error('Webhook signature verification failed:', err);
    return new Response(`Webhook Error: ${err.message}`, { status: 400 });
  }

  // Service role client for database writes
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  const now = new Date().toISOString();

  try {
    switch (event.type) {
      // ── Subscription created or updated ─────────────────────────────
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        const userId = subscription.metadata?.supabase_user_id;

        if (!userId) {
          console.warn('No supabase_user_id in subscription metadata:', subscription.id);
          break;
        }

        // Map Stripe status to our status enum
        const status = mapStripeStatus(subscription.status);

        const { error } = await supabase
          .from('subscriptions')
          .update({
            stripe_subscription_id: subscription.id,
            stripe_customer_id: subscription.customer as string,
            status,
            current_period_starts_at: new Date(subscription.current_period_start * 1000).toISOString(),
            current_period_ends_at: new Date(subscription.current_period_end * 1000).toISOString(),
            cancel_at_period_end: subscription.cancel_at_period_end,
            // Clear trial_ends_at once active
            trial_ends_at: subscription.trial_end
              ? new Date(subscription.trial_end * 1000).toISOString()
              : null,
            updated_at: now,
          })
          .eq('user_id', userId);

        if (error) {
          console.error('Failed to update subscription:', error);
        } else {
          console.log(`Updated subscription for user ${userId}: ${status}`);
        }
        break;
      }

      // ── Subscription deleted (canceled and period ended) ────────────
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const userId = subscription.metadata?.supabase_user_id;

        if (!userId) {
          console.warn('No supabase_user_id in subscription metadata:', subscription.id);
          break;
        }

        const { error } = await supabase
          .from('subscriptions')
          .update({
            status: 'expired',
            cancel_at_period_end: false,
            updated_at: now,
          })
          .eq('user_id', userId);

        if (error) {
          console.error('Failed to expire subscription:', error);
        } else {
          console.log(`Expired subscription for user ${userId}`);
        }
        break;
      }

      // ── Payment succeeded → ensure status is active ─────────────────
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        const subscriptionId = invoice.subscription as string;

        if (!subscriptionId) break;

        // Look up user by stripe_subscription_id
        const { data: sub } = await supabase
          .from('subscriptions')
          .select('user_id')
          .eq('stripe_subscription_id', subscriptionId)
          .single();

        if (sub) {
          await supabase
            .from('subscriptions')
            .update({ status: 'active', updated_at: now })
            .eq('user_id', sub.user_id);

          console.log(`Payment succeeded for user ${sub.user_id}`);
        }
        break;
      }

      // ── Payment failed → mark as past_due ───────────────────────────
      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const subscriptionId = invoice.subscription as string;

        if (!subscriptionId) break;

        const { data: sub } = await supabase
          .from('subscriptions')
          .select('user_id')
          .eq('stripe_subscription_id', subscriptionId)
          .single();

        if (sub) {
          await supabase
            .from('subscriptions')
            .update({ status: 'past_due', updated_at: now })
            .eq('user_id', sub.user_id);

          console.log(`Payment failed for user ${sub.user_id}, marked as past_due`);
        }
        break;
      }

      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Webhook handler error:', err);
    return new Response(JSON.stringify({ error: 'Webhook handler failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

// ── Helpers ─────────────────────────────────────────────────────────────

function mapStripeStatus(stripeStatus: string): string {
  switch (stripeStatus) {
    case 'trialing':    return 'trialing';
    case 'active':      return 'active';
    case 'past_due':    return 'past_due';
    case 'canceled':    return 'canceled';
    case 'unpaid':      return 'unpaid';
    case 'incomplete':  return 'past_due';   // Treat incomplete as past_due
    case 'incomplete_expired': return 'expired';
    default:            return 'expired';
  }
}
