import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { router, json, error, requireAuth, db, ai, storage, notifications } from '@appdeploy/sdk';
import { notifySubscribers, realtimeSubscriptionRoutes } from './realtime-subscribers';
import { VERIFICATION_MONTHLY_AMOUNT_NGN, PAYMENTS_PAUSED, ensureVerificationMigration, latestProfile, syncSubscriptionVerification, startVerificationCheckout, confirmVerificationPayment, subscriptionManageLink, startPromotionCheckout, confirmPromotionPayment } from './payments';

type CommentRecord = { post_id: string; user_id: string; parent_id?: string; author: string; text: string; created_at: number; verified?: boolean; image_url?: string; image_path?: string; image_mime_type?: string };
type VisitorRecord = { user_id: string; last_seen: number; visit_count: number };
type ProfileBody = { display_name?: string; bio?: string; country?: string; language?: string; sex?: string; age_visibility?: 'private' | 'show_age' | 'show_birth_month'; photo?: { data: string; mimeType: string } };
type ManualAccount = { email: string; password_hash: string; salt: string; display_name: string; country?: string; language?: string; sex?: string; birth_date?: string; age_visibility?: 'private' | 'show_age' | 'show_birth_month'; terms_version?: string; created_at: number; user_id: string };
type ManualSession = { user_id: string; email: string; display_name: string; token_hash: string; created_at: number; expires_at: number };

function hashPassword(password: string, salt: string) {
  return scryptSync(password, salt, 64).toString('hex');
}

function makePasswordRecord(password: string) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: hashPassword(password, salt) };
}

function parseCookies(cookieHeader?: string) {
  const cookies: Record<string, string> = {};
  for (const part of String(cookieHeader || '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key) cookies[key] = decodeURIComponent(rest.join('='));
  }
  return cookies;
}

function sessionTokenHash(token: string) {
  return scryptSync(token, 'retrofriends-session-salt', 32).toString('hex');
}

function manualUser(session: ManualSession) {
  return { userId: session.user_id, email: session.email, name: session.display_name, scope: 'openid email profile' };
}

function isPlaceholderDisplayName(value: unknown) {
  const normalized = String(value || '').trim().toLowerCase();
  return !normalized || normalized === 'trendearn user' || normalized === 'trendearn member' || normalized === 'retrofriend' || normalized === 'your profile';
}

function preferredDisplayName(candidate: unknown, fallback = 'TrendEarn User') {
  const value = String(candidate || '').trim().slice(0, 80);
  return isPlaceholderDisplayName(value) ? fallback : value;
}

function calculateAge(birthDate: unknown) {
  const value = String(birthDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const birth = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(birth.getTime()) || birth.toISOString().slice(0, 10) !== value) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const month = now.getUTCMonth() - birth.getUTCMonth();
  if (month < 0 || (month === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age >= 0 && age <= 130 ? age : null;
}

function publicBirthFields(profile: any) {
  const visibility = profile?.age_visibility === 'show_age' || profile?.age_visibility === 'show_birth_month' ? profile.age_visibility : 'private';
  const age = calculateAge(profile?.birth_date);
  const birthDate = String(profile?.birth_date || '');
  const birthMonth = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? new Date(`${birthDate}T00:00:00Z`).toLocaleString('en', { month: 'long', timeZone: 'UTC' }) : '';
  return { age: visibility === 'show_age' && age !== null ? age : undefined, birth_month: visibility === 'show_birth_month' ? birthMonth || undefined : undefined };
}

function requireAppAuth() {
  return async ctx => {
    const platformMiddleware = requireAuth();
    const platformResult = await platformMiddleware(ctx);
    if (ctx.user) return platformResult;
    const cookies = parseCookies(ctx.event?.headers?.cookie || ctx.event?.headers?.Cookie);
    const token = cookies.rf_session;
    if (!token) return error('Sign in required', 401);
    const { items } = await db.list<ManualSession>('manual_sessions', { limit: 500 });
    const session = items.find(item => item.token_hash === sessionTokenHash(token) && Number(item.expires_at || 0) > Date.now());
    if (!session) return error('Your session has expired. Please sign in again.', 401);
    ctx.user = manualUser(session);
    return undefined;
  };
}

type OwnerNotificationRecord = {
  user_id: string;
  kind: string;
  title: string;
  body: string;
  created_at: number;
  unread: boolean;
};

async function notifyOwnerNewUser(userId: string, displayName: string) {
  try {
    const { items: settings } = await db.list('app_settings', { limit: 10 });
    const owner = settings.find(item => typeof item.owner_user_id === 'string');
    if (!owner || !owner.owner_user_id || String(owner.owner_user_id) === String(userId)) return;
    const title = 'New user signed up';
    const body = `${displayName || 'A new member'} just joined TrendEarn.`;
    const [notificationId] = await db.add('owner_notifications', [{ user_id: userId, kind: 'new_user_signup', title, body, created_at: Date.now(), unread: true }]);
    if (!notificationId) return;
    await notifications.send({
      userIds: [String(owner.owner_user_id)],
      notification: { title, body },
      data: { kind: 'new_user_signup', userId: String(userId), notificationId: String(notificationId) },
    }).catch(() => undefined);
  } catch {
    // Signup/profile creation must still succeed if an owner alert cannot be recorded.
  }
}

export const handler = router({
  'GET /api/_healthcheck': [async () => json({ message: 'Success' })],
  'POST /api/manual-signup': [async ctx => {
    const body = (ctx.body || {}) as { email?: string; password?: string; display_name?: string; country?: string; language?: string; sex?: string; birth_date?: string; age_visibility?: 'private' | 'show_age' | 'show_birth_month'; terms_accepted?: boolean };
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const displayName = String(body.display_name || '').trim().slice(0, 80);
    const country = String(body.country || '').trim().slice(0, 80);
    const language = String(body.language || '').trim().slice(0, 80);
    const sex = String(body.sex || '').trim().slice(0, 40);
    const birthDate = String(body.birth_date || '').trim();
    const ageVisibility = body.age_visibility === 'show_age' || body.age_visibility === 'show_birth_month' ? body.age_visibility : 'private';
    const age = calculateAge(birthDate);
    if (!body.terms_accepted) return error('You must accept the TrendEarn Terms and Community Guidelines before creating an account.', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return error('Enter a valid email address', 400);
    if (password.length < 8) return error('Password must be at least 8 characters', 400);
    if (!displayName) return error('Enter your name', 400);
    if (!country) return error('Choose your country', 400);
    if (!language) return error('Choose your language', 400);
    if (!sex) return error('Choose your sex', 400);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || age === null) return error('Enter a valid date of birth', 400);
    if (age < 18) return error('TrendEarn is for adults aged 18 and over', 400);
    const { items } = await db.list<ManualAccount>('manual_accounts', { limit: 500 });
    if (items.some(item => String(item.email).toLowerCase() === email)) return error('An account with that email already exists', 409);
    const userId = `manual_${randomBytes(12).toString('hex')}`;
    const { salt, hash } = makePasswordRecord(password);
    const [accountId] = await db.add('manual_accounts', [{ user_id: userId, email, password_hash: hash, salt, display_name: displayName, country, language, sex, birth_date: birthDate, age_visibility: ageVisibility, terms_version: '2026-09-19', created_at: Date.now() }]);
    if (!accountId) return error('Could not create your account', 500);
    const token = randomBytes(32).toString('hex');
    const [sessionId] = await db.add('manual_sessions', [{ user_id: userId, email, display_name: displayName, token_hash: sessionTokenHash(token), created_at: Date.now(), expires_at: Date.now() + 30 * 24 * 60 * 60 * 1000 }]);
    if (!sessionId) return error('Account created but sign-in could not be started', 500);
    await ensureVerificationMigration();
    const [profileId] = await db.add('profiles', [{ user_id: userId, display_name: displayName, country, language, sex, birth_date: birthDate, age_visibility: ageVisibility, photo_url: '', photo_path: '', created_at: Date.now(), updated_at: Date.now(), verified: false, verification_source: 'subscription' }]);
    if (!profileId) return error('Account created but profile could not be created', 500);
    await notifyOwnerNewUser(userId, displayName);
    const response = json({ user: { id: userId, userId, email, name: displayName } });
    response.headers['Set-Cookie'] = `rf_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`;
    return response;
  }],
  'POST /api/manual-login': [async ctx => {
    const body = (ctx.body || {}) as { email?: string; password?: string };
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const { items } = await db.list<ManualAccount>('manual_accounts', { limit: 500 });
    const account = items.find(item => String(item.email).toLowerCase() === email);
    if (!account) return error('Incorrect email or password', 401);
    const accountAge = calculateAge(account.birth_date);
    if (accountAge === null) return error('We could not verify this account’s age. TrendEarn requires a valid date of birth confirming you are 18 or older. Please contact TrendEarn support if you believe this is an error.', 403);
    if (accountAge < 18) return error('TrendEarn is for adults aged 18 and over. This account cannot sign in.', 403);
    const supplied = Buffer.from(hashPassword(password, String(account.salt)), 'hex');
    const stored = Buffer.from(String(account.password_hash), 'hex');
    if (supplied.length !== stored.length || !timingSafeEqual(supplied, stored)) return error('Incorrect email or password', 401);
    const token = randomBytes(32).toString('hex');
    const [sessionId] = await db.add('manual_sessions', [{ user_id: account.user_id, email: account.email, display_name: account.display_name, token_hash: sessionTokenHash(token), created_at: Date.now(), expires_at: Date.now() + 30 * 24 * 60 * 60 * 1000 }]);
    if (!sessionId) return error('Could not start your session', 500);
    const response = json({ user: { id: account.user_id, userId: account.user_id, email: account.email, name: account.display_name } });
    response.headers['Set-Cookie'] = `rf_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`;
    return response;
  }],
  'GET /api/manual-session': [async ctx => {
    const cookies = parseCookies(ctx.event?.headers?.cookie || ctx.event?.headers?.Cookie);
    const token = cookies.rf_session;
    if (!token) return json({ user: null });
    const { items } = await db.list<ManualSession>('manual_sessions', { limit: 500 });
    const session = items.find(item => item.token_hash === sessionTokenHash(token) && Number(item.expires_at || 0) > Date.now());
    if (!session) return json({ user: null });
    return json({ user: { id: session.user_id, userId: session.user_id, email: session.email, name: session.display_name } });
  }],
  'POST /api/manual-logout': [async ctx => {
    const cookies = parseCookies(ctx.event?.headers?.cookie || ctx.event?.headers?.Cookie);
    const token = cookies.rf_session;
    if (token) {
      const { items } = await db.list<ManualSession>('manual_sessions', { limit: 500 });
      const session = items.find(item => item.token_hash === sessionTokenHash(token));
      if (session) await db.delete('manual_sessions', [session.id]);
    }
    const response = json({ signedOut: true });
    response.headers['Set-Cookie'] = 'rf_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
    return response;
  }],
  ...realtimeSubscriptionRoutes,
  'GET /api/profile': [requireAppAuth(), async ctx => { await ensureVerificationMigration(); const { items } = await db.list('profiles', { limit: 500 }); let mine = items.filter(item => String(item.user_id) === String(ctx.user!.userId)).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0)).find(item => typeof item.photo_url === 'string' && item.photo_url) || items.filter(item => String(item.user_id) === String(ctx.user!.userId)).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0))[0]; if (mine && isPlaceholderDisplayName(mine.display_name) && !isPlaceholderDisplayName(ctx.user!.name)) { const repairedName = preferredDisplayName(ctx.user!.name); const updated = await db.update('profiles', [{ id: mine.id, record: { ...mine, display_name: repairedName, updated_at: Date.now() } }]); if (updated[0]) mine = { ...mine, display_name: repairedName, updated_at: Date.now() }; } if (!mine) { const displayName = String(ctx.user!.name || 'TrendEarn User').trim() || 'TrendEarn User'; const [id] = await db.add('profiles', [{ user_id: ctx.user!.userId, display_name: displayName, photo_url: '', photo_path: '', created_at: Date.now(), updated_at: Date.now(), verified: false, verification_source: 'subscription' }]); if (!id) return error('Could not create your TrendEarn profile', 500); mine = { id, user_id: ctx.user!.userId, display_name: displayName, photo_url: '', photo_path: '', updated_at: Date.now() }; await notifyOwnerNewUser(ctx.user!.userId, displayName); } const { items: follows } = await db.list('follows', { limit: 500 }); const followers = follows.filter(item => String(item.following_id) === String(ctx.user!.userId)).length; const following = follows.filter(item => String(item.follower_id) === String(ctx.user!.userId)).length; if (mine.photo_path) { const [{ url }] = await storage.url([String(mine.photo_path)]); return json({ ...mine, photo_url: url, followers, following }); } const verified = await syncSubscriptionVerification(ctx.user!.userId, ctx.user!.email); return json({ ...mine, followers, following, verified, ...publicBirthFields(mine) }); }],
  'POST /api/visits': [requireAppAuth(), async ctx => {
    const userId = ctx.user!.userId;
    const { items: settings } = await db.list('app_settings', { limit: 10 });
    const owner = settings.find(item => typeof item.owner_user_id === 'string');
    if (!owner) return error('Owner account is not configured. Contact the app owner.', 503);
    const { items: visitors } = await db.list<VisitorRecord>('app_visitors', { limit: 500 });
    const mine = visitors.find(item => item.user_id === userId);
    if (mine) {
      const ok = await db.update('app_visitors', [{ id: mine.id, record: { user_id: userId, last_seen: Date.now(), visit_count: Number(mine.visit_count || 0) + 1 } }]);
      if (!ok[0]) return error('Could not record visit', 500);
    } else {
      const [id] = await db.add('app_visitors', [{ user_id: userId, last_seen: Date.now(), visit_count: 1 }]);
      if (!id) return error('Could not record visit', 500);
    }
    return json({ recorded: true });
  }],
  'GET /api/owner/status': [requireAppAuth(), async ctx => {
    const { items: settings } = await db.list('app_settings', { limit: 10 });
    const owner = settings.find(item => typeof item.owner_user_id === 'string');
    return json({ isOwner: Boolean(owner && owner.owner_user_id === ctx.user!.userId) });
  }],
  'GET /api/owner/visitor-stats': [requireAppAuth(), async ctx => {
    const { items: settings } = await db.list('app_settings', { limit: 10 });
    const owner = settings.find(item => typeof item.owner_user_id === 'string');
    if (!owner || owner.owner_user_id !== ctx.user!.userId) return error('Not authorized', 403);
    const { items: visitors } = await db.list<VisitorRecord>('app_visitors', { limit: 500 });
    return json({ uniqueMembers: visitors.length, totalVisits: visitors.reduce((sum, item) => sum + Number(item.visit_count || 0), 0) });
  }],
  'GET /api/owner/notifications': [requireAppAuth(), async ctx => {
    const { items: settings } = await db.list('app_settings', { limit: 10 });
    const owner = settings.find(item => typeof item.owner_user_id === 'string');
    if (!owner || String(owner.owner_user_id) !== String(ctx.user!.userId)) return error('Not authorized', 403);
    const { items } = await db.list<OwnerNotificationRecord>('owner_notifications', { limit: 100 });
    return json({ notifications: items.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0)).slice(0, 50) });
  }],
  'POST /api/owner/notifications/read': [requireAppAuth(), async ctx => {
    const { items: settings } = await db.list('app_settings', { limit: 10 });
    const owner = settings.find(item => typeof item.owner_user_id === 'string');
    if (!owner || String(owner.owner_user_id) !== String(ctx.user!.userId)) return error('Not authorized', 403);
    const { items } = await db.list<OwnerNotificationRecord>('owner_notifications', { limit: 100 });
    const unread = items.filter(item => item.unread);
    if (unread.length) await db.update('owner_notifications', unread.map(item => ({ id: item.id, record: { ...item, unread: false, read_at: Date.now() } })));
    return json({ read: unread.length });
  }],
  'GET /api/profiles': [async () => { const { items } = await db.list('profiles', { limit: 500 }); const { items: follows } = await db.list('follows', { limit: 500 }); const latest = new Map<string, any>(); for (const item of items) { if (!item.user_id) continue; const prior = latest.get(String(item.user_id)); if (!prior || Number(item.updated_at || 0) > Number(prior.updated_at || 0)) latest.set(String(item.user_id), item); } const profiles = []; for (const item of latest.values()) { let photoUrl = String(item.photo_url || ''); if (item.photo_path) { try { const [{ url }] = await storage.url([String(item.photo_path)]); photoUrl = url; } catch { /* keep stored URL */ } } const userId = String(item.user_id); const followers = follows.filter(follow => String(follow.following_id) === userId).length; const following = follows.filter(follow => String(follow.follower_id) === userId).length; profiles.push({ id: item.id, user_id: userId, display_name: String(item.display_name || 'TrendEarn User'), photo_url: photoUrl, bio: String(item.bio || ''), country: String(item.country || ''), language: String(item.language || ''), sex: String(item.sex || ''), followers, following, verified: Boolean(item.verified), ...publicBirthFields(item) }); } return json({ profiles }); }],
  'GET /api/profiles/by-name': [async ctx => { const name = String(ctx.query.name || '').trim(); if (!name) return error('Profile name is required', 400); const normalized = name.toLowerCase().replace(/\s+/g, ' '); const { items } = await db.list('profiles', { limit: 500 }); const matches = items.filter(item => String(item.display_name || '').trim().toLowerCase().replace(/\s+/g, ' ') === normalized).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0)); const profile = matches[0]; if (!profile?.user_id) return error('Profile not found', 404); const { items: follows } = await db.list('follows', { limit: 500 }); const userId = String(profile.user_id); let photoUrl = String(profile.photo_url || ''); if (profile.photo_path) { try { photoUrl = (await storage.url([String(profile.photo_path)]))[0]?.url || photoUrl; } catch { /* keep stored URL */ } } return json({ profile: { id: profile.id, user_id: userId, display_name: String(profile.display_name || 'TrendEarn User'), photo_url: photoUrl, bio: String(profile.bio || ''), country: String(profile.country || ''), language: String(profile.language || ''), sex: String(profile.sex || ''), followers: follows.filter(follow => String(follow.following_id) === userId).length, following: follows.filter(follow => String(follow.follower_id) === userId).length, verified: Boolean(profile.verified), ...publicBirthFields(profile) } }); }],
  'GET /api/profiles/:userId': [async ctx => { const requestedUserId = String(ctx.params.userId || '').trim(); if (!requestedUserId) return error('Profile not found', 404); const { items } = await db.list('profiles', { limit: 500 }); const { items: accounts } = await db.list<ManualAccount>('manual_accounts', { limit: 500 }); const { items: postItems } = await db.list('posts', { limit: 500 }); const matches = items.filter(item => String(item.user_id) === requestedUserId).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0)); const profile = matches.find(item => typeof item.photo_url === 'string' && item.photo_url) || matches[0]; const account = accounts.find(item => String(item.user_id) === requestedUserId); const postName = postItems.filter(post => String(post.user_id) === requestedUserId).sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0)).map(post => String(post.author || '').trim()).find(author => !isPlaceholderDisplayName(author)); const resolvedName = isPlaceholderDisplayName(profile?.display_name) ? preferredDisplayName(account?.display_name, preferredDisplayName(postName)) : String(profile?.display_name || 'TrendEarn User'); if (!profile) { const displayName = 'TrendEarn User'; const [id] = await db.add('profiles', [{ user_id: requestedUserId, display_name: displayName, photo_url: '', photo_path: '', updated_at: Date.now() }]); if (!id) return error('Profile not found', 404); return json({ profile: { id, user_id: requestedUserId, display_name: displayName, photo_url: '', bio: '', followers: 0, following: 0 }, posts: [] }); } let photoUrl = String(profile.photo_url || ''); if (profile.photo_path) { try { const [{ url }] = await storage.url([String(profile.photo_path)]); photoUrl = url; } catch { /* keep stored URL */ } } const { items: posts } = await db.list('posts', { limit: 500 }); const { items: follows } = await db.list('follows', { limit: 500 }); const followers = follows.filter(follow => String(follow.following_id) === requestedUserId).length; const following = follows.filter(follow => String(follow.follower_id) === requestedUserId).length; const profilePosts = posts.filter(post => String(post.user_id) === requestedUserId).sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0)); const resolvedPosts = []; for (const post of profilePosts) { let imageUrl = typeof post.image_url === 'string' ? post.image_url : ''; let videoUrl = typeof post.video_url === 'string' ? post.video_url : ''; try { if (post.image_path) imageUrl = (await storage.url([String(post.image_path)]))[0]?.url || imageUrl; if (post.video_path) videoUrl = (await storage.url([String(post.video_path)]))[0]?.url || videoUrl; } catch { /* keep stored URLs */ } resolvedPosts.push({ id: post.id, user_id: String(post.user_id), text: String(post.text || ''), author: String(post.author || ''), kind: post.kind, image_url: imageUrl || undefined, video_url: videoUrl || undefined, image_path: typeof post.image_path === 'string' ? post.image_path : undefined, video_path: typeof post.video_path === 'string' ? post.video_path : undefined, image_mime_type: typeof post.image_mime_type === 'string' ? post.image_mime_type : undefined, video_mime_type: typeof post.video_mime_type === 'string' ? post.video_mime_type : undefined, avatar_url: typeof post.avatar_url === 'string' ? post.avatar_url : undefined, likes: Number(post.likes || 0), shares: Number(post.shares || 0), views: Number(post.views || 0) }); } return json({ profile: { id: profile.id, user_id: requestedUserId, display_name: resolvedName, photo_url: photoUrl, bio: String(profile.bio || ''), country: String(profile.country || ''), language: String(profile.language || ''), sex: String(profile.sex || ''), followers, following, verified: Boolean(profile.verified), ...publicBirthFields(profile) }, posts: resolvedPosts }); }],
  'GET /api/verification/status': [requireAppAuth(), async ctx => { await ensureVerificationMigration(); const profile = await latestProfile(ctx.user!.userId); const verified = await syncSubscriptionVerification(ctx.user!.userId, ctx.user!.email); return json({ verified, legacy: profile?.verification_source === 'legacy', subscribed: profile?.verification_source === 'subscription' && verified, monthlyAmountNgn: VERIFICATION_MONTHLY_AMOUNT_NGN, paymentPaused: PAYMENTS_PAUSED }); }],
  'POST /api/verification/checkout': [requireAppAuth(), async ctx => { if (PAYMENTS_PAUSED) return json({ paymentPaused: true, monthlyAmountNgn: VERIFICATION_MONTHLY_AMOUNT_NGN }); try { if (!ctx.user!.email) return error('A verified email address is required for the verification subscription.', 400); return json(await startVerificationCheckout(ctx.user!.userId, ctx.user!.email)); } catch (err) { return error(err instanceof Error ? err.message : 'Verification payment could not be started', 502); } }],
  'POST /api/verification/verify': [requireAppAuth(), async ctx => { try { const reference = String(((ctx.body || {}) as { reference?: string }).reference || '').trim(); return json(await confirmVerificationPayment(ctx.user!.userId, reference)); } catch (err) { return error(err instanceof Error ? err.message : 'Could not verify the payment', 502); } }],
  'POST /api/verification/manage': [requireAppAuth(), async ctx => { try { return json(await subscriptionManageLink(ctx.user!.userId)); } catch (err) { return error(err instanceof Error ? err.message : 'Subscription management is unavailable', 502); } }],
  'POST /api/promotions/checkout': [requireAppAuth(), async ctx => { if (PAYMENTS_PAUSED) return json({ paymentPaused: true }); try { const body = (ctx.body || {}) as { postId?: string; amountNgn?: number; days?: number }; if (!ctx.user!.email) return error('A verified email address is required for payment.', 400); return json(await startPromotionCheckout(ctx.user!.userId, ctx.user!.email, String(body.postId || ''), Number(body.amountNgn || 0), Number(body.days || 1))); } catch (err) { return error(err instanceof Error ? err.message : 'Promotion payment could not be started', 502); } }],
  'POST /api/promotions/verify': [requireAppAuth(), async ctx => { try { const reference = String(((ctx.body || {}) as { reference?: string }).reference || '').trim(); return json(await confirmPromotionPayment(ctx.user!.userId, reference)); } catch (err) { return error(err instanceof Error ? err.message : 'Could not verify the promotion payment', 502); } }],
  'GET /api/stories': [async () => {
    const { items } = await db.list('posts', { limit: 500 });
    const { items: profiles } = await db.list('profiles', { limit: 500 });
    const profileMap = new Map(profiles.map(p => [String(p.user_id), p]));
    const stories = items.filter(item => item.kind === 'Story' && Number(item.expires_at || 0) > Date.now()).sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0)).map(item => ({ ...item, avatar_url: item.avatar_url || profileMap.get(String(item.user_id))?.photo_url || '' }));
    return json({ stories });
  }],
  'GET /api/posts/:id/media': [async ctx => { const postId = String(ctx.params.id || ''); const { items } = await db.list('posts', { limit: 500 }); const post = items.find(item => String(item.id) === postId); if (!post) return error('Post not found', 404); let imageUrl = String(post.image_url || ''); let videoUrl = String(post.video_url || ''); try { if (post.image_path) imageUrl = (await storage.url([String(post.image_path)]))[0]?.url || imageUrl; if (post.video_path) videoUrl = (await storage.url([String(post.video_path)]))[0]?.url || videoUrl; } catch { return error('Could not refresh this media link. Please try again.', 502); } return json({ image_url: imageUrl || undefined, video_url: videoUrl || undefined }); }],
  'GET /api/posts': [async () => {
    const { items } = await db.list('posts', { limit: 500 });
    const { items: commentItems } = await db.list<CommentRecord>('comments', { limit: 500 });
    const { items: profileItems } = await db.list('profiles', { limit: 500 });
    const counts = new Map<string, number>();
    for (const comment of commentItems) counts.set(String(comment.post_id), (counts.get(String(comment.post_id)) || 0) + 1);
    const profilesByUser = new Map<string, any>();
    for (const profile of profileItems) {
      const userId = String(profile.user_id || '');
      if (!userId) continue;
      const prior = profilesByUser.get(userId);
      if (!prior || Number(profile.updated_at || 0) > Number(prior.updated_at || 0)) profilesByUser.set(userId, profile);
    }
    const now = Date.now();
    const visiblePosts = items
      .filter(item => !item.expires_at || Number(item.expires_at) > now)
      .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));
    const posts = [];
    for (const item of visiblePosts) {
      const profile = profilesByUser.get(String(item.user_id || ''));
      let imageUrl = typeof item.image_url === 'string' ? item.image_url : '';
      let videoUrl = typeof item.video_url === 'string' ? item.video_url : '';
      let avatarUrl = typeof item.avatar_url === 'string' ? item.avatar_url : '';
      try {
        if (item.image_path) imageUrl = (await storage.url([String(item.image_path)]))[0]?.url || imageUrl;
        if (item.video_path) videoUrl = (await storage.url([String(item.video_path)]))[0]?.url || videoUrl;
        if (profile?.photo_path) avatarUrl = (await storage.url([String(profile.photo_path)]))[0]?.url || avatarUrl;
      } catch {
        // Keep the last stored URL if a fresh signed URL cannot be created.
      }
      posts.push({
        ...item,
        image_url: imageUrl || undefined,
        video_url: videoUrl || undefined,
        avatar_url: avatarUrl || undefined,
        commentsCount: counts.get(String(item.id)) || 0,
        author_verified: Boolean(profile?.verified),
      });
    }
    return json({ posts });
  }],
  'GET /api/my-reactions': [requireAppAuth(), async ctx => { const { items } = await db.list('post_likes', { limit: 500 }); const mine = items.filter(item => String(item.user_id) === String(ctx.user!.userId)); const reactions = Object.fromEntries(mine.map(item => [String(item.post_id), String(item.reaction || 'like')])); return json({ reactions }); }],
  'GET /api/posts/:id/reactions': [requireAppAuth(), async ctx => { const { items: posts } = await db.list('posts', { limit: 500 }); if (!posts.some(item => String(item.id) === String(ctx.params.id))) return error('Post not found', 404); const { items: likes } = await db.list('post_likes', { limit: 500 }); const postLikes = likes.filter(item => String(item.post_id) === String(ctx.params.id)); const { items: profiles } = await db.list('profiles', { limit: 500 }); const { items: accounts } = await db.list<ManualAccount>('manual_accounts', { limit: 500 }); const latestProfiles = new Map<string, any>(); for (const profile of profiles) { const key = String(profile.user_id || ''); if (!key) continue; const prior = latestProfiles.get(key); if (!prior || Number(profile.updated_at || 0) > Number(prior.updated_at || 0)) latestProfiles.set(key, profile); } const people = postLikes.map(item => { const userId = String(item.user_id || ''); const profile = latestProfiles.get(userId); const account = accounts.find(candidate => String(candidate.user_id) === userId); const profileName = String(profile?.display_name || '').trim(); const accountName = String(account?.display_name || '').trim(); const displayName = !isPlaceholderDisplayName(profileName) ? profileName : !isPlaceholderDisplayName(accountName) ? accountName : 'TrendEarn User'; return { user_id: userId, display_name: displayName, photo_url: String(profile?.photo_url || ''), reaction: String(item.reaction || 'like'), created_at: Number(item.created_at || 0) }; }).sort((a, b) => b.created_at - a.created_at); return json({ people, count: people.length }); }],
  'GET /api/posts/:id/download': [requireAppAuth(), async ctx => { const { items } = await db.list('posts', { limit: 500 }); const post = items.find(item => String(item.id) === String(ctx.params.id)); if (!post) return error('Post not found', 404); const path = String(post.video_path || post.image_path || '').trim(); if (!path) return error('This post does not have downloadable media stored in RetroFriends.', 404); const files = await storage.read([path]); const file = files[0]; if (!file?.content) return error('The media file could not be read from storage.', 502); const mimeType = String(post.video_path ? (post.video_mime_type || 'video/mp4') : (post.image_mime_type || 'image/png')); return json({ content: file.content, mimeType, filename: `trendearn-${String(post.kind || 'post').toLowerCase()}-${String(post.id)}.${mimeType.includes('webm') ? 'webm' : mimeType.includes('quicktime') ? 'mov' : mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.startsWith('video/') ? 'mp4' : 'png'}` }); }],
  'GET /api/search': [requireAppAuth(), async ctx => { const q = String(ctx.query.q || '').trim().toLowerCase(); if (!q) return json({ profiles: [], posts: [] }); const { items: profileItems } = await db.list('profiles', { limit: 500 }); const latest = new Map<string, any>(); for (const item of profileItems) { if (!item.user_id) continue; const prior = latest.get(String(item.user_id)); if (!prior || Number(item.updated_at || 0) > Number(prior.updated_at || 0)) latest.set(String(item.user_id), item); } const profiles = Array.from(latest.values()).filter(item => String(item.display_name || '').toLowerCase().includes(q)).slice(0, 30).map(item => ({ user_id: String(item.user_id), display_name: String(item.display_name || 'TrendEarn User'), photo_url: String(item.photo_url || ''), verified: Boolean(item.verified) })); const { items: postItems } = await db.list('posts', { limit: 500 }); const posts = postItems.filter(item => (!item.expires_at || Number(item.expires_at) > Date.now()) && (String(item.text || '').toLowerCase().includes(q) || String(item.author || '').toLowerCase().includes(q))).slice(0, 30); return json({ profiles, posts }); }],
  'POST /api/profile/age-verification': [requireAppAuth(), async ctx => {
    const body = (ctx.body || {}) as { birth_date?: string; terms_accepted?: boolean };
    const birthDate = String(body.birth_date || '').trim();
    const age = calculateAge(birthDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || age === null) return error('Enter a valid date of birth', 400);
    if (age < 18) return error('TrendEarn is for adults aged 18 and over', 403);
    if (!body.terms_accepted) return error('You must accept the Terms and Community Guidelines to continue', 400);
    const { items } = await db.list('profiles', { limit: 500 });
    const mine = items.filter(item => String(item.user_id) === String(ctx.user!.userId)).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0))[0];
    if (mine) {
      const ok = await db.update('profiles', [{ id: mine.id, record: { ...mine, birth_date: birthDate, age_visibility: 'private', terms_version: '2026-10-18', adult_eligibility_confirmed_at: Date.now(), updated_at: Date.now() } }]);
      if (!ok[0]) return error('Could not save age confirmation', 500);
    } else {
      const [id] = await db.add('profiles', [{ user_id: ctx.user!.userId, display_name: String(ctx.user!.name || 'TrendEarn User'), birth_date: birthDate, age_visibility: 'private', terms_version: '2026-10-18', adult_eligibility_confirmed_at: Date.now(), photo_url: '', photo_path: '', created_at: Date.now(), updated_at: Date.now(), verified: false, verification_source: 'subscription' }]);
      if (!id) return error('Could not save age confirmation', 500);
    }
    return json({ confirmed: true });
  }],
  'PUT /api/profile/bio': [requireAppAuth(), async ctx => { const bio = String(((ctx.body || {}) as { bio?: string }).bio || '').trim().slice(0, 500); const { items } = await db.list('profiles', { limit: 500 }); const mine = items.filter(item => item.user_id === ctx.user!.userId).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0))[0]; if (!mine) return error('Profile not found', 404); const ok = await db.update('profiles', [{ id: mine.id, record: { ...mine, bio, updated_at: Date.now() } }]); if (!ok[0]) return error('Could not save bio', 500); return json({ saved: true, bio }); }],
  'POST /api/profile': [requireAppAuth(), async ctx => {
    const body = (ctx.body || {}) as ProfileBody;
    const name = (body.display_name || '').trim();
    if (!name) return error('Display name is required', 400);
    const { items } = await db.list('profiles', { limit: 500 });
    const mine = items.filter(item => item.user_id === ctx.user!.userId).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0)).find(item => typeof item.photo_url === 'string' && item.photo_url) || items.filter(item => item.user_id === ctx.user!.userId).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0))[0];
    let photoUrl = typeof mine?.photo_url === 'string' ? mine.photo_url : '';
    let photoPath = typeof mine?.photo_path === 'string' ? mine.photo_path : '';
    if (body.photo?.data) {
      const mimeType = body.photo.mimeType || 'image/jpeg';
      if (!mimeType.startsWith('image/')) return error('Profile photo must be an image', 400);
      const extension = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
      const nextPath = `profiles/${ctx.user!.userId}/avatar.${extension}`;
      const written = await storage.write([{ path: nextPath, content: body.photo.data, contentType: mimeType }]);
      if (!written[0]) return error('Could not save profile photo', 502);
      const [{ url }] = await storage.url([nextPath]);
      photoUrl = url;
      photoPath = nextPath;
      if (mine?.photo_path && mine.photo_path !== nextPath) await storage.delete([mine.photo_path]);
    }
    const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 500) : String(mine?.bio || '');
    const country = typeof body.country === 'string' ? body.country.trim().slice(0, 80) : String(mine?.country || '');
    const language = typeof body.language === 'string' ? body.language.trim().slice(0, 80) : String(mine?.language || '');
    const sex = typeof body.sex === 'string' ? body.sex.trim().slice(0, 40) : String(mine?.sex || '');
    const ageVisibility = body.age_visibility === 'show_age' || body.age_visibility === 'show_birth_month' ? body.age_visibility : (mine?.age_visibility === 'show_age' || mine?.age_visibility === 'show_birth_month' ? mine.age_visibility : 'private');
    const record = { user_id: ctx.user!.userId, display_name: name, bio, country, language, sex, birth_date: String(mine?.birth_date || ''), age_visibility: ageVisibility, photo_url: photoUrl, photo_path: photoPath, created_at: Number(mine?.created_at || Date.now()), updated_at: Date.now(), verified: Boolean(mine?.verified), verification_source: mine?.verification_source || 'subscription', paystack_subscription_code: mine?.paystack_subscription_code || '' };
    if (mine) {
      const ok = await db.update('profiles', [{ id: mine.id, record }]);
      if (!ok[0]) return error('Could not save profile', 500);
      return json({ saved: true, display_name: name, bio, photo_url: photoUrl });
    }
    const [id] = await db.add('profiles', [record]);
    if (!id) return error('Could not save profile', 500);
    return json({ saved: true, id, display_name: name, bio, photo_url: photoUrl });
  }],
  'POST /api/portraits/generate': [requireAppAuth(), async ctx => {
    try {
      const body = (ctx.body || {}) as { prompt?: string; image?: { data: string; mimeType: string }; images?: Array<{ data: string; mimeType: string }> };
      if (!body.prompt?.trim()) return error('Image prompt is required', 400);
      const images = Array.isArray(body.images) ? body.images.slice(0, 3) : body.image ? [body.image] : [];
      if (images.some(item => !item?.data || !String(item.mimeType || '').startsWith('image/'))) return error('Reference files must be valid images', 400);
      const totalImageBytes = images.reduce((total, item) => total + Math.floor((String(item.data).length * 3) / 4), 0);
      if (totalImageBytes > 6 * 1024 * 1024) return error('Please use smaller reference photos. The combined reference-image limit is 6 MB.', 413);
      const result = await ai.imageGen({ prompt: body.prompt.trim(), images: images.length ? images : undefined, maxOutputBytes: 1000000 });
      const mimeType = result.image.mimeType || 'image/png';
      const extension = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png';
      const path = `portraits/${ctx.user!.userId}/${Date.now()}.${extension}`;
      const written = await storage.write([{ path, content: result.image.data, contentType: mimeType }]);
      if (!written[0]) return error('Image was generated but could not be saved', 502);
      const [{ url }] = await storage.url([path]);
      const [portraitId] = await db.add('portraits', [{ user_id: ctx.user!.userId, path, url, mime_type: mimeType, created_at: Date.now() }]);
      if (!portraitId) return error('Image was saved but its record could not be created', 500);
      return json({ imageUrl: url, imagePath: path, imageMimeType: mimeType, portraitId });
    } catch (err) {
      console.error('AI portrait generation failed', err);
      const message = err instanceof Error ? err.message : String(err || '');
      if (/ai_usage_limit_exceeded|usage limit exceeded|daily/i.test(message)) return error('AI image generation has reached its daily usage limit. Please try again after the limit resets.', 429);
      return error('AI image generation is temporarily unavailable. Please try again later.', 502);
    }
  }],
  'POST /api/post-media': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { media?: { data?: string; mimeType?: string } }; const data = String(body.media?.data || ''); const mimeType = String(body.media?.mimeType || ''); if (!data || (!mimeType.startsWith('image/') && !mimeType.startsWith('video/'))) return error('A valid photo or video is required', 400); if (data.length > 1100000) return error('Media is too large. Please choose a smaller file.', 413); const extension = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : mimeType.includes('quicktime') ? 'mov' : mimeType.includes('webm') ? 'webm' : mimeType.startsWith('video/') ? 'mp4' : 'png'; const path = `posts/${ctx.user!.userId}/${Date.now()}.${extension}`; const written = await storage.write([{ path, content: data, contentType: mimeType }]); if (!written[0]) return error('The media could not be saved. Please try again.', 502); const [{ url }] = await storage.url([path]); return json({ saved: true, path, url, mimeType }); }],
  'POST /api/story-audio': [requireAppAuth(), async ctx => {
    const body = (ctx.body || {}) as { media?: { data?: string; mimeType?: string } };
    const data = String(body.media?.data || '');
    const mimeType = String(body.media?.mimeType || '');
    if (!data || !mimeType.startsWith('audio/')) return error('A valid audio file is required', 400);
    if (data.length > 6000000) return error('Story audio is too large. Please choose an audio file under 4 MB.', 413);
    const extension = mimeType.includes('mpeg') ? 'mp3' : mimeType.includes('wav') ? 'wav' : mimeType.includes('ogg') ? 'ogg' : 'm4a';
    const path = 'stories/' + ctx.user!.userId + '/' + Date.now() + '.' + extension;
    const written = await storage.write([{ path, content: data, contentType: mimeType }]);
    if (!written[0]) return error('The Story audio could not be saved.', 502);
    const [{ url }] = await storage.url([path]);
    return json({ saved: true, path, url, mimeType });
  }],
  'POST /api/posts': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as Record<string, unknown>; const kind = body.kind === 'Story' || body.kind === 'Reel' ? body.kind : 'Post'; const createdAt = Date.now(); const record = { user_id: ctx.user!.userId, text: String(body.text || '').slice(0, 1000), author: String(body.author || ctx.user!.name || 'TrendEarn User').slice(0, 80), kind, created_at: createdAt, expires_at: kind === 'Story' ? createdAt + 24 * 60 * 60 * 1000 : undefined, likes: 0, views: 0, shares: 0, image_url: typeof body.image_url === 'string' ? body.image_url : undefined, image_path: typeof body.image_path === 'string' ? body.image_path : undefined, image_mime_type: typeof body.image_mime_type === 'string' ? body.image_mime_type : undefined, video_url: typeof body.video_url === 'string' ? body.video_url : undefined, video_path: typeof body.video_path === 'string' ? body.video_path : undefined, video_mime_type: typeof body.video_mime_type === 'string' ? body.video_mime_type : undefined, audio_url: typeof body.audio_url === 'string' ? body.audio_url : undefined, audio_path: typeof body.audio_path === 'string' ? body.audio_path : undefined, audio_mime_type: typeof body.audio_mime_type === 'string' ? body.audio_mime_type : undefined, avatar_url: typeof body.avatar_url === 'string' ? body.avatar_url : undefined }; const [id] = await db.add('posts', [record]); if (!id) return error('Could not create post', 500); await notifySubscribers('feed', 'global', { type: 'post.created', id }); return json({ saved: true, id }); }],
  'POST /api/reels': [requireAppAuth(), async ctx => {
    const body = (ctx.body || {}) as { video?: { data: string; mimeType: string }; caption?: string };
    if (!body.video?.data) return error('Reel video is required', 400);
    const mimeType = body.video.mimeType || 'video/mp4';
    if (!mimeType.startsWith('video/')) return error('Reel upload must be a video', 400);
    if (body.video.data.length > 12.6 * 1024 * 1024) return error('This Reel exceeds the 9 MB upload limit. Please choose a smaller video.', 413);
    const extension = mimeType.includes('webm') ? 'webm' : mimeType.includes('quicktime') ? 'mov' : 'mp4';
    const path = `reels/${ctx.user!.userId}/${Date.now()}.${extension}`;
    const written = await storage.write([{ path, content: body.video.data, contentType: mimeType }]);
    if (!written[0]) return error('The video could not be saved to storage. Check your connection and try again.', 502);
    const [{ url }] = await storage.url([path]);
    const [id] = await db.add('posts', [{ user_id: ctx.user!.userId, text: String(body.caption || 'My new TrendEarn Reel ✨').slice(0, 300), author: (ctx.user!.name || 'TrendEarn User').slice(0, 80), kind: 'Reel', created_at: Date.now(), likes: 0, views: 0, shares: 0, video_url: url, video_path: path, video_mime_type: mimeType }]);
    if (!id) { await storage.delete([path]); return error('Reel was uploaded but its post record could not be created', 500); }
    return json({ saved: true, id, videoUrl: url });
  }],
  'POST /api/posts/:id/view': [requireAppAuth(), async ctx => { const { items } = await db.list('posts', { limit: 500 }); const post = items.find(item => item.id === ctx.params.id); if (!post) return json({ recorded: true }); const ok = await db.update('posts', [{ id: post.id, record: { ...post, views: Number(post.views || 0) + 1 } }]); return json({ recorded: Boolean(ok[0]) }); }],
  'POST /api/posts/:id/like': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { liked?: boolean; reaction?: string }; const allowed = new Set(['like', 'love', 'care', 'haha', 'wow', 'sad', 'angry']); const requestedReaction = String(body.reaction || '').trim().toLowerCase(); const reaction = allowed.has(requestedReaction) ? requestedReaction : (body.liked ? 'like' : ''); const wanted = Boolean(reaction); const { items: posts } = await db.list('posts', { limit: 500 }); const post = posts.find(item => item.id === ctx.params.id); if (!post) return error('Post not found', 404); const { items: likes } = await db.list('post_likes', { limit: 500 }); const existing = likes.find(item => item.post_id === post.id && item.user_id === ctx.user!.userId); if (wanted && existing) { const updated = await db.update('post_likes', [{ id: existing.id, record: { ...existing, reaction } }]); if (!updated[0]) return error('Could not update reaction', 500); } else if (wanted && !existing) { const [likeId] = await db.add('post_likes', [{ post_id: post.id, user_id: ctx.user!.userId, reaction, created_at: Date.now() }]); if (!likeId) return error('Could not save reaction', 500); } else if (!wanted && existing) { const deleted = await db.delete('post_likes', [existing.id]); if (!deleted[0]) return error('Could not remove reaction', 500); } const next = likes.filter(item => item.post_id === post.id && item.user_id !== ctx.user!.userId).length + (wanted ? 1 : 0); const ok = await db.update('posts', [{ id: post.id, record: { ...post, likes: next } }]); if (!ok[0]) return error('Could not update reaction', 500); if (wanted && post.user_id !== ctx.user!.userId) { const labels: Record<string, string> = { like: 'liked', love: 'loved', care: 'reacted with ❤️ to', haha: 'reacted 😂 to', wow: 'reacted 😮 to', sad: 'reacted 😢 to', angry: 'reacted 😡 to' }; await notifications.send({ userIds: [String(post.user_id)], notification: { title: 'New reaction', body: `${ctx.user!.name || 'Someone'} ${labels[reaction] || 'reacted to'} your post.` }, data: { kind: 'reaction', reaction, postId: post.id } }).catch(() => undefined); } return json({ recorded: true, likes: next, liked: wanted, reaction: reaction || null }); }],
  'POST /api/posts/:id/share': [requireAppAuth(), async ctx => { const { items } = await db.list('posts', { limit: 500 }); const post = items.find(item => item.id === ctx.params.id); if (!post) return error('Post not found', 404); const shares = Number(post.shares || 0) + 1; const ok = await db.update('posts', [{ id: post.id, record: { ...post, shares } }]); return json({ recorded: Boolean(ok[0]), shares }); }],
  'POST /api/posts/:id/boost': [requireAppAuth(), async ctx => { const userId = ctx.user!.userId; const { items: posts } = await db.list('posts', { limit: 500 }); const post = posts.find(item => String(item.id) === String(ctx.params.id)); if (!post) return error('Post not found', 404); const { items: boosts } = await db.list('post_boosts', { limit: 500 }); const existing = boosts.find(item => String(item.post_id) === String(post.id) && String(item.user_id) === String(userId)); if (existing) return json({ boosted: true, boosts: Number(post.boosts || 0) }); const [boostId] = await db.add('post_boosts', [{ post_id: post.id, user_id: userId, created_at: Date.now() }]); if (!boostId) return error('Could not boost this post', 500); const nextBoosts = Number(post.boosts || 0) + 1; const ok = await db.update('posts', [{ id: post.id, record: { ...post, boosts: nextBoosts } }]); if (!ok[0]) return error('Boost was saved but the post count could not be updated', 500); if (post.user_id !== userId) await notifications.send({ userIds: [String(post.user_id)], notification: { title: 'Post boosted', body: `${ctx.user!.name || 'Someone'} boosted your post.` }, data: { kind: 'boost', postId: post.id } }).catch(() => undefined); return json({ boosted: true, boosts: nextBoosts }); }],
  'DELETE /api/posts/:id': [requireAppAuth(), async ctx => { const { items } = await db.list('posts', { limit: 500 }); const post = items.find(item => item.id === ctx.params.id); if (!post) return error('Post not found', 404); if (String(post.user_id) !== String(ctx.user!.userId)) return error('You can only delete your own posts', 403); const { items: comments } = await db.list<CommentRecord>('comments', { limit: 500 }); const relatedComments = comments.filter(item => item.post_id === post.id); if (relatedComments.length) await db.delete('comments', relatedComments.map(item => item.id)); const { items: likes } = await db.list('post_likes', { limit: 500 }); const relatedLikes = likes.filter(item => item.post_id === post.id); if (relatedLikes.length) await db.delete('post_likes', relatedLikes.map(item => item.id)); if (post.video_path) await storage.delete([String(post.video_path)]).catch(() => undefined); const ok = await db.delete('posts', [post.id]); if (!ok) return error('Could not delete post', 500); await notifySubscribers('feed', 'global', { type: 'post.deleted', id: post.id }); return json({ deleted: true, id: post.id }); }],
  'GET /api/posts/:id/comments': [requireAppAuth(), async ctx => { const { items: posts } = await db.list('posts', { limit: 500 }); if (!posts.some(item => item.id === ctx.params.id)) return error('Post not found', 404); const { items } = await db.list<CommentRecord>('comments', { limit: 500 }); const { items: profiles } = await db.list('profiles', { limit: 500 }); const verifiedByUser = new Map(profiles.map(profile => [String(profile.user_id), Boolean(profile.verified)])); const { items: reactions } = await db.list('comment_reactions', { limit: 500 }); const myReactions = Object.fromEntries(reactions.filter(item => String(item.user_id) === String(ctx.user!.userId)).map(item => [String(item.comment_id), String(item.reaction || 'like')])); const postComments = items.filter(item => item.post_id === ctx.params.id).sort((a, b) => a.created_at - b.created_at).map(item => ({ ...item, imageUrl: item.image_url, imagePath: item.image_path, imageMimeType: item.image_mime_type, verified: Boolean(item.verified || verifiedByUser.get(String(item.user_id))), likes: reactions.filter(r => String(r.comment_id) === String(item.id)).length, reaction: myReactions[String(item.id)] || null })); return json({ comments: postComments, reactions: myReactions }); }],
  'POST /api/posts/:id/comments': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { text?: string; parent_id?: string; image?: { data?: string; mimeType?: string } }; const text = String(body.text || '').trim(); if (!text && !body.image?.data) return error('Comment cannot be empty', 400); if (text.length > 300) return error('Comment is too long', 400); const { items: posts } = await db.list('posts', { limit: 500 }); const post = posts.find(item => item.id === ctx.params.id); if (!post) return error('Post not found', 404); const parentId = String(body.parent_id || '').trim(); if (parentId) { const { items: existingComments } = await db.list<CommentRecord>('comments', { limit: 500 }); if (!existingComments.some(item => String(item.id) === parentId && item.post_id === ctx.params.id)) return error('Reply target not found', 404); } let imageUrl: string | undefined; let imagePath: string | undefined; let imageMimeType: string | undefined; if (body.image?.data) { const mime = String(body.image.mimeType || ''); if (!mime.startsWith('image/')) return error('Comment attachment must be an image', 400); if (String(body.image.data).length > 800000) return error('Comment image is too large. Please choose a smaller photo.', 413); const extension = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png'; imagePath = 'comments/' + ctx.user!.userId + '/' + Date.now() + '.' + extension; const written = await storage.write([{ path: imagePath, content: String(body.image.data), contentType: mime }]); if (!written[0]) return error('The comment image could not be saved.', 502); imageMimeType = mime; const [{ url }] = await storage.url([imagePath]); imageUrl = url; } const { items: profiles } = await db.list('profiles', { limit: 500 }); const profile = profiles.find(item => String(item.user_id) === String(ctx.user!.userId)); const comment: CommentRecord = { post_id: ctx.params.id, user_id: ctx.user!.userId, parent_id: parentId || undefined, author: (ctx.user!.name || 'TrendEarn User').slice(0, 80), text, created_at: Date.now(), verified: Boolean(profile?.verified), image_url: imageUrl, image_path: imagePath, image_mime_type: imageMimeType }; const [id] = await db.add('comments', [comment]); if (!id) return error('Could not save comment', 500); if (post.user_id !== ctx.user!.userId) await notifications.send({ userIds: [String(post.user_id)], notification: { title: parentId ? 'New reply' : 'New comment', body: ctx.user!.name + (parentId ? ' replied to a comment.' : ' commented on your post.') }, data: { kind: parentId ? 'reply' : 'comment', postId: post.id, commentId: id } }).catch(() => undefined); await notifySubscribers('post', post.id, { type: 'comment.created', comment: { id, ...comment } }); return json({ saved: true, comment: { id, ...comment, imageUrl, imagePath, imageMimeType } }); }],
  'POST /api/comments/:id/reaction': [requireAppAuth(), async ctx => { const allowed = new Set(['like', 'love', 'care', 'haha', 'wow', 'sad', 'angry']); const reaction = String(((ctx.body || {}) as { reaction?: string }).reaction || '').trim().toLowerCase(); if (!allowed.has(reaction)) return error('Invalid reaction', 400); const { items: comments } = await db.list<CommentRecord>('comments', { limit: 500 }); const comment = comments.find(item => String(item.id) === String(ctx.params.id)); if (!comment) return error('Comment not found', 404); const { items: reactions } = await db.list('comment_reactions', { limit: 500 }); const existing = reactions.find(item => String(item.comment_id) === String(comment.id) && String(item.user_id) === String(ctx.user!.userId)); let selected = reaction; if (existing && String(existing.reaction) === reaction) { await db.delete('comment_reactions', [existing.id]); selected = ''; } else if (existing) { await db.update('comment_reactions', [{ id: existing.id, record: { ...existing, reaction } }]); } else { await db.add('comment_reactions', [{ comment_id: comment.id, post_id: comment.post_id, user_id: ctx.user!.userId, reaction, created_at: Date.now() }]); } const { items: refreshed } = await db.list('comment_reactions', { limit: 500 }); const likes = refreshed.filter(item => String(item.comment_id) === String(comment.id)).length; return json({ recorded: true, reaction: selected || null, likes }); }],
  'GET /api/follows': [requireAppAuth(), async ctx => { const userId = ctx.user!.userId; const { items } = await db.list('follows', { limit: 500 }); return json({ followingIds: items.filter(item => item.follower_id === userId).map(item => String(item.following_id)) }); }],
  'POST /api/follows/:userId': [requireAppAuth(), async ctx => { const followerId = ctx.user!.userId; const followingId = String(ctx.params.userId || '').trim(); if (!followingId) return error('Profile is required', 400); if (followerId === followingId) return error('You cannot follow yourself', 400); const { items: profiles } = await db.list('profiles', { limit: 500 }); if (!profiles.some(profile => String(profile.user_id) === followingId)) return error('Profile not found', 404); const { items: follows } = await db.list('follows', { limit: 500 }); if (follows.some(item => item.follower_id === followerId && item.following_id === followingId)) return json({ following: true }); const [id] = await db.add('follows', [{ follower_id: followerId, following_id: followingId, created_at: Date.now() }]); if (!id) return error('Could not follow this member', 500); return json({ following: true, id }); }],
  'DELETE /api/follows/:userId': [requireAppAuth(), async ctx => { const followerId = ctx.user!.userId; const followingId = String(ctx.params.userId || '').trim(); const { items } = await db.list('follows', { limit: 500 }); const match = items.find(item => item.follower_id === followerId && item.following_id === followingId); if (!match) return json({ following: false }); const deleted = await db.delete('follows', [match.id]); if (!deleted[0]) return error('Could not unfollow this member', 500); return json({ following: false }); }],
  'GET /api/friends': [requireAppAuth(), async ctx => { const userId = ctx.user!.userId; const { items } = await db.list('friendships', { limit: 500 }); const friendIds = items.filter(item => item.status === 'accepted' && (item.user_a === userId || item.user_b === userId)).map(item => item.user_a === userId ? String(item.user_b) : String(item.user_a)); return json({ friendIds }); }],
  'GET /api/profile-lists/:userId/:kind': [requireAppAuth(), async ctx => { const targetId = String(ctx.params.userId || '').trim(); const kind = String(ctx.params.kind || ''); if (!targetId || !['friends', 'followers'].includes(kind)) return error('Invalid profile list', 400); const { items: profileItems } = await db.list('profiles', { limit: 500 }); const latest = new Map<string, any>(); for (const profile of profileItems) { const key = String(profile.user_id); const prior = latest.get(key); if (!prior || Number(profile.updated_at || 0) > Number(prior.updated_at || 0)) latest.set(key, profile); } let ids: string[] = []; if (kind === 'friends') { const { items } = await db.list('friendships', { limit: 500 }); ids = items.filter(item => item.status === 'accepted' && (String(item.user_a) === targetId || String(item.user_b) === targetId)).map(item => String(item.user_a) === targetId ? String(item.user_b) : String(item.user_a)); } else { const { items } = await db.list('follows', { limit: 500 }); ids = items.filter(item => String(item.following_id) === targetId).map(item => String(item.follower_id)); } const unique = Array.from(new Set(ids)); return json({ profiles: unique.map(id => latest.get(id)).filter(Boolean).map(profile => ({ user_id: String(profile.user_id), display_name: String(profile.display_name || 'TrendEarn User'), photo_url: String(profile.photo_url || ''), bio: String(profile.bio || ''), verified: Boolean(profile.verified) })) }); }],
  'POST /api/friend-requests/:id/decline': [requireAppAuth(), async ctx => { const { items } = await db.list('friend_requests', { limit: 500 }); const request = items.find(item => item.id === ctx.params.id && item.recipient_id === ctx.user!.userId && item.status === 'pending'); if (!request) return error('Friend request not found', 404); const ok = await db.update('friend_requests', [{ id: request.id, record: { ...request, status: 'declined', declined_at: Date.now() } }]); return json({ declined: Boolean(ok[0]) }); }],
  'POST /api/friendships/:friendId/remove': [requireAppAuth(), async ctx => { const userId = ctx.user!.userId; const friendId = ctx.params.friendId; const { items } = await db.list('friendships', { limit: 500 }); const friendship = items.find(item => item.status === 'accepted' && ((item.user_a === userId && item.user_b === friendId) || (item.user_a === friendId && item.user_b === userId))); if (!friendship) return error('Friendship not found', 404); await db.update('friendships', [{ id: friendship.id, record: { ...friendship, status: 'removed', removed_at: Date.now() } }]); return json({ removed: true }); }],
  'GET /api/friend-requests': [requireAppAuth(), async ctx => { const userId = ctx.user!.userId; const { items: requests } = await db.list('friend_requests', { limit: 500 }); const incoming = requests.filter(item => item.status === 'pending' && item.recipient_id === userId); const outgoing = requests.filter(item => item.status === 'pending' && item.requester_id === userId); const { items: profileItems } = await db.list('profiles', { limit: 500 }); const latest = new Map<string, any>(); for (const profile of profileItems) { const prior = latest.get(String(profile.user_id)); if (!prior || Number(profile.updated_at || 0) > Number(prior.updated_at || 0)) latest.set(String(profile.user_id), profile); } return json({ incoming: incoming.map(item => { const profile = latest.get(String(item.requester_id)); return { id: item.id, requester_id: String(item.requester_id), display_name: String(profile?.display_name || 'TrendEarn User'), photo_url: String(profile?.photo_url || '') }; }), outgoingIds: outgoing.map(item => String(item.recipient_id)) }); }],
  'POST /api/friend-requests': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { recipient_id?: string };  const requesterId = ctx.user!.userId; const recipientId = String(body.recipient_id || '').trim(); if (!recipientId) return error('Recipient is required', 400); if (recipientId === requesterId) return error('You cannot send a friend request to yourself', 400); const { items: profiles } = await db.list('profiles', { limit: 500 }); if (!profiles.some(profile => profile.user_id === recipientId)) return error('Profile not found', 404); const { items: requests } = await db.list('friend_requests', { limit: 500 }); const existing = requests.find(item => ((item.requester_id === requesterId && item.recipient_id === recipientId) || (item.requester_id === recipientId && item.recipient_id === requesterId)) && (item.status === 'pending' || item.status === 'accepted')); if (existing) return error(existing.status === 'accepted' ? 'You are already friends' : 'A friend request already exists', 409); const [id] = await db.add('friend_requests', [{ requester_id: requesterId, recipient_id: recipientId, status: 'pending', created_at: Date.now() }]); if (!id) return error('Could not send friend request', 500); await notifications.send({ userIds: [recipientId], notification: { title: 'New friend request', body: `${ctx.user!.name || 'Someone'} wants to be your friend.` }, data: { kind: 'friend_request', requestId: id } }).catch(() => undefined); return json({ sent: true, id }); }],
  'POST /api/friend-requests/:id/accept': [requireAppAuth(), async ctx => { const userId = ctx.user!.userId; const { items } = await db.list('friend_requests', { limit: 500 }); const request = items.find(item => item.id === ctx.params.id && item.recipient_id === userId && item.status === 'pending'); if (!request) return error('Friend request not found', 404); const updated = await db.update('friend_requests', [{ id: request.id, record: { ...request, status: 'accepted', accepted_at: Date.now() } }]); if (!updated[0]) return error('Could not accept friend request', 500); const [friendshipId] = await db.add('friendships', [{ user_a: String(request.requester_id), user_b: userId, status: 'accepted', created_at: Date.now() }]); if (!friendshipId) return error('Request accepted but friendship could not be saved', 500); await notifications.send({ userIds: [String(request.requester_id)], notification: { title: 'Friend request accepted', body: `${ctx.user!.name || 'A friend'} accepted your request.` }, data: { kind: 'friend_accepted', userId } }).catch(() => undefined); return json({ accepted: true, friendshipId, friendId: String(request.requester_id) }); }],
  'POST /api/friends': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { name?: string }; const name = (body.name || '').trim(); if (!name) return error('Friend name is required', 400); const [id] = await db.add('friends', [{ user_id: ctx.user!.userId, friend_name: name, created_at: Date.now() }]); if (!id) return error('Could not save friend', 500); return json({ saved: true, id }); }],
  'GET /api/messages/inbox': [requireAppAuth(), async ctx => { const userId = ctx.user!.userId; const { items: allMessages } = await db.list('messages', { limit: 500 }); const mine = allMessages.filter(item => item.sender_id === userId || item.recipient_id === userId); const latest = new Map<string, any>(); for (const item of mine) { const otherId = item.sender_id === userId ? String(item.recipient_id) : String(item.sender_id); const prior = latest.get(otherId); if (!prior || Number(item.created_at || 0) > Number(prior.created_at || 0)) latest.set(otherId, item); } const { items: profiles } = await db.list('profiles', { limit: 500 }); const profileMap = new Map<string, any>(); for (const profile of profiles) { const key = String(profile.user_id); const prior = profileMap.get(key); if (!prior || Number(profile.updated_at || 0) > Number(prior.updated_at || 0)) profileMap.set(key, profile); } const inbox = Array.from(latest.entries()).map(([otherId, last]) => { const unread = mine.filter(item => String(item.sender_id) === otherId && String(item.recipient_id) === userId && !item.read_at).length; const profile = profileMap.get(otherId); return { conversation_id: String(last.conversation_id || [userId, otherId].sort().join(':')), other_user_id: otherId, other_name: String(profile?.display_name || last.from || 'TrendEarn User'), other_photo_url: String(profile?.photo_url || ''), last_message: String(last.text || ''), last_message_at: Number(last.created_at || 0), unread_count: unread }; }).sort((a, b) => b.last_message_at - a.last_message_at); return json({ conversations: inbox }); }],
  'GET /api/messages/:otherUserId': [requireAppAuth(), async ctx => { const userId = ctx.user!.userId; const other = ctx.params.otherUserId; const { items } = await db.list('messages', { limit: 500 }); const messages = items.filter(item => (item.sender_id === userId && item.recipient_id === other) || (item.sender_id === other && item.recipient_id === userId)).sort((a, b) => Number(a.created_at || 0) - Number(b.created_at || 0)); return json({ messages }); }],
  'POST /api/messages': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { recipient_id?: string; text?: string; conversation_id?: string }; const text = String(body.text || '').trim(); const recipientId = String(body.recipient_id || '').trim(); if (!text) return error('Message cannot be empty', 400); if (!recipientId) return error('Choose a recipient first', 400); if (text.length > 2000) return error('Message is too long', 400); const { items: blocks } = await db.list('blocks', { limit: 500 }); if (blocks.some(item => String(item.blocker_id) === recipientId && String(item.blocked_id) === ctx.user!.userId)) return error('You cannot message this member because they blocked you.', 403); if (blocks.some(item => String(item.blocker_id) === ctx.user!.userId && String(item.blocked_id) === recipientId)) return error('Unblock this member before sending a message.', 403); const conversationId = String(body.conversation_id || [ctx.user!.userId, recipientId].sort().join(':')); const [id] = await db.add('messages', [{ conversation_id: conversationId, sender_id: ctx.user!.userId, recipient_id: recipientId, from: ctx.user!.name || 'TrendEarn User', text, created_at: Date.now(), read_at: undefined }]); if (!id) return error('Could not save message', 500); await notifySubscribers('conversation', conversationId, { type: 'message.created', message: { id, sender_id: ctx.user!.userId, recipient_id: recipientId, from: ctx.user!.name || 'TrendEarn User', text, created_at: Date.now() } }); await notifications.send({ userIds: [recipientId], notification: { title: ctx.user!.name || 'New message', body: text.slice(0, 100) }, data: { kind: 'message', conversationId } }).catch(() => undefined); return json({ saved: true, id }); }],
  'POST /api/messages/:otherUserId/read': [requireAppAuth(), async ctx => { const { items } = await db.list('messages', { limit: 500 }); const matching = items.filter(item => item.recipient_id === ctx.user!.userId && item.sender_id === ctx.params.otherUserId && !item.read_at); const updates = matching.map(item => ({ id: item.id, record: { ...item, read_at: Date.now() } })); if (updates.length) await db.update('messages', updates.slice(0, 500)); return json({ read: updates.length }); }],
  'GET /api/blocks': [requireAppAuth(), async ctx => { const { items } = await db.list('blocks', { limit: 500 }); return json({ blockedIds: items.filter(item => String(item.blocker_id) === String(ctx.user!.userId)).map(item => String(item.blocked_id)) }); }],
  'POST /api/blocks/:userId': [requireAppAuth(), async ctx => { const blockedId = String(ctx.params.userId || '').trim(); if (!blockedId || blockedId === ctx.user!.userId) return error('Invalid user to block', 400); const { items } = await db.list('blocks', { limit: 500 }); if (items.some(item => item.blocker_id === ctx.user!.userId && item.blocked_id === blockedId)) return json({ blocked: true }); const [id] = await db.add('blocks', [{ blocker_id: ctx.user!.userId, blocked_id: blockedId, created_at: Date.now() }]); if (!id) return error('Could not block this user', 500); return json({ blocked: true }); }],
  'DELETE /api/blocks/:userId': [requireAppAuth(), async ctx => { const { items } = await db.list('blocks', { limit: 500 }); const matches = items.filter(item => item.blocker_id === ctx.user!.userId && item.blocked_id === String(ctx.params.userId || '')); if (matches.length) await db.delete('blocks', matches.map(item => item.id)); return json({ blocked: false }); }],
  'POST /api/reports': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { target_type?: string; target_id?: string; reason?: string }; const targetType = ['post', 'profile', 'comment', 'message'].includes(String(body.target_type)) ? String(body.target_type) : ''; const targetId = String(body.target_id || '').trim().slice(0, 200); const reason = String(body.reason || '').trim().slice(0, 500); if (!targetType || !targetId || !reason) return error('Report type, target and reason are required', 400); const table = targetType === 'post' ? 'posts' : targetType === 'comment' ? 'comments' : targetType === 'message' ? 'messages' : 'profiles'; const { items: targets } = await db.list(table, { limit: 500 }); const targetExists = targets.some(item => targetType === 'profile' ? String(item.user_id || '') === targetId : String(item.id || '') === targetId); if (!targetExists) return error('The item you are trying to report could not be found. Refresh and try again.', 404); const { items: reports } = await db.list('reports', { limit: 500 }); const duplicate = reports.find(item => String(item.reporter_id) === String(ctx.user!.userId) && String(item.target_type) === targetType && String(item.target_id) === targetId && String(item.status) === 'open'); if (duplicate) return json({ reported: true, id: duplicate.id, alreadyReported: true }); const [id] = await db.add('reports', [{ reporter_id: ctx.user!.userId, target_type: targetType, target_id: targetId, reason, status: 'open', created_at: Date.now() }]); if (!id) return error('Could not submit report', 500); return json({ reported: true, id }); }],
  'GET /api/admin/reports': [requireAppAuth(), async ctx => { const { items: settings } = await db.list('app_settings', { limit: 10 }); const owner = settings.find(item => typeof item.owner_user_id === 'string'); if (!owner || String(owner.owner_user_id) !== String(ctx.user!.userId)) return error('Not authorized', 403); const { items } = await db.list('reports', { limit: 500 }); return json({ reports: items.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0)).slice(0, 100) }); }],
  'POST /api/admin/reports/:id': [requireAppAuth(), async ctx => { const { items: settings } = await db.list('app_settings', { limit: 10 }); const owner = settings.find(item => String(item.owner_user_id || '') === String(ctx.user!.userId)); if (!owner) return error('Not authorized', 403); const body = (ctx.body || {}) as { action?: string }; const action = ['resolve', 'dismiss', 'remove'].includes(String(body.action)) ? String(body.action) : ''; if (!action) return error('Invalid moderation action', 400); const { items: reports } = await db.list('reports', { limit: 500 }); const report = reports.find(item => item.id === ctx.params.id); if (!report) return error('Report not found', 404); let removed = false; if (action === 'remove' && ['post', 'comment', 'message'].includes(String(report.target_type))) { const table = report.target_type === 'post' ? 'posts' : report.target_type === 'comment' ? 'comments' : 'messages'; const { items: targets } = await db.list(table, { limit: 500 }); const target = targets.find(item => String(item.id) === String(report.target_id)); if (target) { const result = await db.delete(table, [target.id]); removed = Boolean(result[0]); } } const updated = await db.update('reports', [{ id: report.id, record: { ...report, status: action === 'dismiss' ? 'dismissed' : action === 'remove' ? 'removed' : 'resolved', reviewed_at: Date.now(), reviewed_by: ctx.user!.userId } }]); if (!updated[0]) return error('Could not update report', 500); await db.add('moderation_actions', [{ report_id: report.id, moderator_id: ctx.user!.userId, action, removed, created_at: Date.now() }]); return json({ updated: true, removed }); }],
  'GET /api/admin/safety-feedback': [requireAppAuth(), async ctx => { const { items: settings } = await db.list('app_settings', { limit: 10 }); const owner = settings.find(item => String(item.owner_user_id || '') === String(ctx.user!.userId)); if (!owner) return error('Not authorized', 403); const { items } = await db.list('safety_feedback', { limit: 500 }); return json({ feedback: items.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0)).slice(0, 100) }); }],
  'GET /api/admin/deletion-requests': [requireAppAuth(), async ctx => { const { items: settings } = await db.list('app_settings', { limit: 10 }); const owner = settings.find(item => String(item.owner_user_id || '') === String(ctx.user!.userId)); if (!owner) return error('Not authorized', 403); const { items } = await db.list('deletion_requests', { limit: 500 }); return json({ requests: items.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0)).slice(0, 100) }); }],
  'POST /api/admin/deletion-requests/:id': [requireAppAuth(), async ctx => { const { items: settings } = await db.list('app_settings', { limit: 10 }); const owner = settings.find(item => String(item.owner_user_id || '') === String(ctx.user!.userId)); if (!owner) return error('Not authorized', 403); const body = (ctx.body || {}) as { action?: string; note?: string }; const action = String(body.action || ''); const transitions: Record<string, string> = { verify: 'verified', complete: 'processed', reject: 'rejected' }; if (!transitions[action]) return error('Invalid deletion-request action', 400); const { items } = await db.list('deletion_requests', { limit: 500 }); const request = items.find(item => String(item.id) === String(ctx.params.id)); if (!request) return error('Deletion request not found', 404); if (action === 'verify' && request.status !== 'pending_verification') return error('Only pending requests can be marked verified', 409); if (action === 'complete' && request.status !== 'verified') return error('Verify ownership before marking a request processed', 409); if (action === 'reject' && !['pending_verification', 'verified'].includes(String(request.status))) return error('This request has already been closed', 409); const status = transitions[action]; const updated = await db.update('deletion_requests', [{ id: request.id, record: { ...request, status, reviewed_at: Date.now(), reviewed_by: ctx.user!.userId, review_note: String(body.note || '').trim().slice(0, 500) } }]); if (!updated[0]) return error('Could not update deletion request', 500); return json({ updated: true, status }); }],
  'POST /api/safety-feedback': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { category?: string; details?: string }; const category = String(body.category || '').trim().slice(0, 80); const details = String(body.details || '').trim().slice(0, 1000); if (!category || !details) return error('Choose a concern and describe it', 400); const [id] = await db.add('safety_feedback', [{ user_id: ctx.user!.userId, category, details, status: 'open', created_at: Date.now() }]); if (!id) return error('Could not submit safety feedback', 500); return json({ submitted: true, id }); }],
  'POST /api/account/delete': [requireAppAuth(), async ctx => {
    const userId = String(ctx.user!.userId);
    // Remove comments attached to the account's posts before deleting those posts.
    const { items: ownedPosts } = await db.list('posts', { limit: 500 });
    const userPosts = ownedPosts.filter(item => String(item.user_id || '') === userId);
    const ownedPostIds = new Set(userPosts.map(item => String(item.id)));
    const [{ items: userProfiles }, { items: userPortraits }] = await Promise.all([
      db.list('profiles', { limit: 500 }),
      db.list('portraits', { limit: 500 })
    ]);
    const mediaPaths = new Set<string>();
    for (const item of userProfiles.filter(row => String(row.user_id || '') === userId)) {
      if (typeof item.photo_path === 'string' && item.photo_path) mediaPaths.add(item.photo_path);
    }
    for (const item of userPosts) {
      for (const field of ['image_path', 'video_path', 'audio_path']) {
        const path = item[field];
        if (typeof path === 'string' && path) mediaPaths.add(path);
      }
    }
    for (const item of userPortraits.filter(row => String(row.user_id || '') === userId)) {
      if (typeof item.path === 'string' && item.path) mediaPaths.add(item.path);
    }
    if (mediaPaths.size) {
      try {
        await storage.delete(Array.from(mediaPaths));
      } catch (storageError) {
        console.error('Some account media could not be removed during account deletion', { userId, count: mediaPaths.size, storageError });
      }
    }
    const { items: allComments } = await db.list('comments', { limit: 500 });
    const commentIds = allComments
      .filter(item => String(item.user_id || '') === userId || ownedPostIds.has(String(item.post_id || '')))
      .map(item => item.id)
      .filter(Boolean);
    if (commentIds.length) await db.delete('comments', commentIds);

    const tables: Array<[string, string]> = [
      ['profiles', 'user_id'], ['posts', 'user_id'], ['post_likes', 'user_id'], ['post_boosts', 'user_id'],
      ['follows', 'follower_id'], ['follows', 'following_id'],
      ['friend_requests', 'requester_id'], ['friend_requests', 'recipient_id'],
      ['friendships', 'user_a'], ['friendships', 'user_b'],
      ['messages', 'sender_id'], ['messages', 'recipient_id'],
      ['withdrawals', 'user_id'], ['payment_attempts', 'user_id'],
      ['manual_accounts', 'user_id'], ['manual_sessions', 'user_id'],
      ['blocks', 'blocker_id'], ['blocks', 'blocked_id'], ['reports', 'reporter_id'],
      ['visitors', 'user_id'], ['owner_notifications', 'user_id'], ['portraits', 'user_id']
    ];
    for (const [table, field] of tables) {
      const { items } = await db.list(table, { limit: 500 });
      const ids = items.filter(item => String(item[field] || '') === userId).map(item => item.id).filter(Boolean);
      if (ids.length) await db.delete(table, ids);
    }
    const response = json({ deleted: true });
    response.headers['Set-Cookie'] = 'rf_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
    return response;
  }],
  'POST /api/account/delete-request': [async ctx => { const body = (ctx.body || {}) as { email?: string }; const email = String(body.email || '').trim().toLowerCase().slice(0, 254); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return error('Enter a valid TrendEarn account email address', 400); const { items: existing } = await db.list('deletion_requests', { limit: 500 }); const alreadyPending = existing.some(item => String(item.email || '').trim().toLowerCase() === email && ['pending_verification', 'verified'].includes(String(item.status || ''))); if (alreadyPending) return json({ submitted: true, message: 'If a request for this address is pending, it will be reviewed after account ownership is verified.' }); const [id] = await db.add('deletion_requests', [{ email, status: 'pending_verification', created_at: Date.now(), source: 'public_web' }]); if (!id) return error('Could not submit the deletion request', 500); return json({ submitted: true, message: 'If this address is associated with a TrendEarn account, the request will be reviewed after account ownership is verified.' }); }],
  'GET /legal/privacy': [async () => new Response("<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>TrendEarn Privacy Policy</title></head><body style=\"font-family:Arial,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;line-height:1.6\"><h1>TrendEarn Privacy Policy</h1><p><strong>Last updated: September 23, 2026</strong></p><p>TrendEarn collects account details you provide, profile information, posts, messages, reports, blocks, notification settings and app activity needed to operate the service.</p><p>We use this information to authenticate accounts, display profiles and content, provide messaging and notifications, operate creator features, prevent abuse, respond to reports and improve reliability. Uploaded photos, videos and AI-generated images are stored so requested features can work.</p><p>Payment processing is currently paused. If payments are enabled later, applicable payment providers will process payment data under their own terms and TrendEarn will retain only information needed for transaction verification, promotion and accounting.</p><p>TrendEarn is intended for adults aged 18 and older. We use your date of birth to confirm age eligibility; your full birth date is kept private and is not publicly displayed. You can control public age visibility during signup/profile settings. You may delete your account in TrendEarn Profile settings or through the <a href=\"/account-deletion\">Account Deletion</a> page.</p><p>Some information may be retained where required for security, fraud prevention, legal compliance or legitimate dispute handling.</p><p>TrendEarn prohibits child sexual abuse and exploitation and other unlawful or harmful content. Safety concerns can be submitted through the in-app Safety Center and reporting tools.</p></body></html>",{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})],
  'GET /legal/terms': [async () => new Response("<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>TrendEarn Terms & Community Guidelines</title></head><body style=\"font-family:Arial,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;line-height:1.6\"><h1>TrendEarn Terms & Community Guidelines</h1><p><strong>Last updated: September 23, 2026</strong></p><p>Use TrendEarn lawfully and respectfully. Do not upload or share illegal, abusive, threatening, sexually exploitative, fraudulent, hateful or privacy-invasive content.</p><h2>UGC rules</h2><p>Harassment, bullying, credible threats, impersonation, scams, spam, non-consensual intimate content, exploitation and malicious abuse are prohibited.</p><h2>Child safety</h2><p>Child sexual abuse and exploitation, grooming, sextortion, trafficking and sexualization of minors are strictly prohibited. Report suspected child-safety violations immediately through TrendEarn's in-app Safety Center and reporting tools.</p><h2>Moderation</h2><p>TrendEarn may review reports, remove violating content, restrict accounts and take other safety actions. Users can report content and profiles and block users within the app.</p><p>Only adults aged 18 or older may create or use a TrendEarn account. TrendEarn may ask users to confirm their date of birth; entering a false birth date is prohibited.</p><p>Users must accept these rules before creating an account.</p></body></html>",{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})],
  'GET /legal/child-safety': [async () => new Response("<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>TrendEarn Child Safety Standards</title></head><body style=\"font-family:Arial,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;line-height:1.6\"><h1>TrendEarn Child Safety Standards</h1><p><strong>Last updated: September 23, 2026</strong></p><p>TrendEarn has zero tolerance for child sexual abuse and exploitation (CSAE), child sexual abuse material (CSAM), grooming, sextortion, trafficking, sexualization or other conduct that endangers children.</p><h2>Reporting and response</h2><p>Users can report profiles, posts, comments and messages in the app and submit child-safety concerns through the Safety Center. Reported material is reviewed through TrendEarn's moderation process and may be removed or result in account restrictions. TrendEarn will cooperate with lawful requests and applicable child-safety authorities.</p><h2>User feedback</h2><p>The in-app Safety Center is the dedicated mechanism for safety feedback and reports.</p><h2>Child-safety contact</h2><p>For child-safety concerns, contact TrendEarn at <a href=\"mailto:trendearnsafety@gmail.com\">trendearnsafety@gmail.com</a> or submit a report through the in-app Safety Center. If a child is in immediate danger, contact local emergency or law-enforcement services.</p><p><a href=\"/legal/terms\">Terms & Community Guidelines</a> · <a href=\"/legal/privacy\">Privacy Policy</a> · <a href=\"/account-deletion\">Account Deletion</a></p></body></html>",{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})],
  'GET /account-deletion': [async () => new Response("<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>TrendEarn Account Deletion</title></head><body style=\"font-family:Arial,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;line-height:1.6\"><h1>Delete your TrendEarn account</h1><p>This page lets you request deletion of your TrendEarn account if you cannot use the app. Enter the email address associated with your account.</p><form id=\"f\"><label>Email<br><input id=\"e\" type=\"email\" required style=\"width:100%;padding:12px;margin:8px 0 16px;box-sizing:border-box\"></label><button style=\"padding:12px 18px\" type=\"submit\">Request account deletion</button></form><p id=\"m\"></p><p>Submitting this form records a request only; it does not delete an account automatically. TrendEarn must verify account ownership before any deletion is processed. Do not submit passwords or verification codes. Some records may be retained where legally required for security or fraud prevention.</p><script>document.getElementById('f').onsubmit=async(e)=>{e.preventDefault();const m=document.getElementById('m');m.textContent='Submitting…';try{const r=await fetch('/api/account/delete-request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:document.getElementById('e').value})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Request failed');m.textContent='Your deletion request was submitted.';e.target.reset()}catch(x){m.textContent=x.message||'Could not submit the request.'}}</script></body></html>",{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})],
  'GET /api/creator-support/:creatorId': [requireAppAuth(), async ctx => { const creatorId = String(ctx.params.creatorId || '').trim(); if (!creatorId) return error('Creator is required', 400); const { items } = await db.list('creator_support_interest', { limit: 500 }); const mine = items.filter(item => String(item.creator_id) === creatorId); const ownView = creatorId === String(ctx.user!.userId); return json({ count: mine.length, supporters: ownView ? mine.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0)).map(item => ({ user_id: String(item.supporter_id), name: String(item.supporter_name || 'TrendEarn member'), amount_ngn: Number(item.amount_ngn || 0), created_at: Number(item.created_at || 0), status: String(item.status || 'awaiting_payment_setup') })) : [] }); }],
  'POST /api/creator-support/interest': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { creator_id?: string; amount_ngn?: number }; const creatorId = String(body.creator_id || '').trim(); const amount = Number(body.amount_ngn || 0); if (!creatorId || creatorId === String(ctx.user!.userId)) return error('Choose another TrendEarn creator to support', 400); if (![500, 1000, 3000].includes(amount)) return error('Choose ₦500, ₦1,000 or ₦3,000 monthly', 400); const { items: profiles } = await db.list('profiles', { limit: 500 }); if (!profiles.some(item => String(item.user_id) === creatorId)) return error('Creator profile not found', 404); const { items } = await db.list('creator_support_interest', { limit: 500 }); const existing = items.find(item => String(item.creator_id) === creatorId && String(item.supporter_id) === String(ctx.user!.userId) && Number(item.amount_ngn) === amount && String(item.status) === 'awaiting_payment_setup'); if (existing) return json({ recorded: true, alreadyRecorded: true, paymentActive: false, message: 'Your support interest is already saved. Payments are not active yet.' }); const [id] = await db.add('creator_support_interest', [{ creator_id: creatorId, supporter_id: String(ctx.user!.userId), supporter_name: String(ctx.user!.name || 'TrendEarn member').slice(0, 80), amount_ngn: amount, currency: 'NGN', interval: 'monthly', status: 'awaiting_payment_setup', created_at: Date.now() }]); if (!id) return error('Could not save your support interest', 500); await notifications.send({ userIds: [creatorId], notification: { title: 'New creator supporter', body: String(ctx.user!.name || 'A TrendEarn member') + ' wants to support you when monthly subscriptions launch.' }, data: { kind: 'creator_support_interest', amountNgn: amount } }).catch(() => undefined); return json({ recorded: true, id, paymentActive: false, message: 'Your interest has been saved. No payment was taken.' }); }],
  'GET /api/earnings': [requireAppAuth(), async ctx => { const { items: posts } = await db.list('posts', { limit: 500 }); const mine = posts.filter(item => item.user_id === ctx.user!.userId); const views = mine.reduce((s, p) => s + Number(p.views || 0), 0); const likes = mine.reduce((s, p) => s + Number(p.likes || 0), 0); const shares = mine.reduce((s, p) => s + Number(p.shares || 0), 0); const earnings = Number(((views * 0.001) + (likes * 0.01) + (shares * 0.02)).toFixed(2)); const { items: withdrawals } = await db.list('withdrawals', { limit: 100 }); const mineWithdrawals = withdrawals.filter(item => item.user_id === ctx.user!.userId).sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0)); const pending = mineWithdrawals.filter(item => item.status === 'pending').reduce((s, w) => s + Number(w.amount || 0), 0); return json({ currency: 'USD', views, likes, shares, available: Math.max(0, Number((earnings - pending).toFixed(2))), lifetime: earnings, withdrawals: mineWithdrawals }); }],
  'POST /api/withdrawals': [requireAppAuth(), async ctx => { return error('Withdrawals are temporarily paused while TrendEarn completes payment setup.', 503); const body = (ctx.body || {}) as { amount?: number; method?: string; destination?: string }; const amount = Number(body.amount || 0); const method = String(body.method || '').trim(); const destination = String(body.destination || '').trim(); if (!Number.isFinite(amount) || amount < 10) return error('Minimum withdrawal is $10', 400); if (!method || !destination) return error('Payout method and destination are required', 400); const { items: posts } = await db.list('posts', { limit: 500 }); const mine = posts.filter(item => item.user_id === ctx.user!.userId); const lifetime = Number(((mine.reduce((s, p) => s + Number(p.views || 0), 0) * 0.001) + (mine.reduce((s, p) => s + Number(p.likes || 0), 0) * 0.01) + (mine.reduce((s, p) => s + Number(p.shares || 0), 0) * 0.02)).toFixed(2)); const { items: withdrawals } = await db.list('withdrawals', { limit: 100 }); const pending = withdrawals.filter(w => w.user_id === ctx.user!.userId && w.status === 'pending').reduce((s, w) => s + Number(w.amount || 0), 0); if (amount > lifetime - pending) return error('Insufficient available earnings', 400); const [id] = await db.add('withdrawals', [{ user_id: ctx.user!.userId, amount, method, destination: destination.slice(0, 200), status: 'pending', created_at: Date.now() }]); if (!id) return error('Could not create withdrawal request', 500); return json({ submitted: true, id }); }],
  'GET /api/admin/overview': [requireAppAuth(), async ctx => { const { items: settings } = await db.list('app_settings', { limit: 10 }); const owner = settings.find(item => typeof item.owner_user_id === 'string'); if (!owner || owner.owner_user_id !== ctx.user!.userId) return error('Not authorized', 403); const [{ items: profiles }, { items: posts }, { items: withdrawals }] = await Promise.all([db.list('profiles', { limit: 500 }), db.list('posts', { limit: 500 }), db.list('withdrawals', { limit: 500 })]); return json({ members: new Set(profiles.map(p => p.user_id)).size, posts: posts.length, reels: posts.filter(p => p.kind === 'Reel').length, stories: posts.filter(p => p.kind === 'Story' && Number(p.expires_at || 0) > Date.now()).length, pendingWithdrawals: withdrawals.filter(w => w.status === 'pending').length }); }],
  'POST /api/admin/withdrawals/:id': [requireAppAuth(), async ctx => { const { items: settings } = await db.list('app_settings', { limit: 10 }); const owner = settings.find(item => typeof item.owner_user_id === 'string'); if (!owner || owner.owner_user_id !== ctx.user!.userId) return error('Not authorized', 403); const body = (ctx.body || {}) as { action?: string }; const action = body.action === 'approve' ? 'approved' : body.action === 'reject' ? 'rejected' : ''; if (!action) return error('Invalid action', 400); const { items } = await db.list('withdrawals', { limit: 100 }); const item = items.find(w => w.id === ctx.params.id); if (!item) return error('Withdrawal not found', 404); const ok = await db.update('withdrawals', [{ id: item.id, record: { ...item, status: action, reviewed_at: Date.now() } }]); if (!ok[0]) return error('Could not update withdrawal', 500); await notifications.send({ userIds: [String(item.user_id)], notification: { title: `Withdrawal ${action}`, body: `Your withdrawal request has been ${action}.` }, data: { kind: 'withdrawal', status: action } }).catch(() => undefined); return json({ updated: true }); }],
  'POST /api/calls': [requireAppAuth(), async ctx => { const body = (ctx.body || {}) as { peer_id?: string; action?: string; call_id?: string; signal?: unknown }; const peerId = String(body.peer_id || '').trim(); if (!peerId) return error('Call recipient is required', 400); const callId = String(body.call_id || [ctx.user!.userId, peerId].sort().join(':') + ':' + Date.now()); const payload = { call_id: callId, from_user_id: ctx.user!.userId, action: String(body.action || 'offer'), signal: body.signal }; await notifySubscribers('call', callId, payload); await notifications.send({ userIds: [peerId], notification: { title: 'Incoming TrendEarn call', body: `${ctx.user!.name || 'A friend'} is calling you.` }, data: { kind: 'call', callId } }).catch(() => undefined); return json({ ok: true, callId }); }],
});
