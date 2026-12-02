'use strict';

const SCENARIOS = [
  {
    id: 'checkout-db-pool',
    label: 'Checkout database pool exhaustion',
    expectedHypothesis: 'db-pool',
    input: {
      title: 'Checkout failures after release 4.8.2',
      service: 'checkout-api',
      environment: 'production',
      impact: 'Customers cannot complete payment checkout in two regions.',
      logs: [
        '09:41:02 INFO service=checkout-api deployment release 4.8.2 rollout started',
        '09:43:18 WARN service=checkout-api database connection pool waiters rising latency=1840ms',
        '09:44:01 ERROR service=checkout-api status=503 database connection pool exhausted timeout latency=5200ms',
        '09:44:07 ERROR service=payment-api status=502 checkout request timeout latency=6100ms',
        '09:44:19 ERROR service=checkout-api postgres pool exhausted, active=100 waiting=87',
        '09:45:02 WARN service=checkout-api retry volume increasing for payment checkout',
        '09:45:31 ERROR service=checkout-api status=503 database timeout latency=7400ms'
      ].join('\n')
    }
  },
  {
    id: 'auth-refresh-storm',
    label: 'Authentication refresh storm',
    expectedHypothesis: 'auth-storm',
    input: {
      title: 'Login failures and token throttling',
      service: 'identity-api',
      environment: 'production',
      impact: 'Mobile users are repeatedly signed out and cannot login.',
      logs: [
        '14:02:11 INFO service=mobile-gateway auth token refresh volume normal',
        '14:03:44 WARN service=identity-api oauth token refresh rate rising',
        '14:04:02 ERROR service=identity-api status=429 rate limit exceeded for token refresh',
        '14:04:09 ERROR service=mobile-gateway login failed unauthorized session expired',
        '14:04:21 ERROR service=identity-api auth token endpoint throttled latency=3900ms',
        '14:05:03 WARN service=mobile-gateway client version 9.4 retrying token refresh without backoff'
      ].join('\n')
    }
  },
  {
    id: 'queue-backlog',
    label: 'Queue backlog and poison messages',
    expectedHypothesis: 'queue-lag',
    input: {
      title: 'Order fulfillment queue backlog',
      service: 'fulfillment-worker',
      environment: 'production',
      impact: 'Order confirmation emails and fulfillment jobs are delayed.',
      logs: [
        '11:10:05 INFO service=fulfillment-worker queue consumer lag 1200 messages',
        '11:12:40 WARN service=fulfillment-worker kafka consumer lag rising, oldest message 18m',
        '11:13:02 ERROR service=fulfillment-worker queue message failed repeatedly, sending to dlq',
        '11:13:31 ERROR service=fulfillment-worker consumer timeout while processing backlog',
        '11:14:10 WARN service=order-api queue backlog affecting fulfillment workflow',
        '11:15:00 ERROR service=fulfillment-worker dead letter queue growth accelerating'
      ].join('\n')
    }
  },
  {
    id: 'payment-webhooks',
    label: 'Payment webhook retry surge',
    expectedHypothesis: 'payment-retry',
    input: {
      title: 'Payment webhook retries and billing delays',
      service: 'billing-api',
      environment: 'production',
      impact: 'Invoices remain pending after successful card payment.',
      logs: [
        '16:20:01 INFO service=billing-api payment webhook received',
        '16:20:44 WARN service=billing-api webhook handler latency=2800ms database load rising',
        '16:21:03 ERROR service=billing-api status=503 payment webhook timeout',
        '16:21:20 ERROR service=billing-api invoice update failed database timeout',
        '16:21:44 WARN service=payment-worker webhook retry volume increasing',
        '16:22:05 ERROR service=billing-api checkout payment state pending after webhook retry'
      ].join('\n')
    }
  }
];

module.exports = { SCENARIOS };
