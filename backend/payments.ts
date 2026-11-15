import { db } from '@appdeploy/sdk';

export const VERIFICATION_MONTHLY_AMOUNT_NGN = 1000;
export const PAYMENTS_PAUSED = true;
const VERIFICATION_MIGRATION_KEY = 'verification_legacy_migration_v1';
const ZUNUO_VERIFICATION_GRANT_KEY = 'verification_zunuo_bright_grant_v1';
const STANLEY_VERIFICATION_GRANT_KEY = 'verification_stanley_nlem_grant_v1';
const ABEL_ALI_VERIFICATION_GRANT_KEY = 'verification_abel_ali_grant_v1';

export async function ensureVerificationMigration() {
  const { items: settings } = await db.list('app_settings', { limit: 50 });
  if (!settings.some(item => item.key === ZUNUO_VERIFICATION_GRANT_KEY)) {
    const { items: profiles } = await db.list('profiles', { limit: 500 });
    const matches = profiles.filter(profile => String(profile.display_name || '').trim().toLowerCase() === 'zunuo bright' && profile.user_id);
    const updates = matches.filter(profile => !profile.verified || profile.verification_source !== 'legacy').map(profile => ({ id: profile.id, record: { ...profile, verified: true, verification_source: 'legacy', verified_at: Date.now(), updated_at: Date.now() } }));
    if (updates.length) await db.update('profiles', updates);
    await db.add('app_settings', [{ key: ZUNUO_VERIFICATION_GRANT_KEY, created_at: Date.now() }]);
  }
  if (!settings.some(item => item.key === STANLEY_VERIFICATION_GRANT_KEY)) {
    const { items: profiles } = await db.list('profiles', { limit: 500 });
    const matches = profiles.filter(profile => String(profile.display_name || '').trim().toLowerCase() === 'stanley nlem' && profile.user_id);
    const updates = matches.filter(profile => !profile.verified || profile.verification_source !== 'legacy').map(profile => ({ id: profile.id, record: { ...profile, verified: true, verification_source: 'legacy', verified_at: Date.now(), updated_at: Date.now() } }));
    if (updates.length) await db.update('profiles', updates);
    await db.add('app_settings', [{ key: STANLEY_VERIFICATION_GRANT_KEY, created_at: Date.now() }]);
  }
  if (!settings.some(item => item.key === ABEL_ALI_VERIFICATION_GRANT_KEY)) {
    const { items: profiles } = await db.list('profiles', { limit: 500 });
    const matches = profiles.filter(profile => String(profile.display_name || '').trim().toLowerCase() === 'abel ali' && profile.user_id);
    const updates = matches.filter(profile => !profile.verified || profile.verification_source !== 'legacy').map(profile => ({ id: profile.id, record: { ...profile, verified: true, verification_source: 'legacy', verified_at: Date.now(), updated_at: Date.now() } }));
    if (updates.length) await db.update('profiles', updates);
    await db.add('app_settings', [{ key: ABEL_ALI_VERIFICATION_GRANT_KEY, created_at: Date.now() }]);
  }
  if (settings.some(item => item.key === VERIFICATION_MIGRATION_KEY)) return;
  const { items: profiles } = await db.list('profiles', { limit: 500 });
  const updates = profiles.filter(profile => profile.user_id && profile.verified === undefined).map(profile => ({ id: profile.id, record: { ...profile, verified: true, verification_source: 'legacy', verified_at: Date.now() } }));
  if (updates.length) await db.update('profiles', updates);
  await db.add('app_settings', [{ key: VERIFICATION_MIGRATION_KEY, created_at: Date.now() }]);
}

export async function latestProfile(userId: string) {
  const { items } = await db.list('profiles', { limit: 500 });
  return items.filter(item => String(item.user_id) === String(userId)).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0))[0];
}

async function paystack(path: string, method: string, body?: Record<string, unknown>) {
  const secret = String(process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secret) throw new Error('Paystack is not configured yet. Add the TrendEarn Paystack secret key.');
  const response = await fetch(`https://api.paystack.co${path}`, { method, headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const payload = await response.json() as any;
  if (!response.ok || payload?.status === false) throw new Error(String(payload?.message || 'Paystack request failed'));
  return payload;
}

export async function syncSubscriptionVerification(userId: string, email?: string) {
  await ensureVerificationMigration();
  const profile = await latestProfile(userId);
  if (!profile) return false;
  if (profile.verification_source === 'legacy') return Boolean(profile.verified);
  const secret = String(process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secret || !email || profile.verification_source !== 'subscription') return Boolean(profile.verified);
  try {
    const result = await paystack(`/customer/${encodeURIComponent(email)}`, 'GET');
    const subscriptions = Array.isArray(result?.data?.subscriptions) ? result.data.subscriptions : [];
    const active = subscriptions.some((item: any) => ['active', 'non-renewing', 'attention'].includes(String(item.status || '').toLowerCase()));
    if (active !== Boolean(profile.verified)) await db.update('profiles', [{ id: profile.id, record: { ...profile, verified: active, updated_at: Date.now() } }]);
    return active;
  } catch (err) {
    console.warn('Paystack subscription sync failed', err);
    return Boolean(profile.verified);
  }
}

export async function startVerificationCheckout(userId: string, email: string) {
  if (PAYMENTS_PAUSED) return { paymentPaused: true, monthlyAmountNgn: VERIFICATION_MONTHLY_AMOUNT_NGN };
  await ensureVerificationMigration();
  if (await syncSubscriptionVerification(userId, email)) return { alreadyVerified: true };
  const amount = VERIFICATION_MONTHLY_AMOUNT_NGN * 100;
  const plans = await paystack(`/plan?perPage=100&interval=monthly&amount=${amount}`, 'GET');
  let planCode = Array.isArray(plans?.data) ? String(plans.data.find((p: any) => Number(p.amount) === amount && String(p.interval) === 'monthly')?.plan_code || '') : '';
  if (!planCode) {
    const created = await paystack('/plan', 'POST', { name: 'TrendEarn Monthly Verification', amount, interval: 'monthly', currency: 'NGN', description: 'TrendEarn verified blue badge subscription' });
    planCode = String(created?.data?.plan_code || '');
  }
  if (!planCode) throw new Error('Could not create the monthly verification plan');
  const reference = `verification-${userId}-${Date.now()}`;
  const [id] = await db.add('payment_attempts', [{ reference, user_id: userId, type: 'verification', amount, created_at: Date.now(), status: 'pending' }]);
  if (!id) throw new Error('Could not create the payment record');
  const result = await paystack('/transaction/initialize', 'POST', { email, amount: String(amount), plan: planCode, reference, callback_url: `https://retrofriends-dydjl7.v2.appdeploy.ai/?payment=verification&reference=${encodeURIComponent(reference)}`, metadata: JSON.stringify({ type: 'verification', userId }) });
  return { authorizationUrl: result?.data?.authorization_url, reference, monthlyAmountNgn: VERIFICATION_MONTHLY_AMOUNT_NGN };
}

export async function confirmVerificationPayment(userId: string, reference: string) {
  if (PAYMENTS_PAUSED) throw new Error('Payments are temporarily paused while TrendEarn completes production setup.');
  const { items } = await db.list('payment_attempts', { limit: 500 });
  const attempt = items.find(item => String(item.reference) === reference && String(item.user_id) === String(userId) && item.type === 'verification');
  if (!attempt) throw new Error('Verification payment could not be found');
  if (attempt.status === 'success') return { verified: true };
  const result = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`, 'GET');
  const transaction = result?.data;
  if (String(transaction?.status) !== 'success' || Number(transaction?.amount || 0) !== Number(attempt.amount)) throw new Error('Payment has not been confirmed successfully');
  const profile = await latestProfile(userId);
  if (!profile) throw new Error('TrendEarn profile not found');
  await db.update('profiles', [{ id: profile.id, record: { ...profile, verified: true, verification_source: 'subscription', paystack_subscription_code: String(transaction?.subscription_code || ''), verified_at: Date.now(), updated_at: Date.now() } }]);
  await db.update('payment_attempts', [{ id: attempt.id, record: { ...attempt, status: 'success', completed_at: Date.now() } }]);
  return { verified: true };
}

export async function subscriptionManageLink(userId: string) {
  if (PAYMENTS_PAUSED) throw new Error('Payment management is temporarily paused.');
  const profile = await latestProfile(userId);
  const code = String(profile?.paystack_subscription_code || '').trim();
  if (!code) throw new Error('No active subscription was found');
  const result = await paystack(`/subscription/${encodeURIComponent(code)}/manage/link`, 'GET');
  return { link: result?.data?.link };
}

export async function startPromotionCheckout(userId: string, email: string, postId: string, amountNgn: number, days: number) {
  if (PAYMENTS_PAUSED) return { paymentPaused: true };
  const { items: posts } = await db.list('posts', { limit: 500 });
  const post = posts.find(item => String(item.id) === postId);
  if (!post) throw new Error('Post not found');
  if (String(post.user_id) !== String(userId)) throw new Error('You can only promote your own posts');
  if (!Number.isFinite(amountNgn) || amountNgn < 500) throw new Error('Promotion budget must be at least ₦500');
  const safeDays = Math.min(30, Math.max(1, Math.floor(days || 1)));
  const reference = `promotion-${userId}-${postId}-${Date.now()}`;
  const [id] = await db.add('payment_attempts', [{ reference, user_id: userId, post_id: postId, type: 'promotion', amount: Math.round(amountNgn * 100), days: safeDays, created_at: Date.now(), status: 'pending' }]);
  if (!id) throw new Error('Could not create the promotion payment record');
  const result = await paystack('/transaction/initialize', 'POST', { email, amount: String(Math.round(amountNgn * 100)), reference, callback_url: `https://retrofriends-dydjl7.v2.appdeploy.ai/?payment=promotion&reference=${encodeURIComponent(reference)}`, metadata: JSON.stringify({ type: 'promotion', userId, postId, days: safeDays }) });
  return { authorizationUrl: result?.data?.authorization_url, reference };
}

export async function confirmPromotionPayment(userId: string, reference: string) {
  if (PAYMENTS_PAUSED) throw new Error('Payments are temporarily paused while TrendEarn completes production setup.');
  const { items } = await db.list('payment_attempts', { limit: 500 });
  const attempt = items.find(item => String(item.reference) === reference && String(item.user_id) === String(userId) && item.type === 'promotion');
  if (!attempt) throw new Error('Promotion payment could not be found');
  if (attempt.status === 'success') return { promoted: true };
  const result = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`, 'GET');
  const transaction = result?.data;
  if (String(transaction?.status) !== 'success' || Number(transaction?.amount || 0) !== Number(attempt.amount)) throw new Error('Promotion payment has not been confirmed successfully');
  const { items: posts } = await db.list('posts', { limit: 500 });
  const post = posts.find(item => String(item.id) === String(attempt.post_id));
  if (!post || String(post.user_id) !== String(userId)) throw new Error('Post not found');
  const promotedUntil = Date.now() + Number(attempt.days || 1) * 24 * 60 * 60 * 1000;
  await db.update('posts', [{ id: post.id, record: { ...post, promotion_status: 'active', promotion_budget: Number(attempt.amount || 0) / 100, promotion_days: Number(attempt.days || 1), promoted_until: promotedUntil } }]);
  await db.update('payment_attempts', [{ id: attempt.id, record: { ...attempt, status: 'success', completed_at: Date.now() } }]);
  return { promoted: true, promotedUntil };
}
