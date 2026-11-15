import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Bookmark, Eye, EyeOff, Menu, Search, UsersRound } from 'lucide-react';
import CreatorInsights from './CreatorInsights';
import RisingCreators from './RisingCreators';
import { api, auth, image, notifications } from '@appdeploy/client';

const styles = ['Classic', 'Afro', 'Glamour', 'Studio', 'Street', 'Royal'];
const PAYMENT_PAUSED = true;

function VerifiedBadge({ large = false, avatar = false }: { large?: boolean; avatar?: boolean }) {
  const className = `verificationBadgeImage${large ? ' large' : ''}${avatar ? ' avatarVerified' : ''}`;
  return <svg className={className} viewBox='0 0 100 100' role='img' aria-label='Verified account' title='Verified account'><polygon points='50,2 57,12 68,7 73,19 86,17 87,30 98,34 91,46 98,57 87,63 88,76 75,78 70,91 58,86 50,98 42,86 29,92 25,79 12,78 13,65 2,58 9,47 2,35 14,29 13,16 26,19 32,7 43,12' fill='#3d94e6' /><path d='M27 51 L43 66 L74 32' fill='none' stroke='#fff' strokeWidth='10' strokeLinecap='round' strokeLinejoin='round' /></svg>;
}
const colors = ['Red', 'Emerald', 'Royal Blue', 'Purple', 'Black', 'White', 'Gold', 'Custom'];

function ageFromBirthDate(value: unknown): number | null {
  const text = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const birth = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(birth.getTime()) || birth.toISOString().slice(0, 10) !== text) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const month = today.getUTCMonth() - birth.getUTCMonth();
  if (month < 0 || (month === 0 && today.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age >= 0 && age <= 130 ? age : null;
}
const outfits = ['Custom outfit', 'African wear', 'Evening gown', 'Classic suit', 'Casual', 'Traditional / Royal'];

function TrendEarnMark() {
  return <svg className="trendEarnMark" viewBox="0 0 64 64" aria-label="TrendEarn logo" role="img"><defs><linearGradient id="trendEarnBlue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#28c7f5" /><stop offset="1" stopColor="#1768e8" /></linearGradient></defs><path d="M14 7h21c14 0 25 11 25 25v1c0 14-11 25-25 25H14C8.5 58 4 53.5 4 48V17C4 11.5 8.5 7 14 7Z" fill="url(#trendEarnBlue)"/><path d="M15 20h27v9h-9v19h-10V29h-8v-9Z" fill="#fff"/><path d="M11 45c10 2 23-1 34-9 4-3 7-6 10-10" fill="none" stroke="#ffd21c" strokeWidth="5" strokeLinecap="round"/><path d="m48 24 8 2-1 8" fill="none" stroke="#ffd21c" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
type View = 'home' | 'reels' | 'create' | 'friends' | 'chats' | 'profile' | 'earnings' | 'owner' | 'saved' | 'insights';
type Post = { id: string; text: string; author: string; likes: number; shares: number; views: number; createdAt?: number; boosts?: number; user_id?: string; commentsCount?: number; kind?: 'Post' | 'Story' | 'Reel'; liked?: boolean; reaction?: string; imageUrl?: string; videoUrl?: string; imagePath?: string; videoPath?: string; avatarUrl?: string; authorVerified?: boolean; promotionStatus?: string; promotedUntil?: number; promotionBudget?: number };
type Comment = { id: string; post_id: string; user_id?: string; parent_id?: string; author: string; text: string; created_at: number; verified?: boolean; imageUrl?: string; imagePath?: string; imageMimeType?: string; reaction?: string; likes?: number; replies?: Comment[] };
type Message = { id?: string; sender_id?: string; recipient_id?: string; from: string; text: string; created_at?: number };
type InboxConversation = { conversation_id: string; other_user_id: string; other_name: string; other_photo_url: string; last_message: string; last_message_at: number; unread_count: number };
type Profile = { id?: string; user_id?: string; display_name?: string; photo_url?: string; bio?: string; country?: string; language?: string; sex?: string; age_visibility?: 'private' | 'show_age' | 'show_birth_month'; age?: number; birth_month?: string; followers?: number; following?: number };
type PublicProfile = { id?: string; user_id: string; display_name: string; photo_url: string; bio?: string; country?: string; language?: string; sex?: string; age?: number; birth_month?: string; verified?: boolean; followers?: number; following?: number }; 

const REACTIONS = [
  { key: 'like', emoji: '👍', label: 'Like' },
  { key: 'love', emoji: '❤️', label: 'Love' },
  { key: 'care', emoji: '🥰', label: 'Care' },
  { key: 'haha', emoji: '😂', label: 'Haha' },
  { key: 'wow', emoji: '😮', label: 'Wow' },
  { key: 'sad', emoji: '😢', label: 'Sad' },
  { key: 'angry', emoji: '😡', label: 'Angry' },
];

function reactionEmoji(reaction?: { key: string; emoji: string }) {
  return reaction?.key === 'love' ? '♥' : (reaction?.emoji || '👍');
}


async function createTrendEarnWatermarkedVideo(source: Blob): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser cannot create a watermarked video download. Please try Chrome on your phone.');
  }
  const sourceUrl = URL.createObjectURL(source);
  const video = document.createElement('video') as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream };
  video.src = sourceUrl;
  video.preload = 'auto';
  video.playsInline = true;
  video.muted = false;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('The video could not be opened for watermarking.'));
      video.load();
    });
    if (!video.videoWidth || !video.videoHeight) throw new Error('The video has no readable picture frames.');

    const scale = Math.min(1, 1920 / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext('2d');
    if (!context || typeof canvas.captureStream !== 'function') {
      throw new Error('This browser does not support watermarked video export. Please try Chrome.');
    }

    const outputStream = canvas.captureStream(30);
    const sourceStream = video.captureStream?.() || video.mozCaptureStream?.();
    if (sourceStream) {
      sourceStream.getAudioTracks().forEach(track => outputStream.addTrack(track));
    }

    const mimeType = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find(type => MediaRecorder.isTypeSupported(type));
    const recorder = mimeType ? new MediaRecorder(outputStream, { mimeType }) : new MediaRecorder(outputStream);
    const chunks: BlobPart[] = [];
    const recording = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => reject(new Error('The watermarked video could not be created. Please try again.'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' }));
    });

    const drawFrame = () => {
      if (recorder.state === 'inactive') return;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const unit = Math.max(0.75, scale);
      const pad = Math.round(12 * unit);
      const fontSize = Math.max(16, Math.round(canvas.width * 0.022));
      const markText = 'TrendEarn';
      context.save();
      context.font = `700 ${fontSize}px Arial, sans-serif`;
      const textWidth = context.measureText(markText).width;
      const markHeight = Math.round(fontSize * 1.65);
      const markWidth = Math.round(textWidth + markHeight + pad * 2.2);
      const x = canvas.width - markWidth - Math.round(canvas.width * 0.025);
      const y = canvas.height - markHeight - Math.round(canvas.height * 0.035);
      context.fillStyle = 'rgba(5, 18, 38, 0.68)';
      context.beginPath();
      context.roundRect(x, y, markWidth, markHeight, Math.round(markHeight / 2));
      context.fill();
      context.fillStyle = '#168de0';
      context.beginPath();
      context.arc(x + markHeight / 2, y + markHeight / 2, markHeight * 0.34, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ffffff';
      context.textBaseline = 'middle';
      context.textAlign = 'center';
      context.font = `700 ${Math.round(fontSize * 0.9)}px Arial, sans-serif`;
      context.fillText('T', x + markHeight / 2, y + markHeight / 2 + 1);
      context.textAlign = 'left';
      context.font = `700 ${fontSize}px Arial, sans-serif`;
      context.fillText(markText, x + markHeight + pad * 0.35, y + markHeight / 2 + 1);
      context.restore();
      if (!video.ended && recorder.state !== 'inactive') requestAnimationFrame(drawFrame);
    };

    recorder.start(250);
    await video.play();
    drawFrame();
    video.addEventListener('ended', () => {
      if (recorder.state !== 'inactive') recorder.stop();
    }, { once: true });
    const result = await recording;
    if (!result.size) throw new Error('The watermarked video export was empty. Please try again.');
    return result;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(sourceUrl);
  }
}

function saveTrendEarnDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function readStoredMediaDownload(postId: string): Promise<{ blob: Blob; filename: string }> {
  const result = await api.get(`/api/posts/${postId}/download`);
  const data = result.data as { content?: string; mimeType?: string; filename?: string };
  if (!data.content) throw new Error('The media file was not returned');
  const binary = atob(data.content);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return {
    blob: new Blob([bytes], { type: data.mimeType || 'application/octet-stream' }),
    filename: data.filename || `trendearn-post-${postId}`
  };
}

const starterPosts: Post[] = [
  { id: 'p1', author: 'Ada', text: 'New portrait drop ✨ Retro style with a modern twist.', likes: 124, shares: 8, views: 1840 },
  { id: 'p2', author: 'Chidi', text: 'Trying a fresh retro-meets-modern look. What do you think?', likes: 89, shares: 5, views: 1215 },
];

function App() {
  const [view, setView] = useState<View>('home');
  const [savedPostIds, setSavedPostIds] = useState<string[]>([]);
  const [user, setUser] = useState<any>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [manualAuthOpen, setManualAuthOpen] = useState(false);
  const [manualMode, setManualMode] = useState<'login' | 'signup'>('login');
  const [manualEmail, setManualEmail] = useState('');
  const [manualPassword, setManualPassword] = useState('');
  const [manualPasswordVisible, setManualPasswordVisible] = useState(false);
  const [profileListOpen, setProfileListOpen] = useState(false);
  const [profileListTitle, setProfileListTitle] = useState('');
  const [profileListItems, setProfileListItems] = useState<PublicProfile[]>([]);
  const [profileListPosts, setProfileListPosts] = useState<Post[]>([]);
  const [profileListBusy, setProfileListBusy] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualCountry, setManualCountry] = useState('');
  const [manualLanguage, setManualLanguage] = useState('English');
  const [manualSex, setManualSex] = useState('');
  const [manualBirthDate, setManualBirthDate] = useState('');
  const [ageGateOpen, setAgeGateOpen] = useState(false);
  const [ageGateBirthDate, setAgeGateBirthDate] = useState('');
  const [ageGateTermsAccepted, setAgeGateTermsAccepted] = useState(false);
  const [ageGateBusy, setAgeGateBusy] = useState(false);
  const [manualAgeVisibility, setManualAgeVisibility] = useState<'private' | 'show_age' | 'show_birth_month'>('private');
  const [manualTermsAccepted, setManualTermsAccepted] = useState(false);
  const [manualAuthBusy, setManualAuthBusy] = useState(false);
  const [profileName, setProfileName] = useState('Your profile');
  const [profileBio, setProfileBio] = useState('');
  const [profileFollowersCount, setProfileFollowersCount] = useState(0);
  const [profileFollowingCount, setProfileFollowingCount] = useState(0);
  const [profileCountry, setProfileCountry] = useState('');
  const [profileLanguage, setProfileLanguage] = useState('English');
  const [profileSex, setProfileSex] = useState('');
  const [profileAgeVisibility, setProfileAgeVisibility] = useState<'private' | 'show_age' | 'show_birth_month'>('private');
  const [profileAge, setProfileAge] = useState<number | null>(null);
  const [profileBirthMonth, setProfileBirthMonth] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);
  const [profilePhotoName, setProfilePhotoName] = useState('');
  const [profilePhotoPreview, setProfilePhotoPreview] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileTab, setProfileTab] = useState<'videos' | 'gifts' | 'exclusive'>('videos');
  const [posts, setPosts] = useState<Post[]>(starterPosts);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<PublicProfile | null>(null);
  const [selectedProfilePosts, setSelectedProfilePosts] = useState<Post[]>([]);
  const [profileDetailBusy, setProfileDetailBusy] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState('');
  const [selectedStyle, setSelectedStyle] = useState('Classic');
  const [selectedColor, setSelectedColor] = useState('Emerald');
  const [selectedOutfit, setSelectedOutfit] = useState('Custom outfit');
  const [description, setDescription] = useState('');
  const [referencePhotos, setReferencePhotos] = useState<File[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState('');
  const [generatedImagePath, setGeneratedImagePath] = useState('');
  const [verificationStatus, setVerificationStatus] = useState<{ verified: boolean; legacy?: boolean; subscribed?: boolean; monthlyAmountNgn?: number }>({ verified: false });
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [promotionOpen, setPromotionOpen] = useState<Post | null>(null);
  const [promotionAmount, setPromotionAmount] = useState('1000');
  const [promotionDays, setPromotionDays] = useState('3');
  const [promotionBusy, setPromotionBusy] = useState(false);
  const [promotionMode, setPromotionMode] = useState<'boost' | 'collab' | 'featured'>('boost');
  const [subscriptionTarget, setSubscriptionTarget] = useState<{ userId: string; name: string; verified?: boolean } | null>(null);
  const [subscriptionAmount, setSubscriptionAmount] = useState(1000);
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [creatorSupport, setCreatorSupport] = useState<{ count: number; supporters: Array<{ user_id: string; name: string; amount_ngn: number; created_at: number; status: string }> }>({ count: 0, supporters: [] });
  const [aiMode, setAiMode] = useState<'portrait' | 'image'>('portrait');
  const [chatText, setChatText] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [inbox, setInbox] = useState<InboxConversation[]>([]);
  const [selectedChatUserId, setSelectedChatUserId] = useState('');
  const [chatReturnView, setChatReturnView] = useState<View>('home');
  const [chatReturnProfile, setChatReturnProfile] = useState<PublicProfile | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [friends, setFriends] = useState<string[]>([]);
  const [friendStates, setFriendStates] = useState<Record<string, 'none' | 'pending_sent' | 'pending_received' | 'friends'>>({});
  const [followedIds, setFollowedIds] = useState<string[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<Array<{ id: string; requester_id: string; display_name: string; photo_url: string }>>([]);
  const [analyticsPost, setAnalyticsPost] = useState<Post | null>(null);
  const [visitorStats, setVisitorStats] = useState<{ uniqueMembers: number; totalVisits: number } | null>(null);
  const [reelFile, setReelFile] = useState<File | null>(null);
  const [reelPreview, setReelPreview] = useState('');
  const [reelCaption, setReelCaption] = useState('');
  const [reelUploading, setReelUploading] = useState(false);
  const [storyFile, setStoryFile] = useState<File | null>(null);
  const [storyPreview, setStoryPreview] = useState('');
  const [storyUploading, setStoryUploading] = useState(false);
  const [stories, setStories] = useState<Post[]>([]);
  const [storyViewer, setStoryViewer] = useState<Post | null>(null);
  const [timelinePhoto, setTimelinePhoto] = useState<File | null>(null);
  const [timelinePhotoPreview, setTimelinePhotoPreview] = useState('');
  const [timelineText, setTimelineText] = useState('');
  const [timelinePosting, setTimelinePosting] = useState(false);
  const [comments, setComments] = useState<Record<string, Comment[]>>({});
  const [expandedReelComments, setExpandedReelComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentBusy, setCommentBusy] = useState<Record<string, boolean>>({});
  const [commentReplyTo, setCommentReplyTo] = useState<Record<string, string | undefined>>({});
  const [commentImages, setCommentImages] = useState<Record<string, File | null>>({});
  const [commentImagePreviews, setCommentImagePreviews] = useState<Record<string, string>>({});
  const [commentReactions, setCommentReactions] = useState<Record<string, string>>({});
  const [earnings, setEarnings] = useState<any>(null);
  const [earningsBusy, setEarningsBusy] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState('Bank transfer');
  const [withdrawDestination, setWithdrawDestination] = useState('');
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('default');
  const [localNotifications, setLocalNotifications] = useState<Array<{ id: string; title: string; body: string; kind: 'friend' | 'system' | 'owner'; unread: boolean }>>([]);
  const [ownerMode, setOwnerMode] = useState(false);
  const [ownerLoading, setOwnerLoading] = useState(false);
  const [ownerAuthorized, setOwnerAuthorized] = useState(false);
  const [timelineNotice, setTimelineNotice] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState<'privacy' | 'terms' | 'community' | 'child-safety' | null>(null);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [safetyCategory, setSafetyCategory] = useState('Child safety concern');
  const [safetyDetails, setSafetyDetails] = useState('');
  const [safetyBusy, setSafetyBusy] = useState(false);
  const [adminReports, setAdminReports] = useState<any[]>([]);
  const [adminFeedback, setAdminFeedback] = useState<any[]>([]);
  const [adminDeletionRequests, setAdminDeletionRequests] = useState<any[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [deletionBusy, setDeletionBusy] = useState(false);

  const countries = ['Nigeria', 'Ghana', 'Kenya', 'South Africa', 'United Kingdom', 'United States', 'Canada', 'France', 'Germany', 'Italy', 'Spain', 'Netherlands', 'Ireland', 'Australia', 'India', 'Brazil', 'Japan', 'China', 'United Arab Emirates', 'Other'];
  const languages = ['English', 'French', 'Spanish', 'Portuguese', 'Arabic', 'Hausa', 'Igbo', 'Yoruba', 'Swahili', 'German', 'Italian', 'Dutch', 'Hindi', 'Chinese', 'Japanese', 'Other'];
  const sexes = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];
  const [ownerSummary, setOwnerSummary] = useState<{ uniqueMembers: number; totalVisits: number; userCount: number } | null>(null);
  const knownFriendRequestIds = useRef<Set<string> | null>(null);
  const knownOwnerNotificationIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user) { setSavedPostIds([]); return; }
    const saveKey = `trendearn-saved-${String(user.id || user.userId || user.email || 'guest')}`;
    const readSavedPosts = () => {
      try {
        const ids = JSON.parse(localStorage.getItem(saveKey) || '[]');
        setSavedPostIds(Array.isArray(ids) ? ids.map(String) : []);
      } catch { setSavedPostIds([]); }
    };
    readSavedPosts();
    const handleSavedChange = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail;
      if (Array.isArray(ids)) setSavedPostIds(ids.map(String));
      else readSavedPosts();
    };
    window.addEventListener('trendearn-saved-change', handleSavedChange);
    return () => window.removeEventListener('trendearn-saved-change', handleSavedChange);
  }, [user]);

  useEffect(() => {
    const loadPublicDiscovery = async () => {
      try {
        const [profileResult, postResult, storyResult] = await Promise.all([api.get('/api/profiles'), api.get('/api/posts'), api.get('/api/stories')]);
        setProfiles((profileResult.data?.profiles || []) as PublicProfile[]);
        const remote = (postResult.data?.posts || []) as Array<Record<string, unknown>>;
        const mapped: Post[] = remote.map(item => ({ id: String(item.id), user_id: typeof item.user_id === 'string' ? item.user_id : undefined, text: String(item.text || ''), author: String(item.author || 'TrendEarn User'), likes: Number(item.likes || 0), shares: Number(item.shares || 0), views: Number(item.views || 0), createdAt: Number(item.created_at || 0) || undefined, boosts: Number(item.boosts || 0), commentsCount: Number(item.commentsCount || item.comments_count || 0), kind: item.kind === 'Story' || item.kind === 'Reel' ? item.kind : 'Post', imageUrl: typeof item.image_url === 'string' ? item.image_url : undefined, videoUrl: typeof item.video_url === 'string' ? item.video_url : undefined, imagePath: typeof item.image_path === 'string' ? item.image_path : undefined, videoPath: typeof item.video_path === 'string' ? item.video_path : undefined, avatarUrl: typeof item.avatar_url === 'string' ? item.avatar_url : undefined, authorVerified: Boolean(item.author_verified), promotionStatus: typeof item.promotion_status === 'string' ? item.promotion_status : undefined, promotedUntil: Number(item.promoted_until || 0) || undefined, promotionBudget: Number(item.promotion_budget || 0) || undefined }));
        if (mapped.length) setPosts(mapped.filter(item => item.kind !== 'Story'));
        const storyItems = (storyResult.data?.stories || []) as Array<Record<string, unknown>>;
        setStories(storyItems.map(item => ({ id: String(item.id), user_id: String(item.user_id || ''), text: String(item.text || ''), author: String(item.author || 'TrendEarn User'), likes: Number(item.likes || 0), shares: Number(item.shares || 0), views: Number(item.views || 0), kind: 'Story' as const, imageUrl: typeof item.image_url === 'string' ? item.image_url : undefined, videoUrl: typeof item.video_url === 'string' ? item.video_url : undefined, imagePath: typeof item.image_path === 'string' ? item.image_path : undefined, videoPath: typeof item.video_path === 'string' ? item.video_path : undefined, avatarUrl: typeof item.avatar_url === 'string' ? item.avatar_url : undefined } as Post)));
      } catch {
        /* Public discovery can retry after sign-in. */
      }
    };
    loadPublicDiscovery();
    let active = true;
    Promise.all([
      auth.getUser().catch(() => null),
      api.get('/api/manual-session').then(result => result.data?.user || null).catch(() => null),
    ]).then(async ([socialUser, manualUser]) => {
      if (!active) return;
      const currentUser = socialUser || manualUser;
      if (currentUser) {
        try {
          const profileResult = await api.get('/api/profile');
          const age = ageFromBirthDate(profileResult.data?.birth_date);
          if (age !== null && age < 18) {
            if (socialUser) await auth.signOut().catch(() => undefined);
            else await api.post('/api/manual-logout').catch(() => undefined);
            if (active) { setUser(null); setToast('TrendEarn is for adults aged 18 and over. This account cannot access the app.'); }
          } else if (active) {
            setUser(currentUser);
            if (age === null) { setAgeGateOpen(true); setAgeGateTermsAccepted(false); }
          }
        } catch {
          if (active) { setUser(currentUser); setAgeGateOpen(true); setAgeGateTermsAccepted(false); }
        }
      } else if (active) setUser(null);
      if (active) setLoadingUser(false);
    }).catch(() => { if (active) setLoadingUser(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setOwnerAuthorized(false);
    setOwnerMode(false);
    setOwnerSummary(null);
    setVisitorStats(null);
    if (!user) return;
    api.post('/api/visits').catch(() => undefined);
    api.get('/api/messages/inbox').then(result => setInbox((result.data?.conversations || []) as InboxConversation[])).catch(() => undefined);
    api.get('/api/blocks').then(result => setBlockedIds((result.data?.blockedIds || []) as string[])).catch(() => undefined);
    api.get('/api/owner/status').then(async result => { const isOwner = Boolean(result.data?.isOwner); setOwnerAuthorized(isOwner); if (isOwner) await loadOwnerNotifications(); }).catch(() => setOwnerAuthorized(false));
    api.get('/api/profile').then(async result => {
      const profile = result.data as Profile;
      const placeholders = new Set(['TrendEarn User', 'TrendEarn member', 'RetroFriend', 'Your profile']);
      const profileIsPlaceholder = !profile.display_name || placeholders.has(profile.display_name.trim());
      const realName = user.name?.trim() || (!profileIsPlaceholder ? profile.display_name : '');
      if (realName) setProfileName(realName);
      setProfileBio(profile.bio || '');
      setProfileFollowersCount(Number(profile.followers || 0));
      setProfileFollowingCount(Number(profile.following || 0));
      if (profile.photo_url) setProfilePhotoUrl(profile.photo_url);
      if (profileIsPlaceholder && user.name?.trim()) {
        await api.post('/api/profile', { display_name: user.name.trim(), bio: profile.bio || undefined });
      }
    }).catch(() => undefined);
    api.get('/api/profiles').then(result => setProfiles((result.data?.profiles || []) as PublicProfile[])).catch(() => undefined);
    api.get('/api/follows').then(result => setFollowedIds((result.data?.followingIds || []) as string[])).catch(() => undefined);
    api.get('/api/friends').then(result => {
      const ids = (result.data?.friendIds || []) as string[];
      setFriends(ids);
      setFriendStates(prev => ({ ...prev, ...Object.fromEntries(ids.map(id => [id, 'friends'])) }));
    }).catch(() => undefined);
    api.get('/api/friend-requests').then(result => {
      const outgoing = (result.data?.outgoingIds || []) as string[];
      const incoming = (result.data?.incoming || []) as Array<{ id: string; requester_id: string; display_name: string; photo_url: string }>;
      const currentIds = new Set(incoming.map(item => String(item.id)));
      const previousIds = knownFriendRequestIds.current;
      const newlyArrived = previousIds ? incoming.filter(item => !previousIds.has(String(item.id))) : [];
      knownFriendRequestIds.current = currentIds;
      setIncomingRequests(incoming);
      setFriendStates(prev => ({ ...prev, ...Object.fromEntries(outgoing.map(id => [id, 'pending_sent'])), ...Object.fromEntries(incoming.map(item => [item.requester_id, 'pending_received'])) }));
      if (newlyArrived.length) setToast(`🔔 ${newlyArrived[0].display_name} sent you a friend request`);
    }).catch(() => undefined);
    api.get('/api/posts').then(result => {
      const remote = (result.data?.posts || []) as Array<Record<string, unknown>>;
      const mapped: Post[] = remote.map(item => ({ id: String(item.id), user_id: typeof item.user_id === 'string' ? item.user_id : undefined, text: String(item.text || ''), author: String(item.author || 'TrendEarn User'), likes: Number(item.likes || 0), shares: Number(item.shares || 0), views: Number(item.views || 0), createdAt: Number(item.created_at || 0) || undefined, boosts: Number(item.boosts || 0), commentsCount: Number(item.commentsCount || item.comments_count || 0), kind: item.kind === 'Story' || item.kind === 'Reel' ? item.kind : 'Post', imageUrl: typeof item.image_url === 'string' ? item.image_url : undefined, videoUrl: typeof item.video_url === 'string' ? item.video_url : undefined, imagePath: typeof item.image_path === 'string' ? item.image_path : undefined, videoPath: typeof item.video_path === 'string' ? item.video_path : undefined, avatarUrl: typeof item.avatar_url === 'string' ? item.avatar_url : undefined, authorVerified: Boolean(item.author_verified), promotionStatus: typeof item.promotion_status === 'string' ? item.promotion_status : undefined, promotedUntil: Number(item.promoted_until || 0) || undefined, promotionBudget: Number(item.promotion_budget || 0) || undefined }));
      if (mapped.length) setPosts(prev => [...mapped.filter(item => item.kind !== 'Story'), ...prev.filter(p => !mapped.some(m => m.id === p.id) && p.kind !== 'Story')]);
      api.get('/api/my-reactions').then(result => {
        const reactions = (result.data?.reactions || {}) as Record<string, string>;
        setPosts(prev => prev.map(post => reactions[post.id] ? { ...post, liked: true, reaction: reactions[post.id] } : post));
      }).catch(() => undefined);
    }).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    if (!user || !ownerAuthorized) return;
    let active = true;
    loadOwnerNotifications();
    const interval = window.setInterval(() => { if (active) loadOwnerNotifications(); }, 15000);
    return () => { active = false; window.clearInterval(interval); };
  }, [user, ownerAuthorized]);

  useEffect(() => {
    if (!user) return;
    refreshVerificationStatus();
    handlePaymentReturn();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    notifications.getEnvironment().then(env => { if (active) setNotificationPermission(env.isSupported ? env.permission : 'unsupported'); }).catch(() => undefined);
    const off = notifications.onMessage(payload => {
      const title = payload.notification?.title || 'TrendEarn notification';
      const body = payload.notification?.body || 'You have a new update.';
      const pushKind = String((payload as any).data?.kind || '') === 'new_user_signup' ? 'owner' : 'system';
      setLocalNotifications(prev => [{ id: `push-${Date.now()}`, title, body, kind: pushKind, unread: true }, ...prev].slice(0, 30));
    });
    return () => { active = false; off(); };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const refreshInbox = () => api.get('/api/messages/inbox').then(result => setInbox((result.data?.conversations || []) as InboxConversation[])).catch(() => undefined);
    refreshInbox();
    const inboxTimer = window.setInterval(refreshInbox, 10000);
    return () => window.clearInterval(inboxTimer);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const refreshRequests = () => api.get('/api/friend-requests').then(result => {
      const incoming = (result.data?.incoming || []) as Array<{ id: string; requester_id: string; display_name: string; photo_url: string }>;
      const currentIds = new Set(incoming.map(item => String(item.id)));
      const previousIds = knownFriendRequestIds.current;
      const newlyArrived = previousIds ? incoming.filter(item => !previousIds.has(String(item.id))) : [];
      knownFriendRequestIds.current = currentIds;
      setIncomingRequests(incoming);
      setFriendStates(prev => ({ ...prev, ...Object.fromEntries(incoming.map(item => [item.requester_id, 'pending_received'])) }));
      if (newlyArrived.length) setToast(`🔔 ${newlyArrived[0].display_name} sent you a friend request`);
    }).catch(() => undefined);
    const timer = window.setInterval(refreshRequests, 10000);
    return () => window.clearInterval(timer);
  }, [user]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => () => {
    if (profilePhotoPreview.startsWith('blob:')) URL.revokeObjectURL(profilePhotoPreview);
    if (reelPreview.startsWith('blob:')) URL.revokeObjectURL(reelPreview);
    if (timelinePhotoPreview.startsWith('blob:')) URL.revokeObjectURL(timelinePhotoPreview);
  }, [profilePhotoPreview, reelPreview, timelinePhotoPreview]);

  const displayName = useMemo(() => user?.name || profileName || 'TrendEarn User', [user, profileName]);
  const currentAvatar = profilePhotoPreview || profilePhotoUrl;
  const myProfilePosts = useMemo(() => posts.filter(post => String(post.user_id || '') === String(user?.id || user?.userId || '') || post.author === displayName), [posts, user, displayName]);
  const profileFollowers = profileFollowersCount;
  const profileFollowing = profileFollowingCount;
  const isVerified = Boolean(verificationStatus.verified);
  const unreadOtherCount = localNotifications.filter(n => n.unread && n.kind !== 'friend').length;
  const unreadMessageCount = inbox.reduce((total, conversation) => total + Math.max(0, Number(conversation.unread_count || 0)), 0);

  async function signIn() {
    setAuthBusy(true);
    try {
      const result = await auth.signIn();
      const profileResult = await api.get('/api/profile');
      const age = ageFromBirthDate(profileResult.data?.birth_date);
      if (age !== null && age < 18) {
        await auth.signOut().catch(() => undefined);
        setUser(null);
        setToast('TrendEarn is for adults aged 18 and over. This account cannot access the app.');
        return;
      }
      setUser(result.user);
      setProfileName(result.user.name?.trim() || 'TrendEarn User');
      if (age === null) { setAgeGateOpen(true); setAgeGateTermsAccepted(false); setToast('Please confirm you are 18 or older to continue.'); }
      else setToast('Welcome to TrendEarn!');
      setTimelineNotice(true);
      window.setTimeout(() => setTimelineNotice(false), 5000);
    } catch (e: any) {
      if (e?.code === 'popup_blocked') setToast('Please allow popups to sign in.');
      else if (e?.code !== 'popup_closed') setToast(e?.message || 'Sign-in could not be completed.');
    } finally { setAuthBusy(false); }
  }

  async function submitAgeGate() {
    if (!ageGateBirthDate) { setToast('Please enter your date of birth.'); return; }
    const age = ageFromBirthDate(ageGateBirthDate);
    if (age === null) { setToast('Please enter a valid date of birth.'); return; }
    if (age < 18) {
      await auth.signOut().catch(() => undefined);
      await api.post('/api/manual-logout').catch(() => undefined);
      setUser(null);
      setAgeGateOpen(false);
      setAgeGateBirthDate('');
      setToast('TrendEarn is for adults aged 18 and over. You cannot create or use an account yet.');
      return;
    }
    if (!ageGateTermsAccepted) { setToast('Please accept the Terms and Community Guidelines to continue.'); return; }
    setAgeGateBusy(true);
    try {
      await api.post('/api/profile/age-verification', { birth_date: ageGateBirthDate, terms_accepted: true });
      setAgeGateOpen(false);
      setAgeGateBirthDate('');
      setAgeGateTermsAccepted(false);
      setToast('Age confirmed. Welcome to TrendEarn!');
    } catch (e: any) { setToast(e?.message || 'Age confirmation could not be saved. Please try again.'); }
    finally { setAgeGateBusy(false); }
  }

  async function manualSubmit() {
    const email = manualEmail.trim().toLowerCase();
    if (!email) { setToast('Please enter your email address.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setToast('Please enter a valid email address.'); return; }
    if (manualPassword.length < 8) { setToast('Password must be at least 8 characters.'); return; }
    if (manualMode === 'signup' && !manualName.trim()) { setToast('Please enter your name.'); return; }
    setManualAuthBusy(true);
    try {
      const endpoint = manualMode === 'signup' ? '/api/manual-signup' : '/api/manual-login';
      if (manualMode === 'signup') {
      if (!manualCountry) { setToast('Please choose your country.'); return; }
      if (!manualLanguage) { setToast('Please choose your language.'); return; }
      if (!manualSex) { setToast('Please choose your sex.'); return; }
      if (!manualBirthDate) { setToast('Please enter your date of birth.'); return; }
      const birth = new Date(`${manualBirthDate}T00:00:00`);
      const now = new Date();
      let age = now.getFullYear() - birth.getFullYear();
      const month = now.getMonth() - birth.getMonth();
      if (month < 0 || (month === 0 && now.getDate() < birth.getDate())) age -= 1;
      if (!Number.isFinite(age) || age < 18) { setToast('TrendEarn is for adults aged 18 and over.'); return; }
    }
    if (manualMode === 'signup' && !manualTermsAccepted) { setToast('Please accept the Terms and Community Guidelines before creating your account.'); return; }
    const payload = manualMode === 'signup'
      ? { email, password: manualPassword, display_name: manualName.trim(), country: manualCountry, language: manualLanguage, sex: manualSex, birth_date: manualBirthDate, age_visibility: manualAgeVisibility, terms_accepted: manualTermsAccepted }
      : { email, password: manualPassword };
      const result = await api.post(endpoint, payload);
      const nextUser = result.data?.user;
      if (!nextUser) throw new Error('No account session was returned');
      setUser(nextUser);
      setProfileName(nextUser.name?.trim() || 'TrendEarn User');
      setTimelineNotice(true);
      window.setTimeout(() => setTimelineNotice(false), 5000);
      setManualPassword('');
      setManualAuthOpen(false);
      setToast(manualMode === 'signup' ? 'Account created. Welcome to TrendEarn!' : 'Welcome back!');
    } catch (e: any) {
      setToast(e?.message || 'Could not complete sign-in');
    } finally { setManualAuthBusy(false); }
  }

  async function reportContent(targetType: 'post' | 'profile' | 'comment' | 'message', targetId: string) {
    if (!user) { setToast('Sign in to report content.'); return; }
    const reason = window.prompt('Why are you reporting this?');
    if (!reason?.trim()) return;
    try { await api.post('/api/reports', { target_type: targetType, target_id: targetId, reason: reason.trim() }); setToast('Report submitted. Thank you for helping keep TrendEarn safe.'); } catch (e: any) { setToast(e?.message || 'Report could not be submitted'); }
  }

  async function toggleBlockUser(profile: PublicProfile) {
    if (!user || String(profile.user_id) === String(user.id || user.userId)) return;
    const blocked = blockedIds.includes(String(profile.user_id));
    if (!blocked && !window.confirm(`Block ${profile.display_name}? They will be hidden from your TrendEarn feed.`)) return;
    try {
      if (blocked) { await api.delete(`/api/blocks/${profile.user_id}`); setBlockedIds(prev => prev.filter(id => id !== String(profile.user_id))); setToast(`${profile.display_name} unblocked`); }
      else { await api.post(`/api/blocks/${profile.user_id}`); setBlockedIds(prev => [...prev, String(profile.user_id)]); setSelectedProfile(null); setToast(`${profile.display_name} blocked`); }
    } catch (e: any) { setToast(e?.message || 'Block action could not be completed'); }
  }

  async function submitSafetyFeedback() {
    if (!user || safetyBusy) return;
    const details = safetyDetails.trim();
    if (!details) { setToast('Please describe the concern.'); return; }
    setSafetyBusy(true);
    try { await api.post('/api/safety-feedback', { category: safetyCategory, details }); setSafetyDetails(''); setSafetyOpen(false); setToast('Safety feedback submitted. Thank you.'); }
    catch (e: any) { setToast(e?.message || 'Safety feedback could not be submitted'); }
    finally { setSafetyBusy(false); }
  }

  async function loadAdminModeration() {
    if (!ownerAuthorized) return;
    try { const [reports, feedback, deletions] = await Promise.all([api.get('/api/admin/reports'), api.get('/api/admin/safety-feedback'), api.get('/api/admin/deletion-requests')]); setAdminReports(reports.data?.reports || []); setAdminFeedback(feedback.data?.feedback || []); setAdminDeletionRequests(deletions.data?.requests || []); }
    catch (e: any) { setToast(e?.message || 'Moderation queue could not be loaded'); }
  }

  async function reviewDeletionRequest(request: any, action: 'verify' | 'complete' | 'reject') {
    const label = action === 'verify' ? 'confirm you have independently verified account ownership' : action === 'complete' ? 'confirm the account deletion was actually completed' : 'reject this deletion request';
    if (!window.confirm(`Please ${label}. Continue?`)) return;
    try { await api.post(`/api/admin/deletion-requests/${request.id}`, { action }); setToast(action === 'verify' ? 'Ownership marked verified. You must now process the deletion separately.' : action === 'complete' ? 'Request marked processed.' : 'Deletion request rejected.'); await loadAdminModeration(); }
    catch (e: any) { setToast(e?.message || 'Deletion request could not be updated'); }
  }

  async function moderateReport(report: any, action: 'resolve' | 'dismiss' | 'remove') {
    try { await api.post(`/api/admin/reports/${report.id}`, { action }); setToast(`Report ${action === 'remove' ? 'actioned and content removed' : action + 'd'}`); await loadAdminModeration(); }
    catch (e: any) { setToast(e?.message || 'Moderation action could not be completed'); }
  }

  async function deleteAccount() {
    if (!user || deletionBusy) return;
    if (!window.confirm('Delete your TrendEarn account and associated app data? This cannot be undone.')) return;
    setDeletionBusy(true);
    try { await api.post('/api/account/delete'); await api.post('/api/manual-logout').catch(() => undefined); await auth.signOut().catch(() => undefined); setUser(null); setOwnerAuthorized(false); setOwnerMode(false); setToast('Your TrendEarn account and associated app data have been deleted.'); }
    catch (e: any) { setToast(e?.message || 'Account deletion could not be completed'); }
    finally { setDeletionBusy(false); }
  }

  async function signOut() {
    await auth.signOut().catch(() => undefined);
    await api.post('/api/manual-logout').catch(() => undefined);
    setUser(null);
    setOwnerAuthorized(false);
    setOwnerMode(false);
    setProfilePhotoUrl('');
    setProfilePhotoPreview('');
    setToast('Signed out');
  }

  function chooseProfilePhoto(file: File | null) {
    if (profilePhotoPreview.startsWith('blob:')) URL.revokeObjectURL(profilePhotoPreview);
    setProfilePhoto(file);
    setProfilePhotoName(file?.name || '');
    setProfilePhotoPreview(file ? URL.createObjectURL(file) : '');
  }

  async function fileAsUpload(file: File) {
    const prepared = await image.resizeIfNeeded(file);
    return prepared;
  }

  function chooseReel(file: File | null) {
    if (reelPreview.startsWith('blob:')) URL.revokeObjectURL(reelPreview);
    setReelFile(file);
    setReelPreview(file ? URL.createObjectURL(file) : '');
  }

  function chooseStory(file: File | null) {
    if (storyPreview.startsWith('blob:')) URL.revokeObjectURL(storyPreview);
    setStoryFile(file);
    setStoryPreview(file ? URL.createObjectURL(file) : '');
  }

  function chooseTimelinePhoto(file: File | null) {
    if (timelinePhotoPreview.startsWith('blob:')) URL.revokeObjectURL(timelinePhotoPreview);
    setTimelinePhoto(file);
    setTimelinePhotoPreview(file ? URL.createObjectURL(file) : '');
  }

  async function compressImageForPost(file: File) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) { bitmap.close(); throw new Error('Could not prepare the image'); }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    let quality = 0.72;
    let blob: Blob | null = null;
    while (quality >= 0.45) {
      blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= 500 * 1024) break;
      quality -= 0.08;
    }
    if (!blob || blob.size > 500 * 1024) throw new Error('Please choose a smaller photo.');
    return fileAsBase64(new File([blob], 'trendearn-post.jpg', { type: 'image/jpeg' }));
  }

  async function fileAsBase64(file: File) {
    return await new Promise<{ data: string; mimeType: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        resolve({ data: result.includes(',') ? result.split(',')[1] : result, mimeType: file.type || 'video/mp4' });
      };
      reader.onerror = () => reject(new Error('Could not read the selected video'));
      reader.readAsDataURL(file);
    });
  }

  async function uploadStory() {
    if (!user) { setToast('Sign in to post a Story.'); return; }
    if (!storyFile) { setToast('Choose a photo or video for your Story first.'); return; }
    if (!storyFile.type.startsWith('image/') && !storyFile.type.startsWith('video/')) { setToast('Please choose a photo or video.'); return; }
    const maxRawBytes = 650 * 1024;
    if (storyFile.type.startsWith('video/') && storyFile.size > maxRawBytes) { setToast('For reliable Story posting, please choose a video under 650 KB. Photos are compressed automatically.'); return; }
    setStoryUploading(true);
    try {
      const upload = storyFile.type.startsWith('image/') ? await compressImageForPost(storyFile) : await fileAsBase64(storyFile);
      const decodedBytes = Math.floor((upload.data.length * 3) / 4);
      if (decodedBytes > maxRawBytes) { setToast('This Story is still too large. Please choose a smaller photo or video.'); return; }
      const media = await api.post('/api/post-media', { media: upload, kind: 'Story' }); const stored = media.data as { url: string; path: string; mimeType: string }; const result = await api.post('/api/posts', { kind: 'Story', text: 'My TrendEarn Story ✨', author: displayName, image_url: storyFile.type.startsWith('image/') ? stored.url : undefined, image_path: storyFile.type.startsWith('image/') ? stored.path : undefined, image_mime_type: storyFile.type.startsWith('image/') ? stored.mimeType : undefined, video_url: storyFile.type.startsWith('video/') ? stored.url : undefined, video_path: storyFile.type.startsWith('video/') ? stored.path : undefined, video_mime_type: storyFile.type.startsWith('video/') ? stored.mimeType : undefined, avatar_url: currentAvatar || undefined }); const saved = result.data as { id?: string }; const localStory = { id: saved.id || String(Date.now()), user_id: user?.id || user?.userId, author: displayName, text: 'My TrendEarn Story ✨', likes: 0, shares: 0, views: 0, kind: 'Story' as const, imageUrl: storyFile.type.startsWith('image/') ? stored.url : undefined, videoUrl: storyFile.type.startsWith('video/') ? stored.url : undefined, imagePath: storyFile.type.startsWith('image/') ? stored.path : undefined, videoPath: storyFile.type.startsWith('video/') ? stored.path : undefined, avatarUrl: currentAvatar || undefined } as Post; setStories(prev => [localStory, ...prev]); chooseStory(null);
      setToast('Story posted successfully — it will expire after 24 hours.');
    } catch (e: any) {
      const message = String(e?.message || 'Story upload failed. Please check your connection and try again.');
      setToast(message.includes('413') || message.toLowerCase().includes('too large') ? 'Story upload was too large. Photos are compressed automatically; please use a smaller video.' : message);
    } finally { setStoryUploading(false); }
  }

  async function createTimelinePost() {
    if (!user) { setToast('Sign in to create a timeline post.'); return; }
    const text = timelineText.trim();
    if (!timelinePhoto && !text) { setToast('Add a photo or write some text before posting.'); return; }
    if (timelinePhoto && !timelinePhoto.type.startsWith('image/')) { setToast('Timeline posts require an image.'); return; }
    setTimelinePosting(true);
    try {
      let media: { url: string; path: string; mimeType: string } | null = null;
      if (timelinePhoto) {
        const upload = await compressImageForPost(timelinePhoto);
        const result = await api.post('/api/post-media', { media: upload, kind: 'Post' });
        media = result.data as { url: string; path: string; mimeType: string };
      }
      const result = await api.post('/api/posts', { kind: 'Post', text: text || '📷 Photo post', author: displayName, image_url: media?.url, image_path: media?.path, image_mime_type: media?.mimeType, avatar_url: currentAvatar || undefined });
      const saved = result.data as { id?: string };
      const localPost: Post = { id: saved.id || String(Date.now()), user_id: user?.id || user?.userId, author: displayName, text: text || '📷 Photo post', likes: 0, shares: 0, views: 0, kind: 'Post', imageUrl: media?.url, imagePath: media?.path, avatarUrl: currentAvatar || undefined };
      setPosts(prev => [localPost, ...prev]);
      chooseTimelinePhoto(null);
      setTimelineText('');
      setToast('Timeline post published successfully');
      setView('home');
    } catch (e: any) {
      setToast(e?.message || 'Timeline post could not be published');
    } finally { setTimelinePosting(false); }
  }

  async function uploadReel() {
    if (!user) { setToast('Sign in to upload a Reel.'); return; }
    if (!reelFile) { setToast('Choose a video for your Reel first.'); return; }
    if (!reelFile.type.startsWith('video/')) { setToast('Please choose a video file.'); return; }
    if (reelFile.size > 9 * 1024 * 1024) { setToast('Please choose a video up to 9 MB.'); return; }
    setReelUploading(true);
    try {
      const upload = await fileAsBase64(reelFile);
      const result = await api.post('/api/reels', { video: upload, caption: reelCaption.trim() });
      const saved = result.data as { id?: string; videoUrl?: string };
      const localReel: Post = { id: saved.id || String(Date.now()), user_id: user?.id || user?.userId, author: displayName, text: reelCaption.trim() || 'My new TrendEarn Reel ✨', likes: 0, shares: 0, views: 0, kind: 'Reel', videoUrl: saved.videoUrl || reelPreview, avatarUrl: currentAvatar || undefined };
      setPosts(prev => [localReel, ...prev]);
      setReelFile(null);
      if (reelPreview.startsWith('blob:')) URL.revokeObjectURL(reelPreview);
      setReelPreview('');
      setReelCaption('');
      setToast('Reel uploaded successfully');
    } catch (e: any) {
      const message = String(e?.message || 'Reel upload failed. Please check your network and try again.');
      setToast(message.includes('413') || message.toLowerCase().includes('too large') ? 'This video exceeds the 9 MB upload limit. Please choose a smaller clip or compress it and try again.' : message);
    } finally { setReelUploading(false); }
  }

  async function resolveCreatorProfile(post: Post): Promise<PublicProfile | null> {
    const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
    if (post.user_id) {
      const cached = profiles.find(profile => String(profile.user_id) === String(post.user_id));
      if (cached) return cached;
      try {
        const result = await api.get(`/api/profiles/${encodeURIComponent(String(post.user_id))}`);
        const profile = result.data?.profile as PublicProfile | undefined;
        if (profile?.user_id) return profile;
      } catch {
        // Fall through to the creator-name lookup.
      }
    }
    const cachedByName = profiles.find(profile => normalize(profile.display_name) === normalize(post.author));
    if (cachedByName) return cachedByName;
    try {
      const result = await api.get(`/api/profiles/by-name?name=${encodeURIComponent(post.author)}`);
      const profile = result.data?.profile as PublicProfile | undefined;
      if (profile?.user_id) return profile;
    } catch {
      // The caller will show a clear retry message.
    }
    return null;
  }

  function openCreatorSubscription(userId: string, name: string, verified = false) { if (!user) { setToast('Sign in to support a TrendEarn creator.'); return; } if (!userId || userId === String(user.id || user.userId)) { setToast('You cannot subscribe to your own account.'); return; } setSubscriptionTarget({ userId, name, verified }); setSubscriptionAmount(1000); setCreatorSupport({ count: 0, supporters: [] }); api.get('/api/creator-support/' + encodeURIComponent(userId)).then(result => setCreatorSupport({ count: Number(result.data?.count || 0), supporters: [] })).catch(() => undefined); }

  async function saveCreatorSupportInterest() { if (!subscriptionTarget || !user) return; setSubscriptionBusy(true); try { const result = await api.post('/api/creator-support/interest', { creator_id: subscriptionTarget.userId, amount_ngn: subscriptionAmount }); setToast(result.data?.message || 'Your support interest has been saved.'); setSubscriptionTarget(null); } catch (e: any) { setToast(e?.message || 'Could not save your support interest.'); } finally { setSubscriptionBusy(false); } }

  async function openProfile(profile: PublicProfile) {
    setSelectedProfile(profile);
    setProfileDetailBusy(true);
    try {
      const result = await api.get(`/api/profiles/${profile.user_id}`);
      const data = result.data as { profile?: PublicProfile; posts?: Post[] };
      if (data.profile) setSelectedProfile(data.profile);
      const mapped = (data.posts || []).map(item => ({ ...item, imageUrl: item.imageUrl || (item as Post & { image_url?: string }).image_url, videoUrl: item.videoUrl || (item as Post & { video_url?: string }).video_url }));
      setSelectedProfilePosts(mapped);
    } catch {
      setSelectedProfilePosts(posts.filter(p => p.author === profile.display_name));
      setToast('Could not load this profile right now.');
    } finally { setProfileDetailBusy(false); }
  }

  async function loadEarnings() {
    if (!user) { setToast('Sign in to view your earnings.'); return; }
    setEarningsBusy(true);
    try { const result = await api.get('/api/earnings'); setEarnings(result.data); }
    catch (e: any) { setToast(e?.message || 'Earnings could not be loaded'); }
    finally { setEarningsBusy(false); }
  }

  async function requestWithdrawal() {
    if (!user) { setToast('Sign in to request a withdrawal.'); return; }
    const amount = Number(withdrawAmount);
    if (!Number.isFinite(amount) || amount < 10) { setToast('Enter at least $10 to withdraw.'); return; }
    if (!withdrawDestination.trim()) { setToast('Enter your payout destination.'); return; }
    if (earnings && amount > Number(earnings.available || 0)) { setToast('That amount is above your available earnings.'); return; }
    setWithdrawBusy(true);
    try {
      await api.post('/api/withdrawals', { amount, method: withdrawMethod, destination: withdrawDestination.trim() });
      setWithdrawAmount(''); setWithdrawDestination(''); setToast('Withdrawal request submitted for review.'); await loadEarnings();
    } catch (e: any) { setToast(e?.message || 'Withdrawal request could not be submitted'); }
    finally { setWithdrawBusy(false); }
  }

  async function loadVisitorStats() {
    try {
      const result = await api.get('/api/owner/visitor-stats');
      setVisitorStats(result.data as { uniqueMembers: number; totalVisits: number });
    } catch (e: any) {
      if (String(e?.message || '').toLowerCase().includes('not authorized')) setVisitorStats(null);
      else setToast('Visitor statistics could not be loaded');
    }
  }

  async function saveProfile() {
    if (!user) { setToast('Sign in to save your profile.'); return; }
    const name = profileName.trim();
    if (!name) { setToast('Please enter a display name.'); return; }
    setProfileSaving(true);
    try {
      const payload: { display_name: string; bio: string; photo?: { data: string; mimeType: string } } = { display_name: name, bio: profileBio.trim().slice(0, 500) };
      if (profilePhoto) payload.photo = await fileAsUpload(profilePhoto);
      const result = await api.post('/api/profile', payload);
      const saved = result.data as Profile;
      if (saved.display_name) setProfileName(saved.display_name);
      setProfileBio(saved.bio || profileBio.trim().slice(0, 500));
      if (saved.photo_url) {
        setProfilePhotoUrl(saved.photo_url);
        setProfilePhotoPreview('');
      }
      setToast('Profile saved successfully');
    } catch (e: any) {
      setToast(e?.message || 'Could not save profile');
    } finally { setProfileSaving(false); }
  }

  async function generatePortrait() {
    if (!user) { setToast('Sign in before generating an AI portrait.'); return; }
    setIsGenerating(true); setGeneratedImage('');
    try {
      const userPrompt = description.trim();
      if (!userPrompt) { setToast('Please describe the image you want to create.'); setIsGenerating(false); return; }
      const preparedImages = await Promise.all(referencePhotos.slice(0, 3).map(file => image.resizeIfNeeded(file, { maxDimension: 1200, maxPixels: 1200000, quality: 0.72, mimeType: 'image/jpeg' })));
      const prompt = `Create a high-quality image based on this user's prompt: ${userPrompt}. Follow the requested subject, style, clothing, colors, composition, lighting, setting and mood. Use all supplied reference photos as visual guidance. When they show the same person, preserve that person's recognizable identity where appropriate.`;
      const result = await api.post('/api/portraits/generate', { prompt, images: preparedImages });
      const data = result.data as { imageUrl?: string; imagePath?: string };
      if (!data.imageUrl) throw new Error('No image returned');
      setGeneratedImage(data.imageUrl);
      setGeneratedImagePath(data.imagePath || '');
      setToast(aiMode === 'portrait' ? 'Portrait generated successfully!' : 'Image generated successfully!');
    } catch (e: any) {
      const message = String(e?.response?.data?.error || e?.message || 'AI generation failed. Please try again.');
      if (message.includes('429') || /daily usage limit|usage limit exceeded|ai_usage_limit_exceeded/i.test(message)) {
        setToast('AI image generation has reached its service usage limit. Please try again after the quota resets. Your prompt and selected photos are still available.');
      } else {
        setToast(message || 'AI generation is temporarily unavailable. Please try again.');
      }
    } finally { setIsGenerating(false); }
  }

  function downloadPortrait() {
    if (!generatedImage) return;
    const link = document.createElement('a');
    link.href = generatedImage;
    link.download = `trendearn-portrait-${Date.now()}.png`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setToast('Portrait download started');
  }

  async function createPost(kind: 'Post' | 'Story' | 'Reel') {
    const localId = String(Date.now());
      const p: Post = { id: localId, user_id: user?.id || user?.userId, author: displayName, text: generatedImage ? `My ${selectedColor} ${selectedOutfit} AI portrait ✨` : 'Sharing a new TrendEarn moment ✨', likes: 0, shares: 0, views: 0, kind, imageUrl: generatedImage || undefined, imagePath: generatedImagePath || undefined, avatarUrl: currentAvatar || undefined };
    setPosts(prev => [p, ...prev]);
    try {
      const result = await api.post('/api/posts', { ...p, kind, image_url: generatedImage || undefined, image_path: generatedImagePath || undefined, image_mime_type: generatedImage ? 'image/png' : undefined, avatar_url: currentAvatar || undefined });
      if (result.data?.id) {
        const savedId = result.data.id as string;
        setPosts(prev => prev.map(x => x.id === localId ? { ...x, id: savedId } : x));
      }
    } catch { setToast('Shared in this test session'); }
    setToast(`${kind} shared`);
    setView(kind === 'Reel' ? 'reels' : 'home');
  }

  async function loadComments(postId: string) {
    try {
      const result = await api.get(`/api/posts/${postId}/comments`);
      setComments(prev => ({ ...prev, [postId]: (result.data?.comments || []) as Comment[] }));
      return true;
    } catch (e: any) {
      setToast(e?.message || 'Comments could not be loaded');
      return false;
    }
  }

  async function addComment(postId: string) {
    if (!user) { setToast('Sign in to comment on posts.'); return; }
    const text = (commentDrafts[postId] || '').trim();
    const image = commentImages[postId];
    if (!text && !image) { setToast('Write a comment or choose an image first.'); return; }
    setCommentBusy(prev => ({ ...prev, [postId]: true }));
    try {
      const imagePayload = image ? await compressImageForPost(image) : undefined;
      const result = await api.post(`/api/posts/${postId}/comments`, { text, parent_id: commentReplyTo[postId], image: imagePayload });
      const saved = result.data?.comment as Comment | undefined;
      if (saved) {
        setComments(prev => ({ ...prev, [postId]: [...(prev[postId] || []), saved] }));
        setPosts(prev => prev.map(p => p.id === postId ? { ...p, commentsCount: (p.commentsCount || 0) + 1 } : p));
        await loadComments(postId);
      }
      setCommentDrafts(prev => ({ ...prev, [postId]: '' }));
      setCommentReplyTo(prev => ({ ...prev, [postId]: undefined }));
      setCommentImages(prev => ({ ...prev, [postId]: null }));
      setCommentImagePreviews(prev => ({ ...prev, [postId]: '' }));
      setToast('Comment posted successfully');
    } catch (e: any) { setToast(e?.message || 'Could not post comment'); }
    finally { setCommentBusy(prev => ({ ...prev, [postId]: false })); }
  }

  async function reactToComment(postId: string, commentId: string, reaction: string) { try { const result = await api.post(`/api/comments/${commentId}/reaction`, { reaction }); setCommentReactions(prev => ({ ...prev, [commentId]: result.data?.reaction || '' })); setComments(prev => ({ ...prev, [postId]: (prev[postId] || []).map(c => c.id === commentId ? { ...c, reaction: result.data?.reaction || undefined, likes: Number(result.data?.likes || c.likes || 0) } : c) })); } catch (e: any) { setToast(e?.message || 'Comment reaction could not be saved'); } }
  function chooseCommentImage(postId: string, file: File | null) { const old = commentImagePreviews[postId]; if (old?.startsWith('blob:')) URL.revokeObjectURL(old); setCommentImages(prev => ({ ...prev, [postId]: file })); setCommentImagePreviews(prev => ({ ...prev, [postId]: file ? URL.createObjectURL(file) : '' })); }
  async function deletePost(postId: string) {
    const post = posts.find(p => p.id === postId);
    if (!post) return;
    if (!user || String(post.user_id) !== String(user.id || user.userId)) {
      setToast('You can only delete your own posts.');
      return;
    }
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    try {
      await api.delete(`/api/posts/${postId}`);
      setPosts(prev => prev.filter(p => p.id !== postId));
      setComments(prev => { const next = { ...prev }; delete next[postId]; return next; });
      setToast('Post deleted successfully');
    } catch (e: any) {
      setToast(e?.message || 'Post could not be deleted');
    }
  }

  async function likePost(p: Post, requestedReaction = 'like') {
    const nextReaction = p.reaction === requestedReaction ? undefined : requestedReaction;
    const wasLiked = Boolean(p.reaction || p.liked);
    const willBeLiked = Boolean(nextReaction);
    setPosts(prev => prev.map(x => x.id === p.id ? { ...x, liked: willBeLiked, reaction: nextReaction, likes: Math.max(0, x.likes + (willBeLiked === wasLiked ? 0 : willBeLiked ? 1 : -1)) } : x));
    try {
      const result = await api.post(`/api/posts/${p.id}/like`, { liked: willBeLiked, reaction: nextReaction || '' });
      const data = result.data || {};
      setPosts(prev => prev.map(x => x.id === p.id ? { ...x, liked: Boolean(data.liked), reaction: data.reaction || undefined, likes: Number(data.likes ?? x.likes) } : x));
    } catch {
      setToast('Reaction could not be saved. Please try again.');
    }
  }

  async function openPost(p: Post) {
    setPosts(prev => prev.map(x => x.id === p.id ? { ...x, views: x.views + 1 } : x));
    try { await api.post(`/api/posts/${p.id}/view`); } catch { /* local fallback */ }
    setAnalyticsPost({ ...p, views: p.views + 1 });
  }

  function openPromotion(p: Post) {
    if (!user) { setToast('Sign in to promote posts.'); return; }
    if (String(p.user_id) !== String(user.id || user.userId)) { setToast('You can only promote your own posts.'); return; }
    setAnalyticsPost(null);
    setPromotionOpen(p);
  }

  async function startPromotionPayment() {
    if (!promotionOpen) return;
    if (PAYMENT_PAUSED) { setToast('Promotion payments are temporarily paused. The Promotion button will stay here until payments are enabled.'); return; }
    setPromotionBusy(true);
    try {
      const result = await api.post('/api/promotions/checkout', { postId: promotionOpen.id, amountNgn: Number(promotionAmount), days: Number(promotionDays) });
      if (result.data?.paymentPaused) { setToast('Promotion payments are temporarily paused.'); return; }
      if (!result.data?.authorizationUrl) throw new Error('Payment checkout could not be opened');
      window.location.href = result.data.authorizationUrl;
    } catch (e: any) { setToast(e?.message || 'Promotion payment could not be started.'); }
    finally { setPromotionBusy(false); }
  }

  async function refreshVerificationStatus() {
    if (!user) return;
    try { const result = await api.get('/api/verification/status'); setVerificationStatus(result.data || { verified: false }); } catch { setVerificationStatus({ verified: false }); }
  }

  async function startVerificationPayment() {
    if (PAYMENT_PAUSED) { setToast('Verification payments are temporarily paused. The verification button will stay here until payments are enabled.'); return; }
    setVerificationBusy(true);
    try {
      const result = await api.post('/api/verification/checkout');
      if (result.data?.paymentPaused) { setToast('Verification payments are temporarily paused.'); return; }
      if (result.data?.alreadyVerified) { await refreshVerificationStatus(); setToast('Your verification badge is already active.'); return; }
      if (!result.data?.authorizationUrl) throw new Error('Payment checkout could not be opened');
      window.location.href = result.data.authorizationUrl;
    } catch (e: any) { setToast(e?.message || 'Verification payment could not be started.'); }
    finally { setVerificationBusy(false); }
  }

  async function handlePaymentReturn() {
    const params = new URLSearchParams(window.location.search);
    const reference = params.get('reference');
    const payment = params.get('payment');
    if (!reference || !payment || !user) return;
    try {
      const endpoint = payment === 'promotion' ? '/api/promotions/verify' : '/api/verification/verify';
      await api.post(endpoint, { reference });
      setToast(payment === 'promotion' ? 'Post promoted successfully 🚀' : 'Verification payment confirmed — your blue badge is now active ✓');
      if (payment !== 'promotion') await refreshVerificationStatus();
      window.history.replaceState({}, '', window.location.pathname);
    } catch (e: any) { setToast(e?.message || 'Payment confirmation is still pending. Please try again.'); }
  }

  async function openSubscriptionManager() {
    try { const result = await api.post('/api/verification/manage'); if (result.data?.link) window.open(result.data.link, '_blank', 'noopener,noreferrer'); else setToast('Subscription management link is unavailable.'); } catch (e: any) { setToast(e?.message || 'Subscription management is unavailable.'); }
  }

  async function openProfileList(kind: 'timeline' | 'friends' | 'followers') {
    if (!user) { setToast('Sign in to view profile statistics.'); return; }
    const userId = String(user.id || user.userId || '');
    setProfileListTitle(kind === 'timeline' ? 'Timeline posts' : kind === 'friends' ? 'Friends' : 'Followers');
    setProfileListItems([]);
    setProfileListPosts([]);
    setProfileListOpen(true);
    setProfileListBusy(true);
    try {
      if (kind === 'timeline') {
        setProfileListPosts(posts.filter(post => String(post.user_id || '') === userId || post.author === displayName).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)));
      } else {
        const result = await api.get(`/api/profile-lists/${encodeURIComponent(userId)}/${kind}`);
        setProfileListItems((result.data?.profiles || []) as PublicProfile[]);
      }
    } catch (e: any) { setToast(e?.message || 'This profile list could not be loaded.'); }
    finally { setProfileListBusy(false); }
  }

  async function toggleFollow(profile: PublicProfile) {
    if (!user) { setToast('Sign in to follow members.'); return; }
    if (String(profile.user_id) === String(user.id || user.userId)) { setToast('This is your profile.'); return; }
    const isFollowing = followedIds.includes(profile.user_id);
    try {
      if (isFollowing) {
        await api.delete(`/api/follows/${profile.user_id}`);
        setFollowedIds(prev => prev.filter(id => id !== profile.user_id));
        setProfiles(prev => prev.map(p => p.user_id === profile.user_id ? { ...p, followers: Math.max(0, Number((p as PublicProfile & { followers?: number }).followers || 0) - 1) } : p));
        setSelectedProfile(prev => prev && prev.user_id === profile.user_id ? { ...prev, followers: Math.max(0, Number((prev as PublicProfile & { followers?: number }).followers || 0) - 1) } as PublicProfile : prev);
        setToast(`Unfollowed ${profile.display_name}`);
      } else {
        await api.post(`/api/follows/${profile.user_id}`);
        setFollowedIds(prev => prev.includes(profile.user_id) ? prev : [...prev, profile.user_id]);
        setProfiles(prev => prev.map(p => p.user_id === profile.user_id ? { ...p, followers: Number((p as PublicProfile & { followers?: number }).followers || 0) + 1 } as PublicProfile : p));
        setSelectedProfile(prev => prev && prev.user_id === profile.user_id ? { ...prev, followers: Number((prev as PublicProfile & { followers?: number }).followers || 0) + 1 } as PublicProfile : prev);
        setToast(`Following ${profile.display_name}`);
      }
    } catch (e: any) { setToast(e?.message || 'Follow action could not be completed'); }
  }

  const normalizedSearch = searchQuery.trim().toLowerCase();
    const searchProfiles = normalizedSearch ? profiles.filter(profile => !blockedIds.includes(String(profile.user_id)) && profile.display_name.toLowerCase().includes(normalizedSearch)) : [];
    const searchPosts = normalizedSearch ? posts.filter(post => !post.user_id || !blockedIds.includes(String(post.user_id))).filter(post => `${post.author} ${post.text}`.toLowerCase().includes(normalizedSearch)) : [];

  function closeSearch() {
    setSearchOpen(false);
    setSearchQuery('');
  }

  async function sendFriendRequest(profile: PublicProfile) {
    if (!user) { setToast('Sign in to send a friend request.'); return; }
    const currentUserId = String(user.id || user.userId || '');
    if (currentUserId && currentUserId === String(profile.user_id)) { setToast('That is your own profile. You cannot send yourself a friend request.'); return; }
    if (friendStates[profile.user_id] && friendStates[profile.user_id] !== 'none') return;
    try {
      await api.post('/api/friend-requests', { recipient_id: profile.user_id });
      setFriendStates(prev => ({ ...prev, [profile.user_id]: 'pending_sent' }));
      setToast(`Friend request sent to ${profile.display_name}`);
    } catch (e: any) { setToast(e?.message || 'Could not send friend request'); }
  }

  async function acceptFriendRequest(request: { id: string; requester_id: string; display_name: string }) {
    try {
      await api.post(`/api/friend-requests/${request.id}/accept`);
      setFriendStates(prev => ({ ...prev, [request.requester_id]: 'friends' }));
      setFriends(prev => prev.includes(request.requester_id) ? prev : [...prev, request.requester_id]);
      setIncomingRequests(prev => prev.filter(item => item.id !== request.id));
      setLocalNotifications(prev => prev.filter(n => n.id !== `friend-${request.id}`));
      knownFriendRequestIds.current?.delete(String(request.id));
      setToast(`You and ${request.display_name} are now friends`);
    } catch (e: any) { setToast(e?.message || 'Could not accept friend request'); }
  }

  async function declineFriendRequest(request: { id: string; requester_id: string; display_name: string }) {
    try {
      await api.post(`/api/friend-requests/${request.id}/decline`);
      setIncomingRequests(prev => prev.filter(item => item.id !== request.id));
      setFriendStates(prev => ({ ...prev, [request.requester_id]: 'none' }));
      setLocalNotifications(prev => prev.filter(n => n.id !== `friend-${request.id}`));
      knownFriendRequestIds.current?.delete(String(request.id));
      setToast(`Friend request from ${request.display_name} declined`);
    } catch (e: any) { setToast(e?.message || 'Could not decline friend request'); }
  }

  async function markOwnerNotificationsRead() {
    if (!ownerAuthorized) return;
    try {
      await api.post('/api/owner/notifications/read');
    } catch {
      // The local state is still cleared so the current view reflects what the member has opened.
    }
  }

  async function loadOwnerNotifications() {
    if (!ownerAuthorized) return;
    try {
      const result = await api.get('/api/owner/notifications');
      const incoming = (result.data?.notifications || []) as Array<{ id: string; title: string; body: string; kind: string; unread?: boolean }>;
      const incomingIds = new Set(incoming.map(item => String(item.id)));
      const hadExisting = knownOwnerNotificationIds.current.size > 0;
      const newItems = incoming.filter(item => !knownOwnerNotificationIds.current.has(String(item.id)));
      if (hadExisting && newItems.length) setToast(`🔔 ${newItems[0].title}`);
      knownOwnerNotificationIds.current = incomingIds;
      setLocalNotifications(prev => {
        const previousById = new Map(prev.map(item => [item.id, item]));
        const ownerItems = incoming.map(item => ({ id: String(item.id), title: String(item.title), body: String(item.body), kind: 'owner' as const, unread: previousById.get(String(item.id))?.unread ?? Boolean(item.unread) }));
        const nonOwner = prev.filter(item => item.kind !== 'owner');
        return [...ownerItems, ...nonOwner].slice(0, 50);
      });
    } catch {
      // Non-owner accounts are denied by the backend; other notification paths continue normally.
    }
  }

  async function enableNotifications() {
    if (!user) { setToast('Sign in before enabling notifications.'); return; }
    try {
      await notifications.subscribe({ showUi: true });
      setNotificationPermission('granted');
      setToast('Notifications enabled on this device');
    } catch (e: any) { setToast(e?.message || 'Notifications could not be enabled'); }
  }

  async function openOwnerDashboard() {
    if (!user) { setToast('Sign in as the owner to open Owner Dashboard.'); return; }
    if (!ownerAuthorized) { setToast('Owner Dashboard is available only to the app owner.'); return; }
    setOwnerLoading(true);
    try {
      const [stats, profileList, ownerAlerts] = await Promise.all([api.get('/api/owner/visitor-stats'), api.get('/api/profiles'), api.get('/api/owner/notifications')]);
      setOwnerSummary({ ...(stats.data as { uniqueMembers: number; totalVisits: number }), userCount: Number(profileList.data?.profiles?.length || 0) });
      const alerts = (ownerAlerts.data?.notifications || []) as Array<{ id: string; title: string; body: string; unread?: boolean }>;
      setLocalNotifications(prev => [
        ...alerts.map(alert => ({ id: String(alert.id), title: String(alert.title), body: String(alert.body), kind: 'owner' as const, unread: Boolean(alert.unread) })),
        ...prev.filter(item => item.kind !== 'owner'),
      ].slice(0, 50));
      setOwnerMode(true);
      setView('owner');
      await loadAdminModeration();
    } catch (e: any) {
      setOwnerMode(false);
      setToast(e?.message || 'Owner Dashboard is restricted to the app owner.');
    } finally { setOwnerLoading(false); }
  }

  function openInboxFromCurrentView() {
    if (view !== 'chats') {
      setChatReturnView(view);
      setChatReturnProfile(selectedProfile);
      setSelectedProfile(null);
    }
    setSelectedChatUserId('');
    setMessages([]);
    setView('chats');
    loadInbox();
  }

  function leaveInbox() {
    setSelectedChatUserId('');
    setMessages([]);
    if (chatReturnProfile) setSelectedProfile(chatReturnProfile);
    const destination = chatReturnView === 'chats' ? 'home' : chatReturnView;
    setChatReturnProfile(null);
    setView(destination);
  }

  async function loadInbox() {
    if (!user) { setToast('Sign in to open your inbox.'); return; }
    try {
      const result = await api.get('/api/messages/inbox');
      setInbox((result.data?.conversations || []) as InboxConversation[]);
    } catch (e: any) {
      setToast(e?.message || 'Could not load your inbox.');
    }
  }

  async function openChatWith(profile: PublicProfile) {
    if (!user) { setToast('Sign in to chat with members.'); return; }
    if (String(profile.user_id) === String(user.id || user.userId)) { setToast('This is your profile.'); return; }
    setChatReturnView(view === 'chats' ? 'home' : view);
    setChatReturnProfile(selectedProfile);
    setSelectedChatUserId(profile.user_id);
    setSelectedProfile(null);
    setChatText('');
    setChatLoading(true);
    setView('chats');
    try {
      const result = await api.get(`/api/messages/${profile.user_id}`);
      setMessages((result.data?.messages || []) as Message[]);
      await api.post(`/api/messages/${profile.user_id}/read`).catch(() => undefined);
      await loadInbox();
    } catch (e: any) {
      setMessages([]);
      setToast(e?.message || 'Could not open this chat.');
    } finally {
      setChatLoading(false);
    }
  }

  async function startCall(type: 'audio' | 'video', peerId?: string) {
    const targetUserId = peerId || selectedChatUserId;
    if (!user || !targetUserId) { setToast('Open a conversation before starting a call.'); return; }
    try {
      await api.post('/api/calls', { peer_id: targetUserId, action: type === 'audio' ? 'audio-invite' : 'video-invite' });
      setToast(`${type === 'audio' ? 'Audio' : 'Video'} call invitation sent`);
    } catch (e: any) {
      setToast(e?.message || 'Call could not be started');
    }
  }

  async function sendMessage() {
    const text = chatText.trim();
    if (!text) return;
    if (!selectedChatUserId) { setToast('Open a person\'s profile and tap Message first.'); return; }
    const message = { recipient_id: selectedChatUserId, text, from: displayName };
    try {
      const result = await api.post('/api/messages', message);
      const saved = (result.data?.message || { ...message, sender_id: user?.id || user?.userId, created_at: Date.now() }) as Message;
      setMessages(m => [...m, saved]);
      setChatText('');
      await loadInbox();
    } catch (e: any) {
      setToast(e?.message || 'Message could not be sent.');
    }
  }

  if (loadingUser) return <div className="screen center">Loading TrendEarn…</div>;

  return <div className="screen">
    <header className="topbar timelineTopbar">
      <button className="brandButton timelineBrand" onClick={() => setView('home')} aria-label="TrendEarn home"><span className="brandWord"><b>Trend</b><strong>Earn</strong><i>↗</i></span></button>
      <div className="headerActions"><button className="iconButton" onClick={() => setSearchOpen(true)} aria-label="Search TrendEarn"><Search size={27} strokeWidth={2.2} /></button><button className="notificationButton" onClick={async () => { if (ownerAuthorized) { await loadOwnerNotifications(); await markOwnerNotificationsRead(); } setNotificationsOpen(true); setLocalNotifications(prev => prev.map(n => ({ ...n, unread: false }))); }} aria-label="Notifications"><Bell size={27} strokeWidth={2.2} />{unreadOtherCount > 0 && <span className="notificationBadge">{unreadOtherCount > 9 ? '9+' : unreadOtherCount}</span>}</button><button className="friendsHeaderButton" onClick={() => setView('friends')} aria-label="Friends"><UsersRound size={27} strokeWidth={2.2} />{incomingRequests.length > 0 && <span className="notificationBadge">{incomingRequests.length > 9 ? '9+' : incomingRequests.length}</span>}</button><button className="menuButton" onClick={() => setMenuOpen(v => !v)} aria-label="Open menu"><Menu size={29} strokeWidth={2.2} /></button></div>
    </header>
    {menuOpen && <div className="timelineMenu"><button onClick={() => { setMenuOpen(false); setView('profile'); }}>◉ Profile</button><button onClick={() => { setMenuOpen(false); setView('insights'); loadEarnings(); }}>▤ Creator Insights</button>{ownerAuthorized && <button onClick={() => { setMenuOpen(false); void openOwnerDashboard(); }}>▤ Owner Dashboard</button>}<button onClick={() => { setMenuOpen(false); setView('saved'); }}>▣ Saved posts {savedPostIds.length > 0 ? `(${savedPostIds.length})` : ''}</button><button onClick={() => { setMenuOpen(false); setSafetyOpen(true); }}>🛡 Safety Center</button><button onClick={() => { setMenuOpen(false); setView('friends'); }}>♧ Friends</button><button onClick={() => { setMenuOpen(false); setView('earnings'); loadEarnings(); }}>$ Earn</button><button onClick={() => { setMenuOpen(false); setLegalOpen('privacy'); }}>Privacy Policy</button><button onClick={() => { setMenuOpen(false); setLegalOpen('terms'); }}>Terms & Community Guidelines</button><button onClick={() => { setMenuOpen(false); setLegalOpen('child-safety'); }}>Child Safety</button>{user && <button onClick={() => { setMenuOpen(false); signOut(); }}>↪ Sign out</button>}</div>}

    {searchOpen && <div className="modalBackdrop" onClick={closeSearch}><div className="modal card searchPanel" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">SEARCH</span><h2>Find people & posts</h2><span>Search member names, post captions and creators.</span></div><button className="ghost" onClick={closeSearch}>Close</button></div><div className="searchBar"><span>⌕</span><input autoFocus value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search people or posts…" aria-label="Search people or posts" /></div>{!normalizedSearch ? <div className="profileEmpty">Start typing to search TrendEarn.</div> : <div className="searchResults">{searchProfiles.length > 0 && <div><div className="searchResultHeading">People</div>{searchProfiles.slice(0, 20).map(profile => <button className="searchResultRow" key={`profile-${profile.user_id}`} onClick={() => { closeSearch(); openProfile(profile); }}><span className="miniAvatar">{profile.photo_url ? <img src={profile.photo_url} alt="" /> : profile.display_name.slice(0, 1).toUpperCase()}</span><span><b>{profile.display_name}{profile.verified && <VerifiedBadge />}</b><small>@{profile.display_name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 22) || 'trendearnuser'} · View profile</small></span><span className="searchArrow">›</span></button>)}</div>}{searchPosts.length > 0 && <div><div className="searchResultHeading">Posts</div>{searchPosts.slice(0, 20).map(post => <button className="searchResultRow" key={`post-${post.id}`} onClick={() => { closeSearch(); openPost(post); }}><span className="miniAvatar">{post.avatarUrl ? <img src={post.avatarUrl} alt="" /> : post.author.slice(0, 1).toUpperCase()}</span><span><b>{post.author}{post.authorVerified && <VerifiedBadge />}</b><small>{post.text || 'TrendEarn post'} · {post.kind || 'Post'}</small></span><span className="searchArrow">›</span></button>)}</div>}{searchProfiles.length === 0 && searchPosts.length === 0 && <div className="profileEmpty">No people or posts matched “{searchQuery}”. Try another name or keyword.</div>}</div>}</div></div>}

    {!user && <section className="authBanner"><div><b>Join the TrendEarn community</b><span>Use social sign-in or create an account with your email and password. Review the Privacy Policy and Community Guidelines before joining.</span></div><div className="authBannerActions"><button className="ghost" onClick={() => { setManualMode('signup'); setManualAuthOpen(true); }}>Sign up</button><button className="primary" onClick={signIn} disabled={authBusy}>{authBusy ? 'Opening…' : 'Social sign in'}</button><button className="textButton" onClick={() => setLegalOpen('privacy')}>Privacy</button></div></section>}

    {profileListOpen && <div className="modalBackdrop" onClick={() => setProfileListOpen(false)}><div className="modal card profileListModal" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">YOUR PROFILE</span><h2>{profileListTitle}</h2><span>{profileListBusy ? 'Loading…' : profileListTitle === 'Timeline posts' ? `${profileListPosts.length} posts` : `${profileListItems.length} accounts`}</span></div><button className="ghost" onClick={() => setProfileListOpen(false)}>Close</button></div>{profileListBusy ? <div className="profileEmpty">Loading your list…</div> : profileListTitle === 'Timeline posts' ? profileListPosts.length ? profileListPosts.map(post => <button className="searchResultRow" key={post.id} onClick={() => { setProfileListOpen(false); openPost(post); }}><span className="miniAvatar">{post.imageUrl ? <img src={post.imageUrl} alt="" /> : post.author.slice(0,1).toUpperCase()}</span><span><b>{post.author}</b><small>{post.text || 'TrendEarn post'}</small></span><span className="searchArrow">›</span></button>) : <div className="profileEmpty">No timeline posts yet.</div> : profileListItems.length ? profileListItems.map(profile => <button className="searchResultRow" key={profile.user_id} onClick={() => { setProfileListOpen(false); openProfile(profile); }}><span className="miniAvatar">{profile.photo_url ? <img src={profile.photo_url} alt="" /> : profile.display_name.slice(0,1).toUpperCase()}</span><span><b>{profile.display_name}{profile.verified && <VerifiedBadge />}</b><small>View profile</small></span><span className="searchArrow">›</span></button>) : <div className="profileEmpty">No accounts to show yet.</div>}</div></div>}

    {ageGateOpen && <div className="modalBackdrop ageGateBackdrop"><div className="modal card ageGateModal"><div className="sectionHead"><div><span className="eyebrow">ADULT ACCESS CHECK</span><h2>TrendEarn is for adults 18+</h2><span>Enter your real date of birth to continue. Your full birth date stays private and is used to confirm eligibility.</span></div></div><label>Date of birth<input type="date" max={new Date(new Date().setFullYear(new Date().getFullYear() - 18)).toISOString().slice(0, 10)} value={ageGateBirthDate} onChange={e => setAgeGateBirthDate(e.target.value)} /></label><label className="consentRow"><input type="checkbox" checked={ageGateTermsAccepted} onChange={e => setAgeGateTermsAccepted(e.target.checked)} /><span>I confirm I am 18 or older and agree to the <button type="button" className="inlineLink" onClick={() => setLegalOpen('terms')}>Terms & Community Guidelines</button> and <button type="button" className="inlineLink" onClick={() => setLegalOpen('privacy')}>Privacy Policy</button>.</span></label><button className="primary full" onClick={submitAgeGate} disabled={ageGateBusy}>{ageGateBusy ? 'Checking age…' : 'Confirm and continue'}</button><button className="danger full" onClick={() => { void auth.signOut().catch(() => undefined); void api.post('/api/manual-logout').catch(() => undefined); setUser(null); setAgeGateOpen(false); setToast('You have signed out of TrendEarn.'); }} disabled={ageGateBusy}>I do not want to continue</button><small className="authSecurityNote">TrendEarn does not allow accounts belonging to people under 18. Do not enter a false birth date.</small></div></div>}
    {manualAuthOpen && <div className="modalBackdrop" onClick={() => !manualAuthBusy && setManualAuthOpen(false)}><div className="modal card manualAuthModal" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">SECURE SIGN IN</span><h2>{manualMode === 'login' ? 'Welcome back' : 'Create your account'}</h2><span>{manualMode === 'login' ? 'Sign in with the email and password you created.' : 'Create an account with country, language, age and privacy choices.'}</span></div><button className="ghost" onClick={() => setManualAuthOpen(false)} disabled={manualAuthBusy}>Close</button></div>{manualMode === 'signup' && <><label>Name<input value={manualName} onChange={e => setManualName(e.target.value)} placeholder="Your name" autoComplete="name" /></label><label>Country<select value={manualCountry} onChange={e => setManualCountry(e.target.value)}><option value="">Choose country</option>{countries.map(country => <option key={country}>{country}</option>)}</select></label><label>Language<select value={manualLanguage} onChange={e => setManualLanguage(e.target.value)}>{languages.map(language => <option key={language}>{language}</option>)}</select></label><label>Sex<select value={manualSex} onChange={e => setManualSex(e.target.value)}><option value="">Choose sex</option>{sexes.map(sex => <option key={sex}>{sex}</option>)}</select></label><label>Date of birth<input type="date" max={new Date(new Date().setFullYear(new Date().getFullYear() - 18)).toISOString().slice(0, 10)} value={manualBirthDate} onChange={e => setManualBirthDate(e.target.value)} /></label><small className="authSecurityNote">TrendEarn is an 18+ social community. Your full birth date is kept private and used to confirm eligibility.</small><label>Age visibility<select value={manualAgeVisibility} onChange={e => setManualAgeVisibility(e.target.value as 'private' | 'show_age' | 'show_birth_month')}><option value="private">Keep age private</option><option value="show_age">Show my age publicly</option><option value="show_birth_month">Show my birth month publicly</option></select></label></>}<label>Email<input type="email" value={manualEmail} onChange={e => setManualEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" /></label><label>Password<span className="passwordField"><input type={manualPasswordVisible ? 'text' : 'password'} value={manualPassword} onChange={e => setManualPassword(e.target.value)} placeholder="At least 8 characters" autoComplete={manualMode === 'login' ? 'current-password' : 'new-password'} onKeyDown={e => { if (e.key === 'Enter') manualSubmit(); }} /><button type="button" className="passwordVisibilityButton" onClick={() => setManualPasswordVisible(value => !value)} aria-label={manualPasswordVisible ? 'Hide password' : 'Show password'} title={manualPasswordVisible ? 'Hide password' : 'Show password'}>{manualPasswordVisible ? <EyeOff size={19} /> : <Eye size={19} />}</button></span></label>{manualMode === 'signup' && <label className="consentRow"><input type="checkbox" checked={manualTermsAccepted} onChange={e => setManualTermsAccepted(e.target.checked)} /><span>I agree to the <button type="button" className="inlineLink" onClick={() => setLegalOpen('terms')}>Terms & Community Guidelines</button> and understand the <button type="button" className="inlineLink" onClick={() => setLegalOpen('privacy')}>Privacy Policy</button>.</span></label>}<button className="primary full" onClick={manualSubmit} disabled={manualAuthBusy}>{manualAuthBusy ? 'Please wait…' : manualMode === 'login' ? 'Sign in securely' : 'Create account'}</button><button className="textButton full" onClick={() => { setManualMode(manualMode === 'login' ? 'signup' : 'login'); setManualTermsAccepted(false); }}>{manualMode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}</button><small className="authSecurityNote">Your password is stored as a one-way hash and your session is protected by an HttpOnly cookie.</small></div></div>}

    <main className="content">
      {view === 'home' && <>
        {timelineNotice && user && <section className="timelineLoginNotice"><span className="loginCheck">✓</span><div><b>Login successful!</b><span>Welcome back to TrendEarn. Let&apos;s keep creating and earning!</span></div><button onClick={() => setTimelineNotice(false)} aria-label="Dismiss welcome message">×</button></section>}
        <section className="timelineStories">
          <div className="timelineStoryRow">
            <button className="timelineStory" onClick={() => setView('create')}><span className="timelineStoryAvatar add">＋</span><b>Add Story</b></button>
            {Array.from(new Map(stories.map(story => [String(story.user_id), story])).values()).map(story => <button className="timelineStory" key={story.user_id} onClick={() => setStoryViewer(story)}><span className="timelineStoryAvatar">{story.avatarUrl ? <img src={story.avatarUrl} alt="" /> : story.author.slice(0, 1).toUpperCase()}</span><b>{String(story.user_id) === String(user?.id || user?.userId) ? 'Your Story' : story.author}</b></button>)}
            <button className="timelineStory" onClick={() => { setAiMode('image'); setDescription('Create a stylish fashion activity image for TrendEarn.'); setView('create'); }}><span className="timelineActivityAvatar fashion">F</span><b>Fashion</b></button>
            <button className="timelineStory" onClick={() => { setAiMode('image'); setDescription('Create a travel activity image for TrendEarn.'); setView('create'); }}><span className="timelineActivityAvatar travel">✈</span><b>Travel</b></button>
            <button className="timelineStory" onClick={() => { setAiMode('image'); setDescription('Create a lifestyle activity image for TrendEarn.'); setView('create'); }}><span className="timelineActivityAvatar lifestyle">L</span><b>Lifestyle</b></button>
            <button className="timelineStory" onClick={() => { setAiMode('image'); setDescription('Create a fitness activity image for TrendEarn.'); setView('create'); }}><span className="timelineActivityAvatar fitness">F</span><b>Fitness</b></button>
          </div>
        </section>
        <RisingCreators profiles={profiles} posts={posts.filter(post => !post.user_id || !blockedIds.includes(String(post.user_id)))} currentUserId={String(user?.id || user?.userId || '')} onOpenProfile={async profile => { await openProfile(profile); }} />
        <section className="timelineComposerCard">
          <div className="timelineComposerPrompt" onClick={() => setView('create')}><span className="timelineComposerAvatar">{currentAvatar ? <img src={currentAvatar} alt="" /> : displayName.slice(0, 1).toUpperCase()}</span><span>What&apos;s on your mind?</span></div>
          <div className="timelineCreateActions"><button onClick={() => setView('create')}><span>▧</span> Photo</button><button onClick={() => setView('reels')}><span>▶</span> Reel</button><button onClick={() => setView('create')}><span>☷</span> Text</button><button onClick={() => setView('create')}><span>▦</span> More</button></div>
        </section>
        <section className="timelineFeed"><div className="timelineFeedHead"><div><b>For you</b><span>Fresh from TrendEarn</span></div><button onClick={() => setView('reels')}>Reels ›</button></div>{posts.filter(p => !p.user_id || !blockedIds.includes(String(p.user_id))).map(p => <PostCard key={p.id} post={p} user={user} currentAvatar={currentAvatar} comments={comments[p.id] || []} draft={commentDrafts[p.id] || ''} busy={commentBusy[p.id]} onOpen={() => { openPost(p); loadComments(p.id); }} onBoost={() => openPromotion(p)} onSubscribe={() => openCreatorSubscription(String(p.user_id || ''), p.author, Boolean(p.authorVerified))} onAuthorClick={async () => { const profile = await resolveCreatorProfile(p); if (profile) { setProfiles(prev => prev.some(item => String(item.user_id) === String(profile.user_id)) ? prev.map(item => String(item.user_id) === String(profile.user_id) ? profile : item) : [...prev, profile]); await openProfile(profile); } else { setToast('This creator profile could not be found right now. Please check your connection and try again.'); } }} onLike={() => likePost(p)} onReact={reaction => likePost(p, reaction)} onLoadComments={() => loadComments(p.id)} onDraft={value => setCommentDrafts(prev => ({ ...prev, [p.id]: value }))} replyTo={commentReplyTo[p.id]} imagePreview={commentImagePreviews[p.id]} commentReactions={commentReactions} onReply={commentId => setCommentReplyTo(prev => ({ ...prev, [p.id]: commentId || undefined }))} onCommentImage={file => chooseCommentImage(p.id, file)} onComment={() => addComment(p.id)} onCommentReaction={(commentId, reaction) => reactToComment(p.id, commentId, reaction)} onShare={async () => { try { const result = await api.post(`/api/posts/${p.id}/share`); setPosts(prev => prev.map(x => x.id === p.id ? { ...x, shares: result.data?.shares ?? x.shares + 1 } : x)); } catch { setToast('Share could not be recorded'); } }} onStats={() => setAnalyticsPost(p)} onDelete={() => deletePost(p.id)} onReport={() => reportContent('post', p.id)} onReportComment={reportContent} />)}</section>
      </>}

      {view === 'saved' && <section><div className="pageTitle"><div className="sectionHead"><div><span className="eyebrow">YOUR LIBRARY</span><h1>Saved posts</h1><p>Keep posts you want to revisit in one place on this device.</p></div><button className="ghost" onClick={() => setView('home')}>← Back</button></div></div>{posts.filter(post => savedPostIds.includes(String(post.id))).length ? <div className="savedPostsList">{posts.filter(post => savedPostIds.includes(String(post.id))).map(post => <article className="card" key={post.id}><div className="sectionHead"><div><span className="eyebrow">{post.kind || 'POST'}</span><h2>{post.author}</h2></div><button className="ghost" onClick={() => { const saveKey = `trendearn-saved-${String(user?.id || user?.userId || user?.email || 'guest')}`; const next = savedPostIds.filter(id => id !== String(post.id)); try { localStorage.setItem(saveKey, JSON.stringify(next)); } catch { /* keep the current view usable */ } setSavedPostIds(next); window.dispatchEvent(new CustomEvent('trendearn-saved-change', { detail: next })); setToast('Removed from Saved posts'); }}>Remove</button></div>{post.imageUrl ? <img src={post.imageUrl} alt={post.text || 'Saved TrendEarn post'} style={{ width: '100%', maxHeight: 360, objectFit: 'cover', borderRadius: 14 }} /> : post.videoUrl ? <video src={post.videoUrl} controls playsInline style={{ width: '100%', maxHeight: 360, borderRadius: 14 }} /> : null}<p>{post.text || 'TrendEarn post'}</p><div className="shareRow"><button className="primary" onClick={() => { openPost(post); loadComments(post.id); }}>Open post</button><span className="savedPostMeta">♥ {post.likes.toLocaleString()} · ◉ {post.views.toLocaleString()} views</span></div></article>)}</div> : <div className="card profileEmpty"><div style={{ fontSize: 28, marginBottom: 8 }}><Bookmark size={28} /></div><b>No saved posts yet</b><p>On any post, tap <b>Save</b>. It will appear here so you can find it again later.</p><button className="primary" onClick={() => setView('home')}>Explore the feed</button></div>}</section>}

      {view === 'reels' && <section><div className="pageTitle"><div className="pageTitleRow"><div><span className="eyebrow">REELS</span><h1>Your world in Reels.</h1><p>Short, visual stories with working likes, comments and sharing.</p></div><label className="reelUploadButton">＋ Upload Reel<input type="file" accept="video/*" onChange={e => chooseReel(e.target.files?.[0] || null)} /></label></div></div>{reelFile && <div className="card reelComposer"><h2>New Reel</h2>{reelPreview && <video className="reelPreview" src={reelPreview} controls playsInline /> }<input value={reelCaption} onChange={e => setReelCaption(e.target.value)} maxLength={300} placeholder="Write a caption for your Reel…"/><div className="shareRow"><button className="primary" onClick={uploadReel} disabled={reelUploading}>{reelUploading ? 'Uploading Reel…' : 'Post Reel'}</button><button className="ghost" onClick={() => chooseReel(null)} disabled={reelUploading}>Cancel</button></div></div>}<div className="reelsFeed">{posts.filter(p => p.kind === 'Reel').map((p, i) => <article className="reelCard" key={p.id}><div className={`reelVisual reelTone${i % 3}`}>{p.videoUrl ? <div className="videoWatermarkWrap reelWatermarkWrap"><video className="reelVideo" src={p.videoUrl} controls playsInline onError={async e => { const video = e.currentTarget; try { const refreshed = await api.get(`/api/posts/${p.id}/media`); const nextUrl = String(refreshed.data?.video_url || ''); if (nextUrl) { video.src = nextUrl; video.load(); } } catch { /* keep the Reel visible if media refresh fails */ } }} /><span className="trendEarnVideoWatermark"><i> T </i>TrendEarn</span></div> : <><span className="reelBadge">REEL</span><button onClick={e => { e.stopPropagation(); setToast(`Playing ${p.text}`); }}>▶</button></>}<div className="reelCaption"><b>{p.text}</b><span>@{p.author} • Reel</span></div><div className="reelRail"><button type="button" aria-label="Like Reel" onClick={e => { e.stopPropagation(); void likePost(p); }}>♥<small>{p.likes.toLocaleString()}</small></button><button type="button" aria-label="Open Reel comments" aria-expanded={Boolean(expandedReelComments[p.id])} onClick={e => { e.stopPropagation(); setExpandedReelComments(prev => ({ ...prev, [p.id]: !prev[p.id] })); if (!expandedReelComments[p.id]) void loadComments(p.id); setCommentDrafts(prev => ({ ...prev, [p.id]: prev[p.id] || '' })); }}>💬<small>{comments[p.id]?.length || 0} Comments</small></button><button onClick={async () => { try { const result = await api.post(`/api/posts/${p.id}/share`); setPosts(prev => prev.map(x => x.id === p.id ? { ...x, shares: result.data?.shares ?? x.shares + 1 } : x)); setToast('Reel shared'); } catch { setToast('Share could not be recorded'); } }}>↗<small>{p.shares.toLocaleString()} Share</small></button>{p.user_id && String(p.user_id) === String(user?.id || user?.userId) && <button className="deletePostButton" onClick={e => { e.stopPropagation(); deletePost(p.id); }}>🗑<small>Delete</small></button>}<button onClick={() => setToast('Reel options opened')}>⋯<small>More</small></button></div></div>{expandedReelComments[p.id] && <div className="comments reelComments" onClick={e => e.stopPropagation()}><div className="commentsHeader"><b>Comments · {(comments[p.id] || []).length}</b><button type="button" className="textButton" onClick={() => setExpandedReelComments(prev => ({ ...prev, [p.id]: false }))}>Close</button></div>{(comments[p.id] || []).map(c => <div className="comment" key={c.id}><div className="miniAvatar">{c.author[0]}</div><div><b>{c.author}{c.verified && <VerifiedBadge />}</b><p>{c.text}</p></div></div>)}{user ? <div className="commentComposer"><input value={commentDrafts[p.id] || ''} maxLength={300} onChange={e => setCommentDrafts(prev => ({ ...prev, [p.id]: e.target.value }))} placeholder="Write a comment…" onKeyDown={e => { if (e.key === 'Enter') addComment(p.id); }}/><button className="ghost" disabled={commentBusy[p.id]} onClick={() => addComment(p.id)}>{commentBusy[p.id] ? 'Posting…' : 'Post'}</button></div> : <small className="commentHint">Sign in to join the conversation.</small>}</div>}</article>)}{[].map((r, i) => <article className="reelCard" key={r}><div className={`reelVisual reelTone${i}`}><span className="reelBadge">REEL</span><button onClick={() => setToast(`Playing ${r}`)}>▶</button><div className="reelCaption"><b>{r}</b><span>@TrendEarn creator • 2h</span></div><div className="reelRail"><button onClick={() => setToast('Demo Reel likes are not yet persisted')}>♥<small>{(i + 1) * 12}K</small></button><button onClick={() => setToast('Demo Reel comments are available on posted Reels')}>💬<small>{(i + 1) * 842}</small></button><button onClick={() => setToast('Share demo Reel')}>↗<small>Share</small></button><button onClick={() => setToast('Reel options opened')}>⋯<small>More</small></button></div></div></article>)}</div></section>}

      {view === 'create' && <section><div className="pageTitle"><span className="eyebrow">AI CREATOR STUDIO</span><h1>Create your next image.</h1><p>Describe any image you want. Choose your own style in the prompt, then generate.</p><button className="ghost full" onClick={() => setView('reels')}>＋ Upload a Reel video</button></div><div className="card timelineComposer"><div className="sectionHead"><div><span className="eyebrow">TIMELINE</span><h2>Create a post</h2><span>Share a photo with text alongside it, or post text by itself.</span></div></div><textarea value={timelineText} onChange={e => setTimelineText(e.target.value)} maxLength={1000} placeholder="What's happening? Add a caption or message…"/><label className="timelinePhotoPicker"><input type="file" accept="image/*" onChange={e => chooseTimelinePhoto(e.target.files?.[0] || null)} />{timelinePhotoPreview ? <img src={timelinePhotoPreview} alt="Selected timeline photo" /> : <span>＋</span>}<div><b>{timelinePhoto ? 'Photo selected' : 'Add photo to timeline'}</b><small>{timelinePhoto?.name || 'Choose one photo from your gallery'}</small></div></label><div className="shareRow"><button className="primary" onClick={createTimelinePost} disabled={timelinePosting}>{timelinePosting ? 'Publishing…' : 'Post to Timeline'}</button>{(timelinePhoto || timelineText) && <button className="ghost" onClick={() => { chooseTimelinePhoto(null); setTimelineText(''); }} disabled={timelinePosting}>Clear</button>}</div></div><div className="card storyUploader"><div className="sectionHead"><div><span className="eyebrow">STORIES</span><h2>Post a Story</h2><span>Choose one photo or video from your gallery. Stories stay live for 24 hours.</span></div></div><label className="upload"><input type="file" accept="image/*,video/*" onChange={e => chooseStory(e.target.files?.[0] || null)} />{storyPreview ? (storyFile?.type.startsWith('video/') ? <video className="uploadPreview" src={storyPreview} controls playsInline /> : <span className="uploadPreview"><img src={storyPreview} alt="Selected Story" /></span>) : <span className="uploadIcon">＋</span>}<b>{storyFile ? 'Story media selected' : 'Tap to choose from gallery'}</b><small>{storyFile?.name || 'Photo or video · 1 item per Story action · photos compress automatically · videos under 650 KB'}</small></label>{storyFile && <div className="shareRow"><button className="primary" onClick={uploadStory} disabled={storyUploading}>{storyUploading ? 'Posting Story…' : 'Post Story'}</button><button className="ghost" onClick={() => chooseStory(null)} disabled={storyUploading}>Cancel</button></div>}</div><div className="studioGrid"><div className="card"><h2>Reference photos</h2><label className="upload"><input type="file" accept="image/*" multiple onChange={e => { const selected = Array.from(e.currentTarget.files || []).filter(file => file.type.startsWith('image/')).slice(0, 3); setReferencePhotos(selected); e.currentTarget.value = ''; }} />{referencePhotos.length ? <span className="uploadPreview">{referencePhotos.map((file, index) => <span key={`${file.name}-${index}`} style={{ display: 'block', padding: '4px 0' }}>{index + 1}. {file.name}</span>)}</span> : <span className="uploadIcon">＋</span>}<b>{referencePhotos.length ? `${referencePhotos.length} photo${referencePhotos.length === 1 ? '' : 's'} selected` : 'Tap to choose photos'}</b><small>{referencePhotos.length ? 'You can select up to 3 reference images' : 'Choose up to 3 JPG, PNG or WEBP images'}</small></label>{referencePhotos.length > 0 && <button className="ghost full" onClick={() => setReferencePhotos([])} disabled={isGenerating}>Remove selected photos</button>}</div></div><div className="card"><h2>Describe the image you want</h2><p className="mutedNote">Be as specific as you like: subject, art style, outfit, colors, background, lighting or mood.</p><textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} placeholder="Example: A cinematic futuristic city at sunset, a stylish person wearing a blue streetwear outfit, realistic photography, dramatic lighting…"/><div className="counter">{description.length}/1000</div></div><button className="primary full createButton" onClick={generatePortrait} disabled={isGenerating}>{isGenerating ? 'Creating…' : '✨ Create Image'}</button>{generatedImage && <div className="card generated"><div className="generatedTop"><div><span className="eyebrow">READY TO SHARE</span><h2>Your portrait is ready</h2></div><button className="iconButton" onClick={downloadPortrait}>↓</button></div><img className="generatedImage" src={generatedImage} alt="Generated TrendEarn image"/><p>Your prompt: {description}</p><div className="shareRow"><button className="primary" onClick={() => createPost('Post')}>Share Post</button><button className="ghost" onClick={() => createPost('Story')}>Add to Story</button><button className="ghost" onClick={() => createPost('Reel')}>Make a Reel</button></div><div className="shareRow"><button className="ghost" onClick={downloadPortrait}>Download image</button><button className="ghost" onClick={downloadPortrait}>Save to device</button></div></div>}</section>}

      {view === 'owner' && ownerMode && <section><div className="pageTitle"><span className="eyebrow">OWNER CONTROL CENTER</span><h1>TrendEarn owner dashboard.</h1><p>Private owner analytics and administration entry point. Owner access is checked by the protected visitor-statistics endpoint.</p></div><div className="statGrid ownerStats"><div><strong>{ownerSummary?.userCount.toLocaleString() || '0'}</strong><span>Registered profiles</span></div><div><strong>{ownerSummary?.uniqueMembers.toLocaleString() || '0'}</strong><span>Unique members</span></div><div><strong>{ownerSummary?.totalVisits.toLocaleString() || '0'}</strong><span>Total visits</span></div><div><strong>{incomingRequests.length.toLocaleString()}</strong><span>Open friend requests</span></div></div><div className="card"><div className="sectionHead"><div><h2>Owner notifications</h2><span>Important app activity will appear here as owner notification services are connected.</span></div></div>{localNotifications.filter(n => n.kind === 'owner' || n.kind === 'system').length ? localNotifications.filter(n => n.kind === 'owner' || n.kind === 'system').map(n => <div className="notificationRow" key={n.id}><div className="notificationIcon">•</div><div><b>{n.title}</b><span>{n.body}</span></div></div>) : <div className="profileEmpty">No owner alerts yet.</div>}<button className="ghost full" onClick={async () => { try { await notifications.subscribe({ showUi: true }); setNotificationPermission('granted'); setToast('Owner alerts enabled on this device'); } catch (e: any) { setToast(e?.message || 'Owner alerts could not be enabled'); } }}>Enable owner alerts</button></div><div className="card"><h2>Administration</h2><p>Use this private area to monitor members, visits, friend activity and the platform's creator economy. Withdrawal review controls can be connected to the owner API when that endpoint is enabled.</p><button className="primary full" onClick={loadVisitorStats}>Refresh owner statistics</button></div><div className="card"><div className="sectionHead"><div><h2>Moderation queue</h2><span>Reports and safety feedback submitted by members.</span></div><button className="ghost" onClick={loadAdminModeration}>↻ Refresh</button></div>{adminReports.length ? adminReports.map(report => <div className="notificationRow" key={report.id}><div className="notificationIcon">⚑</div><div><b>{report.target_type} · {report.status}</b><span>{report.reason}</span><small>Report ID: {report.id}</small><div className="shareRow"><button className="ghost" onClick={() => moderateReport(report, 'dismiss')}>Dismiss</button>{['post','comment','message'].includes(String(report.target_type)) && <button className="danger" onClick={() => moderateReport(report, 'remove')}>Remove content</button>}<button className="ghost" onClick={() => moderateReport(report, 'resolve')}>Resolve</button></div></div></div>) : <div className="profileEmpty">No open reports in the current queue.</div>}{adminFeedback.length ? <div className="adminFeedbackList"><h3>Safety feedback</h3>{adminFeedback.map(item => <div className="notificationRow" key={item.id}><div className="notificationIcon">🛡</div><div><b>{item.category}</b><span>{item.details}</span></div></div>)}</div> : null}</div><div className="card"><div className="sectionHead"><div><h2>Account deletion requests</h2><span>Public requests need independent ownership verification. This queue never deletes an account automatically.</span></div><button className="ghost" onClick={loadAdminModeration}>↻ Refresh</button></div>{adminDeletionRequests.length ? adminDeletionRequests.map(request => <div className="notificationRow" key={request.id}><div className="notificationIcon">⌫</div><div><b>{request.email}</b><span>Status: {String(request.status || 'pending_verification').replaceAll('_', ' ')}</span><small>Submitted: {request.created_at ? new Date(Number(request.created_at)).toLocaleString() : 'Date unavailable'} · Source: {request.source || 'unknown'}</small>{request.review_note ? <small>Review note: {request.review_note}</small> : null}<div className="shareRow">{request.status === 'pending_verification' && <button className="ghost" onClick={() => reviewDeletionRequest(request, 'verify')}>Mark ownership verified</button>}{request.status === 'verified' && <button className="primary" onClick={() => reviewDeletionRequest(request, 'complete')}>Mark deletion completed</button>}{['pending_verification', 'verified'].includes(String(request.status)) && <button className="danger" onClick={() => reviewDeletionRequest(request, 'reject')}>Reject request</button>}</div></div></div>) : <div className="profileEmpty">No external account deletion requests recorded.</div>}<p className="mutedNote">Verification and deletion must be handled separately. Mark a request completed only after you have actually carried out the deletion through the appropriate account process.</p></div></section>}\n\n      {view === 'insights' && <CreatorInsights plannerKey={String(user?.id || user?.email || user?.username || user?.name || 'member')} posts={myProfilePosts} earnings={earnings} signedIn={Boolean(user)} refreshing={earningsBusy} onRefresh={loadEarnings} onOpenEarnings={() => { setView('earnings'); loadEarnings(); }} onOpenPost={post => { setAnalyticsPost(post as Post); }} />}

      {view === 'earnings' && <section><div className="pageTitle"><span className="eyebrow">CREATOR EARNINGS</span><h1>Earn from what you create.</h1><p>Your earnings are estimated from eligible post views, likes and shares. Payouts are temporarily paused while TrendEarn completes production setup; displayed test-version estimates are not a promise of payment.</p></div>{!user ? <div className="card"><h2>Sign in to see your earnings</h2><button className="primary" onClick={signIn}>Sign in</button></div> : earningsBusy && !earnings ? <div className="card"><p>Loading your earnings…</p></div> : <><div className="earningsHero card"><div><span className="eyebrow">AVAILABLE TO WITHDRAW</span><strong className="earningsBalance">${Number(earnings?.available || 0).toFixed(2)}</strong><span>USD available balance</span></div><button className="primary" onClick={loadEarnings}>↻ Refresh</button></div><div className="statGrid earningsStats"><div><strong>${Number(earnings?.lifetime || 0).toFixed(2)}</strong><span>Lifetime earnings</span></div><div><strong>{Number(earnings?.views || 0).toLocaleString()}</strong><span>Eligible views</span></div><div><strong>{Number(earnings?.likes || 0).toLocaleString()}</strong><span>Likes</span></div><div><strong>{Number(earnings?.shares || 0).toLocaleString()}</strong><span>Shares</span></div></div><div className="card"><div className="sectionHead"><div><h2>Request a withdrawal</h2><span>Minimum payout is $10</span></div></div><div className="mutedNote">Payout requests are currently disabled. Your estimated balance remains visible for testing, but no withdrawal can be submitted until payments are officially activated.</div><div className="withdrawGrid"><label>Amount (USD)<input type="number" min="10" step="0.01" value={withdrawAmount} onChange={e => setWithdrawAmount(e.target.value)} placeholder="10.00" /></label><label>Payout method<select value={withdrawMethod} onChange={e => setWithdrawMethod(e.target.value)}><option>Bank transfer</option><option>Mobile money</option><option>PayPal</option></select></label><label className="wideField">Payout destination<input value={withdrawDestination} onChange={e => setWithdrawDestination(e.target.value)} placeholder="Account, wallet or payout address" /></label></div><button className="primary full" onClick={requestWithdrawal} disabled={PAYMENT_PAUSED || withdrawBusy}>{PAYMENT_PAUSED ? 'Payouts temporarily paused' : withdrawBusy ? 'Submitting…' : 'Request payout'}</button></div><div className="card"><div className="sectionHead"><div><h2>Withdrawal history</h2><span>Track every payout request</span></div></div>{earnings?.withdrawals?.length ? earnings.withdrawals.map((w: any) => <div className="withdrawalRow" key={w.id}><div><b>${Number(w.amount).toFixed(2)}</b><span>{w.method} · {w.destination}</span></div><span className={`withdrawalStatus ${w.status}`}>{w.status}</span></div>) : <div className="profileEmpty">No withdrawal requests yet.</div>}</div><div className="card"><h3>Current test-version estimate rates</h3><p>$0.001 per eligible view, $0.01 per like and $0.02 per share.</p><p className="mutedNote">These rates are for testing and may change before launch. Final eligibility, fraud checks, payout terms and payment availability must be confirmed before real rewards are enabled.</p></div></>}</section>}

      {view === 'friends' && <section><div className="pageTitle"><div className="friendsTitleRow"><div><span className="eyebrow">PEOPLE</span><h1>Find your people.</h1><p>Send a request, accept requests, and keep your real friendships connected.</p></div></div><span className="eyebrow">PEOPLE</span><h1>Find your people.</h1><p>Send a request, accept requests, and keep your real friendships connected.</p></div>{incomingRequests.length > 0 && <div className="card friendRequests"><div className="sectionHead"><div><h2>Friend requests</h2><span>People who want to connect with you</span></div></div>{incomingRequests.map(request => <div className="friendRow" key={request.id}><div className="miniAvatar">{request.photo_url ? <img src={request.photo_url} alt="" /> : request.display_name.slice(0, 1).toUpperCase()}</div><div><b>{request.display_name}</b><span>Sent you a friend request</span></div><button className="primary" onClick={() => acceptFriendRequest(request)}>Accept</button></div>)}</div>}<div className="searchBar">⌕ <input placeholder="Search profiles" onChange={() => undefined} /></div><div className="card friendList">{profiles.filter(profile => profile.user_id !== user?.id).map(profile => { const state = friendStates[profile.user_id] || 'none'; return <div className="friendRow clickableProfile" key={profile.user_id} onClick={() => openProfile(profile)}><div className="miniAvatar">{profile.photo_url ? <img src={profile.photo_url} alt="" /> : profile.display_name.slice(0, 1).toUpperCase()}</div><div><b>{profile.display_name}{profile.verified && <VerifiedBadge />}</b><span>{state === 'friends' ? 'Friends' : state === 'pending_sent' ? 'Friend request sent' : state === 'pending_received' ? 'Request waiting for you' : 'Tap to view profile and posts'}</span></div><div className="profileListActions"><button className={followedIds.includes(profile.user_id) ? 'ghost' : 'primary'} onClick={e => { e.stopPropagation(); toggleFollow(profile); }}>{followedIds.includes(profile.user_id) ? '✓ Following' : '☆ Follow'}</button><button className={state === 'friends' ? 'ghost' : 'primary'} disabled={state !== 'none'} onClick={e => { e.stopPropagation(); sendFriendRequest(profile); }}>{state === 'friends' ? 'Friends' : state === 'pending_sent' ? 'Sent ✓' : state === 'pending_received' ? 'Accept above' : '＋ Add Friend'}</button></div></div>; })}</div></section>}

      {safetyOpen && <div className="modalBackdrop" onClick={() => !safetyBusy && setSafetyOpen(false)}><div className="modal card legalModal" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">TREND EARN SAFETY CENTER</span><h2>Report a safety concern</h2><span>You can contact TrendEarn from inside the app about child safety, harassment, scams, sexual content or other concerns.</span><small className="safetyContact">Safety contact: <a href="mailto:trendearnsafety@gmail.com">trendearnsafety@gmail.com</a></small></div><button className="ghost" onClick={() => setSafetyOpen(false)} disabled={safetyBusy}>Close</button></div><label>Concern<select value={safetyCategory} onChange={e => setSafetyCategory(e.target.value)}><option>Child safety concern</option><option>Harassment or bullying</option><option>Scam or fraud</option><option>Sexual content</option><option>Threats or violence</option><option>Other</option></select></label><label>Details<textarea value={safetyDetails} onChange={e => setSafetyDetails(e.target.value)} maxLength={1000} placeholder="Describe what happened and where it happened on TrendEarn…" /></label><button className="primary full" onClick={submitSafetyFeedback} disabled={safetyBusy}>{safetyBusy ? 'Submitting…' : 'Submit safety report'}</button><button className="ghost full" onClick={() => setLegalOpen('child-safety')}>Read Child Safety Standards</button></div></div>}
      {legalOpen && <div className="modalBackdrop" onClick={() => setLegalOpen(null)}><div className="modal card legalModal" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">TREND EARN SAFETY & POLICY</span><h2>{legalOpen === 'privacy' ? 'Privacy Policy' : legalOpen === 'terms' ? 'Terms of Use' : legalOpen === 'community' ? 'Community Guidelines' : 'Child Safety Standards'}</h2></div><button className="ghost" onClick={() => setLegalOpen(null)}>Close</button></div><div className="legalCopy">{legalOpen === 'privacy' && <><p>TrendEarn is intended only for adults aged 18 or older. Depending on the features you use, we may process your account and profile details, date of birth and age-visibility choice, posts, comments, reactions, stories, reels, messages, uploaded media, social relationships, reports, blocks, notifications and creator or transaction records when those features are available.</p><p>We use this information to operate and secure accounts, check adult eligibility, show content, provide social features, handle reports and deletion requests, prevent abuse, and maintain the service. Date of birth is used for age eligibility and is not intended to be displayed publicly by default.</p><p>Content you publish may be visible to other users. Service providers may process information needed to host the app, store media, support authentication or deliver notifications. TrendEarn does not sell personal information to advertisers. Payment processing is currently paused.</p><p>You can start account deletion from Profile settings or use the public <a href="https://retrofriends-dydjl7.v2.appdeploy.ai/account-deletion.html" target="_blank" rel="noreferrer">Account Deletion page</a>. Ownership may be verified before a request is processed, and limited records may be retained where required for legal compliance, security or fraud prevention.</p><p>Read the complete <a href="https://retrofriends-dydjl7.v2.appdeploy.ai/privacy.html" target="_blank" rel="noreferrer">TrendEarn Privacy Policy</a>. Child-safety concerns can be sent to <a href="mailto:trendearnsafety@gmail.com">trendearnsafety@gmail.com</a>.</p></>}{legalOpen === 'terms' && <><p>TrendEarn is for people aged 18 or older. You must provide accurate information and must not create or use an account if you are under 18.</p><p>You are responsible for your account activity and the content you upload. Do not impersonate others, expose private information, harass or exploit people, share unlawful material, or use TrendEarn for scams, threats, spam or other abusive conduct.</p><p>Users can report content, comments, messages and profiles using the available in-app tools and block users. TrendEarn may review reports, remove content, restrict features or suspend accounts when appropriate. Creator statistics and estimated earnings are not a promise of cash payment; payment processing is currently paused.</p><p>Read the complete <a href="https://retrofriends-dydjl7.v2.appdeploy.ai/terms.html" target="_blank" rel="noreferrer">Terms of Use</a> and <a href="https://retrofriends-dydjl7.v2.appdeploy.ai/community-guidelines.html" target="_blank" rel="noreferrer">Community Guidelines</a>.</p></>}{legalOpen === 'community' && <><p>Be respectful. Harassment, bullying, credible threats, impersonation, scams, spam, non-consensual intimate content, exploitation and privacy-invasive behavior are prohibited.</p><p>Child sexual abuse and exploitation, grooming, sextortion, trafficking and sexualization of minors are strictly prohibited. Report concerning posts, comments, messages or profiles using TrendEarn's in-app reporting tools. Reports may lead to content removal or account restrictions.</p><p>Read the complete <a href="https://retrofriends-dydjl7.v2.appdeploy.ai/community-guidelines.html" target="_blank" rel="noreferrer">Community Guidelines</a>.</p></>}{legalOpen === 'child-safety' && <><p>TrendEarn is an adults-only service for people aged 18 or older and prohibits child sexual abuse and exploitation (CSAE), child sexual abuse material (CSAM), grooming, sextortion involving minors, trafficking, sexualization of minors and attempts to exploit children.</p><p>Users can report concerning posts, comments, messages and profiles in the app or submit safety feedback through the Safety Center. TrendEarn may remove content, restrict or terminate accounts, and escalate matters to relevant authorities or specialized child-safety organizations when legally required or appropriate.</p><p><strong>Child-safety contact:</strong> <a href="mailto:trendearnsafety@gmail.com">trendearnsafety@gmail.com</a></p><p>Read the full <a href="https://retrofriends-dydjl7.v2.appdeploy.ai/child-safety.html" target="_blank" rel="noreferrer">Child Safety Standards</a>.</p></>}</div></div></div>}

      {subscriptionTarget && <div className="modalBackdrop" onClick={() => !subscriptionBusy && setSubscriptionTarget(null)}><div className="modal card paymentModal creatorSubscriptionModal" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">CREATOR SUBSCRIPTION</span><h2>Support {subscriptionTarget.name}</h2><span>Choose a monthly amount to support this TrendEarn creator.</span></div><button className="ghost" onClick={() => setSubscriptionTarget(null)} disabled={subscriptionBusy}>Close</button></div><div className="creatorSubscriptionBadge">{subscriptionTarget.verified && <VerifiedBadge />} <b>Support a creator</b><small>Subscriptions are open to everyone. No follower or friend minimum.</small></div><div className="creatorSubscriptionPlans">{[500, 1000, 3000].map(amount => <button key={amount} className={subscriptionAmount === amount ? 'selected' : ''} onClick={() => setSubscriptionAmount(amount)}><b>₦{amount.toLocaleString()}</b><small>per month</small></button>)}</div><div className="creatorSubscriptionSplit"><b>Proposed monthly split</b><span>Creator share · 85% (₦{Math.round(subscriptionAmount * .85).toLocaleString()})</span><span>TrendEarn commission · 15% (₦{Math.round(subscriptionAmount * .15).toLocaleString()})</span></div><div className="creatorSubscriptionPaused"><b>Payments are not active yet</b><span>You can save your interest in supporting this creator. No money will be collected and this will not create an active subscription or earnings until secure checkout is enabled.</span></div><small className="creatorSupportCount">{creatorSupport.count} people have saved a support interest for this creator. This is not a paid subscriber count.</small><button className="primary full" onClick={saveCreatorSupportInterest} disabled={subscriptionBusy}>{subscriptionBusy ? 'Saving…' : 'Notify me when subscriptions launch'}</button></div></div>}

      {verificationOpen && <div className="modalBackdrop" onClick={() => setVerificationOpen(false)}><div className="modal card paymentModal" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">VERIFICATION</span><h2>{verificationStatus.verified ? 'Verified badge active' : 'Get the blue badge'}</h2><span>{verificationStatus.verified ? 'Your monthly verification subscription is active.' : 'Subscribe monthly before the blue badge is added to your profile.'}</span></div><button className="ghost" onClick={() => setVerificationOpen(false)}>Close</button></div>{verificationStatus.verified ? <><div className="paymentPlan"><b>TrendEarn Verified</b><span>₦{Number(verificationStatus.monthlyAmountNgn || 1000).toLocaleString()}/month · Active ✓</span></div><button className="primary full" onClick={openSubscriptionManager}>Manage subscription</button></> : <><div className="paymentPlan"><b>Monthly verification</b><span>₦{Number(verificationStatus.monthlyAmountNgn || 1000).toLocaleString()}/month</span><small>Payment is securely processed before the badge is activated.</small></div><button className="primary full" onClick={startVerificationPayment} disabled={verificationBusy}>{PAYMENT_PAUSED ? 'Payments temporarily paused' : verificationBusy ? 'Opening secure payment…' : 'Continue to payment'}</button></>}</div></div>}

      {notificationsOpen && <div className="modalBackdrop" onClick={() => setNotificationsOpen(false)}><div className="modal card notificationsPanel" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">NOTIFICATIONS</span><h2>Your TrendEarn alerts</h2><span>{unreadOtherCount ? `${unreadOtherCount} new alert${unreadOtherCount === 1 ? '' : 's'}` : 'You are all caught up.'}</span></div><button className="ghost" onClick={() => setNotificationsOpen(false)}>Close</button></div>{localNotifications.filter(n => n.kind !== 'friend').map(n => <div className="notificationRow" key={n.id}><div className="notificationIcon">•</div><div><b>{n.title}</b><span>{n.body}</span></div></div>)}{!localNotifications.filter(n => n.kind !== 'friend').length && <div className="profileEmpty">No other alerts yet.</div>}<div className="notificationSettings"><b>Device notifications</b><span>{notificationPermission === 'granted' ? 'Enabled on this device.' : notificationPermission === 'denied' ? 'Blocked by your browser/device. Allow TrendEarn notifications in your device/browser settings.' : notificationPermission === 'unsupported' ? 'Not supported in this browser.' : 'Enable device alerts for TrendEarn updates.'}</span>{notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && <button className="primary" onClick={enableNotifications}>🔔 Enable device alerts</button>}</div></div></div>}\n\n      {selectedProfile && <div className="modalBackdrop" onClick={() => setSelectedProfile(null)}><div className="modal profileDetail profilePublicShowcase" onClick={e => e.stopPropagation()}><div className="profileShowcaseHeader publicProfileHeader"><button className="profileBackButton" onClick={() => setSelectedProfile(null)} aria-label="Close profile">‹</button><div className="profileBrandMini"><TrendEarnMark /><b>TrendEarn</b></div><button className="profileMenuButton" onClick={() => reportContent('profile', selectedProfile.user_id)} aria-label="Report profile">!</button></div><div className="profileShowcaseBody"><div className="profileIdentity"><button className="profileShowcaseAvatar profileAvatarClickable" onClick={() => setToast('You are already viewing this profile')} aria-label={`View ${selectedProfile.display_name}'s profile picture`}>{selectedProfile.photo_url ? <img src={selectedProfile.photo_url} alt={selectedProfile.display_name} /> : <span>{selectedProfile.display_name.slice(0, 1).toUpperCase()}</span>}</button><div className="profileIdentityText"><h1>{selectedProfile.display_name}{selectedProfile.verified && <VerifiedBadge large />}</h1><span className="profileHandle">@{selectedProfile.display_name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 22) || 'trendearnuser'}</span><span className="topCreatorPill">★ Top Creator</span></div></div><div className="profileStats"><button onClick={() => setToast(`${selectedProfilePosts.length} posts`)}><strong>{selectedProfilePosts.length}</strong><span>Posts</span></button><button onClick={() => setToast('Followers are shown from the member profile data') }><strong>{Number((selectedProfile as PublicProfile & { followers?: number }).followers || 0)}</strong><span>Followers</span></button><button onClick={() => setToast('Following is shown from the member profile data') }><strong>{Number((selectedProfile as PublicProfile & { following?: number }).following || 0)}</strong><span>Following</span></button></div><div className="profileBadgeRow"><span>♛</span><span>✦</span><span>🏆</span><span>♻</span></div><p className="profileBio">{selectedProfile.bio || 'No bio added yet — add one in Profile settings.'}</p><div className="profileLinks"><button onClick={() => setToast('Portfolio link opened')}>↗ My Portfolio</button><button onClick={() => setToast('YouTube channel opened')}>▶ YouTube Channel</button><button onClick={() => setToast('Website link opened')}>↗ Website</button></div><div className="profilePrimaryActions"><button className="profileFollowButton" disabled={selectedProfile.user_id === user?.id} onClick={() => toggleFollow(selectedProfile)}>{selectedProfile.user_id === user?.id ? 'Your profile' : followedIds.includes(selectedProfile.user_id) ? '✓ Following' : '☆ Follow'}</button><button className="profileMessageButton" disabled={selectedProfile.user_id === user?.id} onClick={() => openChatWith(selectedProfile)}>➤ Message</button>{selectedProfile.user_id !== String(user?.id || user?.userId || '') && <button className="creatorSubscribeButton" onClick={() => openCreatorSubscription(selectedProfile.user_id, selectedProfile.display_name, Boolean(selectedProfile.verified))}>＋ Subscribe</button>}</div>{selectedProfile.user_id !== user?.id && <div className="shareRow"><button className="ghost" onClick={() => reportContent('profile', selectedProfile.user_id)}>Report profile</button><button className="ghost" onClick={() => toggleBlockUser(selectedProfile)}>{blockedIds.includes(String(selectedProfile.user_id)) ? 'Unblock user' : 'Block user'}</button></div>}<div className="profileTabs"><button className="active">All Videos</button><button onClick={() => setToast('Gifts view opened')}>Gifts</button><button onClick={() => setToast('Exclusive content opened')}>◆ Exclusive</button></div><div className="profileWallBar publicWallTitle"><div><span className="profileSectionEyebrow">WALL</span><h3>{selectedProfile.display_name}'s posts</h3></div><span>{selectedProfilePosts.length} {selectedProfilePosts.length === 1 ? 'post' : 'posts'}</span></div>{profileDetailBusy ? <div className="profileFeatureEmpty"><div>⌛</div><span>Loading profile wall…</span></div> : selectedProfilePosts.length ? <div className="profileShowcaseGrid">{selectedProfilePosts.map(p => <button className="profileShowcaseTile" key={p.id} onClick={() => openPost(p)}>{p.videoUrl ? <video src={p.videoUrl} muted playsInline /> : p.imageUrl ? <img src={p.imageUrl} alt={p.text} /> : <div className="profileTextTile"><span>{p.kind || 'Post'}</span><b>{p.text}</b></div>}<span className="profileTileViews">▶ {p.views.toLocaleString()}</span></button>)}</div> : <div className="profileFeatureEmpty"><div>＋</div><b>This friend has no posts yet</b><span>When they share on TrendEarn, their wall will appear here.</span></div>}</div></div></div>}

      {view === 'chats' && <section><div className="pageTitle"><div className="sectionHead"><div><span className="eyebrow">MESSAGES</span><h1>Chat & Inbox</h1><p>Open a person's profile and tap Message, or choose a conversation below.</p></div><div className="shareRow"><button className="ghost" onClick={leaveInbox}>← Back</button><button className="primary" onClick={loadInbox}>↻ Refresh</button></div></div></div>{!selectedChatUserId && <div className="card"><div className="sectionHead"><div><h2>Your inbox</h2><span>Conversations with TrendEarn members</span></div></div>{inbox.length ? inbox.map(conversation => { const inboxProfile: PublicProfile = { user_id: conversation.other_user_id, display_name: conversation.other_name, photo_url: conversation.other_photo_url }; return <div className="friendRow clickableProfile" key={conversation.other_user_id} onClick={() => openChatWith(inboxProfile)}><button className="inboxProfileButton" onClick={e => { e.stopPropagation(); openProfile(inboxProfile); }} aria-label={`Open ${conversation.other_name}'s profile`}><div className="miniAvatar">{conversation.other_photo_url ? <img src={conversation.other_photo_url} alt="" /> : conversation.other_name.slice(0, 1).toUpperCase()}</div><div><b>{conversation.other_name}</b><span>View profile and posts</span></div></button><button className="ghost inboxMessageButton" onClick={e => { e.stopPropagation(); openChatWith(inboxProfile); }}>💬 Message</button><div className="inboxCallActions"><button aria-label={`Audio call ${conversation.other_name}`} title="Audio call" onClick={e => { e.stopPropagation(); setSelectedChatUserId(conversation.other_user_id); startCall('audio', conversation.other_user_id); }}>☎</button><button aria-label={`Video call ${conversation.other_name}`} title="Video call" onClick={e => { e.stopPropagation(); setSelectedChatUserId(conversation.other_user_id); startCall('video', conversation.other_user_id); }}>▣</button></div></div>}) : <div className="profileEmpty">No conversations yet. Go to Friends, open a person's profile, and tap <b>💬 Message</b>.</div>}</div>}{selectedChatUserId && <div className="card chat"><div className="chatHeader"><button className="ghost" onClick={() => { setSelectedChatUserId(''); setMessages([]); loadInbox(); }}>← Inbox</button><div className="miniAvatar">{(() => { const p = profiles.find(x => x.user_id === selectedChatUserId); return p?.photo_url ? <img src={p.photo_url} alt="" /> : (p?.display_name || inbox.find(x => x.other_user_id === selectedChatUserId)?.other_name || 'T').slice(0, 1).toUpperCase(); })()}</div><div><b>{profiles.find(x => x.user_id === selectedChatUserId)?.display_name || inbox.find(x => x.other_user_id === selectedChatUserId)?.other_name || 'TrendEarn member'}</b><span>Private conversation</span></div><div className="chatHeaderActions"><button aria-label="Start audio call" title="Audio call" onClick={() => startCall('audio')}>☎<span className="callButtonLabel">Audio</span></button><button aria-label="Start video call" title="Video call" onClick={() => startCall('video')}>▣<span className="callButtonLabel">Video</span></button><button aria-label="Report conversation" title="Report conversation" onClick={() => reportContent('message', selectedChatUserId)}>⚑</button><button aria-label="Block or unblock member" title="Block or unblock member" onClick={() => { const target = profiles.find(x => x.user_id === selectedChatUserId) || { user_id: selectedChatUserId, display_name: inbox.find(x => x.other_user_id === selectedChatUserId)?.other_name || 'TrendEarn member', photo_url: inbox.find(x => x.other_user_id === selectedChatUserId)?.other_photo_url || '' }; toggleBlockUser(target); }}>⛔</button></div></div><div className="messages">{chatLoading ? <div className="profileEmpty">Loading conversation…</div> : messages.length ? messages.map((m, i) => <div className={`bubble ${String(m.sender_id || '') === String(user?.id || user?.userId) || m.from === displayName ? 'mine' : ''}`} key={m.id || i}><small>{m.from}</small><div>{m.text}</div>{m.id && <button className="textButton" onClick={() => reportContent('message', m.id || '')}>Report</button>}</div>) : <div className="profileEmpty">No messages yet. Say hello 👋</div>}</div><div className="composer"><input value={chatText} onChange={e => setChatText(e.target.value)} placeholder="Write a message…" onKeyDown={e => { if (e.key === 'Enter') sendMessage(); }}/><button className="primary" onClick={sendMessage}>Send</button></div></div>}{!selectedChatUserId && <div className="card callCard"><span className="eyebrow">FACE-TO-FACE</span><h2>Stay connected.</h2><p>Audio and video call invitations are enabled. Live in-app audio/video connection is still being completed.</p></div>}</section>}

      {view === 'profile' && <section className="profileShowcasePage"><div className="profileShowcaseHeader"><button className="profileBackButton" onClick={() => setView('home')} aria-label="Back to home">‹</button><div className="profileBrandMini"><TrendEarnMark /><b>TrendEarn</b></div><button className="profileMenuButton" onClick={() => setLegalOpen('privacy')} aria-label="Open privacy policy">i</button></div><div className="profileShowcaseBody"><div className="profileIdentity"><div className="profileShowcaseAvatar">{currentAvatar ? <img src={currentAvatar} alt="Profile" /> : <span>{displayName.slice(0, 1).toUpperCase()}</span>}<label className="profileAvatarCamera" aria-label="Upload profile photo">＋<input type="file" accept="image/*" onChange={e => chooseProfilePhoto(e.target.files?.[0] || null)} /></label></div><div className="profileIdentityText"><h1>{displayName}{isVerified && <button className="verificationBadgeButton" onClick={() => setVerificationOpen(true)} aria-label="Manage verification subscription"><VerifiedBadge large /></button>}</h1><span className="profileHandle">@{displayName.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 22) || 'trendearnuser'}</span><span className="topCreatorPill">★ Top Creator</span></div></div><button className={`verificationEntry ${isVerified ? 'active' : ''}`} onClick={() => setVerificationOpen(true)} aria-label={isVerified ? 'Manage verification subscription' : 'Get verified'}><span className="verificationEntryIcon">{isVerified ? <VerifiedBadge /> : '✓'}</span><span className="verificationEntryCopy"><b>{isVerified ? 'Verified badge active' : 'Get verified'}</b><small>{isVerified ? 'Manage your monthly subscription' : 'Subscribe monthly to get the blue badge'}</small></span><span className="verificationEntryArrow">›</span></button><div className="profileStats"><button onClick={() => void openProfileList('timeline')}><strong>{myProfilePosts.length}</strong><span>Timeline</span></button><button onClick={() => void openProfileList('friends')}><strong>{friends.length.toLocaleString()}</strong><span>Friends</span></button><button onClick={() => void openProfileList('followers')}><strong>{profileFollowers.toLocaleString()}</strong><span>Followers</span></button></div><div className="profileBadgeRow"><span>♛</span><span>✦</span><span>🏆</span><span>♻</span></div><p className="profileBio">{profileBio || 'No bio added yet — add one in Profile settings.'}</p><div className="profileLinks"><button onClick={() => setToast('Portfolio link opened')}>↗ My Portfolio</button><button onClick={() => setToast('YouTube channel opened')}>▶ YouTube Channel</button><button onClick={() => setToast('Website link opened')}>↗ Website</button></div><div className="profilePrimaryActions"><button className="profileFollowButton" onClick={() => setToast('You are viewing your own profile')}>☆ Follow</button><button className="profileMessageButton" onClick={() => setToast('Your own profile cannot be messaged')}>➤ Message</button></div><div className="profileTabs"><button className={profileTab === 'videos' ? 'active' : ''} onClick={() => setProfileTab('videos')}>All Videos</button><button className={profileTab === 'gifts' ? 'active' : ''} onClick={() => setProfileTab('gifts')}>Gifts</button><button className={profileTab === 'exclusive' ? 'active' : ''} onClick={() => setProfileTab('exclusive')}>◆ Exclusive</button></div>{profileTab === 'exclusive' && <div className="profileFilterRow"><button className="active">All</button><button>Unlocked</button></div>}{profileTab === 'gifts' ? <div className="profileFeatureEmpty"><div>🎁</div><b>Gifts</b><span>Creator gifts and supporter content will appear here.</span></div> : myProfilePosts.length ? <div className="profileShowcaseGrid">{myProfilePosts.map(post => <button className="profileShowcaseTile" key={post.id} onClick={() => openPost(post)}>{post.videoUrl ? <video src={post.videoUrl} muted playsInline /> : post.imageUrl ? <img src={post.imageUrl} alt={post.text} /> : <div className="profileTextTile"><span>TrendEarn</span><b>{post.text}</b></div>}{profileTab === 'exclusive' && <span className="exclusiveDiamond">◆</span>}<span className="profileTileViews">▶ {post.views.toLocaleString()}</span></button>)}</div> : <div className="profileFeatureEmpty"><div>＋</div><b>No posts yet</b><span>Share your first TrendEarn post to build your profile wall.</span></div>}<div className="profileEditCard"><div><b>Customize your profile</b><span>Update your name, photo and creator details.</span></div><button className="ghost" onClick={() => document.getElementById('profile-settings')?.scrollIntoView({ behavior: 'smooth' })}>Edit profile</button></div><div id="profile-settings" className="profileSettingsCard"><h2>Profile settings</h2><label>Name<input value={profileName} onChange={e => setProfileName(e.target.value)} /></label><label>Bio<textarea value={profileBio} maxLength={500} onChange={e => setProfileBio(e.target.value)} placeholder="Tell people a little about yourself…" /></label><label className="profileUpload"><input type="file" accept="image/*" onChange={e => chooseProfilePhoto(e.target.files?.[0] || null)} />{currentAvatar ? <img src={currentAvatar} alt="Profile preview" /> : <span>＋</span>}<div><b>{profilePhotoName ? 'New photo selected' : 'Choose a profile photo'}</b><small>{profilePhotoName || 'JPG, PNG or WEBP • square photos look best'}</small></div></label><button className="profileSaveButton" onClick={saveProfile} disabled={profileSaving}>{profileSaving ? 'Saving profile…' : 'Save profile'}</button></div><div className="profileCreatorTools"><div><span className="profileSectionEyebrow">CREATOR</span><h2>Creator analytics & earnings</h2><p>Track content performance and open your private Earn Dashboard.</p></div><div className="shareRow"><button className="primary" onClick={() => { setView('insights'); loadEarnings(); }}>Creator Insights</button><button className="ghost" onClick={() => { setView('earnings'); loadEarnings(); }}>My Earn Dashboard</button>{ownerAuthorized && <><button className="ghost" onClick={loadVisitorStats}>View stats</button><button className="ghost" onClick={openOwnerDashboard} disabled={ownerLoading}>{ownerLoading ? 'Checking owner access…' : 'Owner Dashboard'}</button></>}</div>{visitorStats && ownerAuthorized && <div className="statGrid"><div><strong>{visitorStats.uniqueMembers.toLocaleString()}</strong><span>Unique members</span></div><div><strong>{visitorStats.totalVisits.toLocaleString()}</strong><span>Total visits</span></div></div>}</div>{user && <div className="card creatorSupportDashboard"><div className="sectionHead"><div><span className="eyebrow">CREATOR SUPPORT</span><h2>Subscription interest</h2><span>People who have asked to support your account when subscriptions launch.</span></div><button className="ghost" onClick={async () => { try { const result = await api.get('/api/creator-support/' + encodeURIComponent(String(user?.id || user?.userId || ''))); setCreatorSupport({ count: Number(result.data?.count || 0), supporters: Array.isArray(result.data?.supporters) ? result.data.supporters : [] }); } catch { setToast('Support interests could not be loaded.'); } }}>↻ Refresh</button></div><div className="statGrid"><div><strong>{creatorSupport.count}</strong><span>Support interests</span></div><div><strong>₦{creatorSupport.supporters.reduce((sum, item) => sum + Number(item.amount_ngn || 0), 0).toLocaleString()}</strong><span>Potential monthly support · unpaid</span></div></div>{creatorSupport.supporters.length ? creatorSupport.supporters.map(item => <div className="notificationRow" key={item.user_id + '-' + item.created_at}><div className="notificationIcon">♥</div><div><b>{item.name}</b><span>Interested in ₦{Number(item.amount_ngn).toLocaleString()}/month · awaiting payment setup</span></div></div>) : <div className="profileEmpty">No support interests yet. Once someone saves an interest from your Subscribe button, it will appear here. These are not paid subscriptions or withdrawable earnings.</div>}</div>}{user && <div className="card blockedAccountsCard"><div className="sectionHead"><div><h2>Blocked Accounts</h2><span>Review members you have blocked and unblock them whenever you choose.</span></div><button className="ghost" onClick={() => api.get('/api/blocks').then(result => setBlockedIds((result.data?.blockedIds || []) as string[])).catch(() => setToast('Blocked accounts could not be refreshed'))}>↻ Refresh</button></div>{blockedIds.length ? blockedIds.map(id => { const blockedProfile = profiles.find(item => String(item.user_id) === String(id)); const target: PublicProfile = blockedProfile || { user_id: String(id), display_name: 'TrendEarn member', photo_url: '' }; return <div className="friendRow" key={id}><div className="miniAvatar">{target.photo_url ? <img src={target.photo_url} alt="" /> : target.display_name.slice(0, 1).toUpperCase()}</div><div className="friendInfo"><b>{target.display_name}</b><span>Blocked account</span></div><button className="primary" onClick={() => void toggleBlockUser(target)}>Unblock</button></div>; }) : <div className="profileEmpty">You have no blocked accounts.</div>}</div>}{user && <><button className="danger full" onClick={deleteAccount} disabled={deletionBusy}>{deletionBusy ? 'Deleting account…' : 'Delete my TrendEarn account'}</button><button className="danger full" onClick={signOut}>Sign out</button></>}</div></section>}
    </main>

    <nav className="bottomNav timelineBottomNav">{([['home', '⌂', 'Home'], ['reels', '▣', 'Reels'], ['create', '⊕', 'Create'], ['friends', 'Friends'], ['chats', '✉', 'Inbox']] as const).map(([v, icon, label]) => <button className={view === v ? 'active' : ''} onClick={() => { if (v === 'chats') openInboxFromCurrentView(); else setView(v); }} key={v}><span className="navIcon">{v === 'friends' ? <UsersRound size={23} strokeWidth={2.1} /> : icon}{v === 'friends' && incomingRequests.length > 0 && <b className="navBadge">{incomingRequests.length > 9 ? '9+' : incomingRequests.length}</b>}{v === 'chats' && unreadMessageCount > 0 && <b className="navBadge">{unreadMessageCount > 9 ? '9+' : unreadMessageCount}</b>}</span><small>{label}</small></button>)}<button className={view === 'earnings' ? 'active' : ''} onClick={() => { setView('earnings'); loadEarnings(); }}><span className="navIcon">$</span><small>Earn</small></button></nav>

    {promotionOpen && <div className="modalBackdrop" onClick={() => !promotionBusy && setPromotionOpen(null)}><div className="modal card promotionModal promotionCenterModal" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">TREND EARN PROMOTION CENTER</span><h2>Grow your reach & creator earnings</h2><span>Choose how you want this content to work for you.</span></div><button className="ghost" onClick={() => setPromotionOpen(null)} disabled={promotionBusy}>Close</button></div><div className="promotionModeTabs"><button className={promotionMode === 'boost' ? 'active' : ''} onClick={() => setPromotionMode('boost')}>Self-Boost</button><button className={promotionMode === 'collab' ? 'active' : ''} onClick={() => setPromotionMode('collab')}>Brand / Collaboration</button><button className={promotionMode === 'featured' ? 'active' : ''} onClick={() => setPromotionMode('featured')}>Featured Slots</button></div><div className="promotionPreview">{promotionOpen.imageUrl ? <img src={promotionOpen.imageUrl} alt={promotionOpen.text || 'Post to promote'} /> : promotionOpen.videoUrl ? <video src={promotionOpen.videoUrl} controls playsInline /> : <div><b>{promotionOpen.author}</b><span>{promotionOpen.text || 'TrendEarn post'}</span></div>}</div>{promotionMode === 'boost' && <div className="promotionPackageGrid"><button onClick={() => { setPromotionAmount('2500'); setPromotionDays('1'); }}><b>Starter Boost</b><span>1,000–3,000 views · 24 hours</span><strong>₦2,500</strong><small>Platform keeps 100%</small></button><button onClick={() => { setPromotionAmount('7000'); setPromotionDays('2'); }}><b>Growth Boost</b><span>5,000–12,000 views · 48 hours</span><strong>₦7,000</strong><small>10% creator cashback</small></button><button onClick={() => { setPromotionAmount('20000'); setPromotionDays('3'); }}><b>Viral Push</b><span>20,000–50,000 views · 72 hours</span><strong>₦20,000</strong><small>15% creator cashback</small></button><button onClick={() => { setPromotionAmount('50000'); setPromotionDays('7'); }}><b>Premium Campaign</b><span>Custom reach · up to 7 days</span><strong>₦50,000+</strong><small>20% creator cashback</small></button></div>}{promotionMode === 'collab' && <div className="promotionPackageGrid"><button onClick={() => setToast('Story Mention package selected')}><b>Story Mention</b><span>24 hours · creator sets final rate</span><strong>$15–$40</strong><small>Platform fee: 25% standard</small></button><button onClick={() => setToast('Feed Post package selected')}><b>Feed Post</b><span>Sponsored feed placement</span><strong>$40–$120</strong><small>Creator receives 75% after standard fee</small></button><button onClick={() => setToast('Reel package selected')}><b>Reel / Video</b><span>Sponsored short-form content</span><strong>$60–$200</strong><small>Creator receives 75% after standard fee</small></button><button onClick={() => setToast('Full Campaign package selected')}><b>Full Campaign</b><span>Post + Story + Reel</span><strong>$150–$500</strong><small>Creator receives 75% after standard fee</small></button></div>}{promotionMode === 'featured' && <div className="promotionPackageGrid"><button onClick={() => { setPromotionAmount('50000'); setPromotionDays('1'); }}><b>Top Feed Feature</b><span>24 hours · high-visibility slot</span><strong>₦50,000–₦100,000</strong><small>10–15% creator share when applicable</small></button><button onClick={() => { setPromotionAmount('30000'); setPromotionDays('2'); }}><b>Story Highlight</b><span>48 hours · featured story</span><strong>₦30,000–₦60,000</strong><small>10% creator share when applicable</small></button><button onClick={() => { setPromotionAmount('65000'); setPromotionDays('3'); }}><b>Explore / Trending</b><span>72 hours · premium discovery</span><strong>₦65,000–₦150,000</strong><small>15% creator share when applicable</small></button></div>}<div className="promotionFields"><label>Budget (₦)<input type="number" min="500" step="100" value={promotionAmount} onChange={e => setPromotionAmount(e.target.value)} /></label><label>Duration (days)<input type="number" min="1" max="30" value={promotionDays} onChange={e => setPromotionDays(e.target.value)} /></label></div><div className="promotionSplit"><span><b>Transparent split</b> Platform and creator shares are shown before confirmation.</span><span><b>Minimum withdrawal</b> ₦2,000 target for creator payouts.</span><span><b>Payments</b> Secure checkout will be activated when TrendEarn enables payments.</span></div><div className="shareRow"><button className="primary full" onClick={startPromotionPayment} disabled={promotionBusy || promotionMode === 'collab'}>{PAYMENT_PAUSED ? 'Payments temporarily paused' : promotionBusy ? 'Opening secure payment…' : `Continue to payment · ₦${Number(promotionAmount || 0).toLocaleString()}`}</button><button className="ghost full" onClick={() => setPromotionOpen(null)} disabled={promotionBusy}>Cancel</button></div><small>{promotionMode === 'collab' ? 'Brand/collaboration packages are presented here for creator marketplace setup; deal payments can be connected after the marketplace workflow is enabled.' : PAYMENT_PAUSED ? 'Payments are temporarily paused while TrendEarn completes production setup. This Promotion Center stays ready for activation.' : 'Payment is securely processed by the configured payment provider.'}</small></div></div>}

    {analyticsPost && <div className="modalBackdrop" onClick={() => setAnalyticsPost(null)}><div className="modal card" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">POST STATISTICS</span><h2>{analyticsPost.author}'s post</h2></div><button className="ghost" onClick={() => setAnalyticsPost(null)}>Close</button></div><div className="postViewer"><div className="postViewerMediaWrap">{analyticsPost.imageUrl ? <img className="postViewerMedia" src={analyticsPost.imageUrl} alt={analyticsPost.text || 'TrendEarn post'} /> : analyticsPost.videoUrl ? <div className="videoWatermarkWrap"><video className="postViewerMedia" src={analyticsPost.videoUrl} controls playsInline autoPlay /><span className="trendEarnVideoWatermark"><i> T </i>TrendEarn</span></div> : <div className="postViewerText"><span>TREND EARN</span><b>{analyticsPost.text || 'TrendEarn post'}</b></div>}</div><div className="postViewerActions"><button className="primary" onClick={async () => { try { if (analyticsPost.videoPath || analyticsPost.videoUrl) { let source: Blob; let filename = `trendearn-reel-${analyticsPost.id}`; if (analyticsPost.videoPath) { const stored = await readStoredMediaDownload(analyticsPost.id); source = stored.blob; filename = stored.filename.replace(/\.(mp4|webm|mov|m4v)$/i, ''); } else { const response = await fetch(analyticsPost.videoUrl!); if (!response.ok) throw new Error('The video could not be downloaded from storage.'); source = await response.blob(); } const watermarked = await createTrendEarnWatermarkedVideo(source); const extension = watermarked.type.includes('mp4') ? 'mp4' : 'webm'; saveTrendEarnDownload(watermarked, `${filename}-watermarked.${extension}`); } else if (analyticsPost.imagePath) { const stored = await readStoredMediaDownload(analyticsPost.id); saveTrendEarnDownload(stored.blob, stored.filename); } else if (analyticsPost.imageUrl) { const response = await fetch(analyticsPost.imageUrl); if (!response.ok) throw new Error('The image could not be downloaded.'); saveTrendEarnDownload(await response.blob(), `trendearn-post-${analyticsPost.id}`); } else { throw new Error('This post has no downloadable media'); } setToast('Download started'); } catch (e: any) { setToast(e?.message || 'Download failed. Please try again.'); } }}>↓ Download</button>{String(analyticsPost.user_id) === String(user?.id || user?.userId) && <button className="ghost" onClick={() => openPromotion(analyticsPost)}>📣 Promote</button>}<button className="ghost" onClick={() => setAnalyticsPost(null)}>Close</button></div><div className="statGrid"><div><strong>{analyticsPost.views.toLocaleString()}</strong><span>Views</span></div><div><strong>{analyticsPost.likes.toLocaleString()}</strong><span>Likes</span></div><div><strong>{analyticsPost.shares.toLocaleString()}</strong><span>Shares</span></div><div><strong>{Number(analyticsPost.boosts || 0).toLocaleString()}</strong><span>Boosts</span></div></div><p>{analyticsPost.author}'s post · {analyticsPost.kind || 'Post'} · {analyticsPost.text || 'TrendEarn post'}</p></div></div></div>}
    {storyViewer && <div className="modalBackdrop" onClick={() => setStoryViewer(null)}><div className="modal card storyViewerModal" onClick={e => e.stopPropagation()}><div className="sectionHead"><div><span className="eyebrow">TREND EARN STORY</span><h2>{storyViewer.author}</h2><span>Visible only when you open the Story circle · expires after 24 hours</span></div><button className="ghost" onClick={() => setStoryViewer(null)} disabled={false}>Close</button></div><div className="storyViewerMedia">{storyViewer.imageUrl ? <img src={storyViewer.imageUrl} alt="TrendEarn Story" /> : storyViewer.videoUrl ? <div className="videoWatermarkWrap"><video src={storyViewer.videoUrl} controls autoPlay playsInline /><span className="trendEarnVideoWatermark"><i> T </i>TrendEarn</span></div> : null}</div><p>{storyViewer.text}</p></div></div>}{toast && <div className="toast">{toast}</div>}
  </div>;
}

type CommentThreadProps = { c: Comment; comments: Comment[]; commentReactions: Record<string, string>; commentPicker: string | null; onStartPress: (id: string) => void; onFinishPress: (id: string) => void; onCancelPress: (id: string) => void; onPickReaction: (id: string, reaction: string) => void; onReply: (id: string) => void; onReport: (type: 'post' | 'profile' | 'comment' | 'message', id: string) => void };
function CommentThread({ c, comments, commentReactions, commentPicker, onStartPress, onFinishPress, onCancelPress, onPickReaction, onReply, onReport }: CommentThreadProps) { const selected = REACTIONS.find(r => r.key === (commentReactions[c.id] || c.reaction)); const replies = comments.filter(item => item.parent_id === c.id); return <div className="comment" key={c.id}><div className="miniAvatar">{c.author[0]}</div><div className="commentBody"><b>{c.author}{c.verified && <VerifiedBadge />}</b>{c.text && <p>{c.text}</p>}{c.imageUrl && <img className="commentImage" src={c.imageUrl} alt="Comment attachment" />}<div className="commentTools"><div className="reactionActionWrap"><button className={selected ? 'reactedAction' : ''} onPointerDown={e => { e.stopPropagation(); onStartPress(c.id); }} onPointerUp={e => { e.stopPropagation(); onFinishPress(c.id); }} onPointerCancel={() => onCancelPress(c.id)} onPointerLeave={() => onCancelPress(c.id)}>{reactionEmoji(selected)} {selected?.label || 'Like'}</button>{commentPicker === c.id && <div className="reactionPicker commentReactionPicker" onPointerDown={e => e.stopPropagation()}>{REACTIONS.map(r => <button key={r.key} className={r.key === 'love' ? 'loveReaction' : ''} title={r.label} aria-label={r.label} onPointerDown={e => { e.preventDefault(); e.stopPropagation(); onPickReaction(c.id, r.key); }}>{reactionEmoji(r)}</button>)}</div>}</div><button className="textButton" onClick={() => onReply(c.id)}>Reply</button><button className="textButton" onClick={() => onReport('comment', c.id)}>Report</button></div>{replies.map(reply => <div key={reply.id} style={{ marginLeft: 32 }}><CommentThread c={reply} comments={comments} commentReactions={commentReactions} commentPicker={commentPicker} onStartPress={onStartPress} onFinishPress={onFinishPress} onCancelPress={onCancelPress} onPickReaction={onPickReaction} onReply={onReply} onReport={onReport} /></div>)}</div></div>; }

type PostCardProps = { post: Post; user: any; onSubscribe: () => void; currentAvatar: string; comments: Comment[]; draft: string; busy?: boolean; replyTo?: string; imagePreview?: string; commentReactions: Record<string, string>; onOpen: () => void; onLike: () => void; onReact: (reaction: string) => void; onBoost: () => void; onLoadComments: () => void; onDraft: (value: string) => void; onReply: (commentId: string) => void; onCommentImage: (file: File | null) => void; onComment: () => void; onCommentReaction: (commentId: string, reaction: string) => void; onShare: () => void; onStats: () => void; onDelete: () => void; onReport: () => void; onReportComment: (targetType: 'post' | 'profile' | 'comment' | 'message', targetId: string) => void; onAuthorClick: () => void };
function PostCard({ post: p, user, onSubscribe, currentAvatar, comments, draft, busy, replyTo, imagePreview, commentReactions, onOpen, onLike, onReact, onBoost, onLoadComments, onDraft, onReply, onCommentImage, onComment, onCommentReaction, onShare, onStats, onDelete, onReport, onReportComment, onAuthorClick }: PostCardProps) {
  const [playbackVideoUrl, setPlaybackVideoUrl] = useState(p.videoUrl || '');
  const [refreshingMedia, setRefreshingMedia] = useState(false);
  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);
  const [reactionPeopleOpen, setReactionPeopleOpen] = useState(false);
  const [reactionPeople, setReactionPeople] = useState<Array<{ user_id: string; display_name: string; photo_url?: string; reaction: string }>>([]);
  const [reactionPeopleLoading, setReactionPeopleLoading] = useState(false);
  const [commentPicker, setCommentPicker] = useState<string | null>(null);
  const reactionTimer = useRef<number | null>(null);
  const commentTimers = useRef<Record<string, number>>({});
  const didLongPress = useRef(false);
  function clearReactionTimer() { if (reactionTimer.current !== null) window.clearTimeout(reactionTimer.current); reactionTimer.current = null; }
  function handleReactionPointerDown() {
    didLongPress.current = false;
    clearReactionTimer();
    reactionTimer.current = window.setTimeout(() => { didLongPress.current = true; setReactionPickerOpen(true); }, 450);
  }
  function handleReactionPointerUp() {
    clearReactionTimer();
    if (didLongPress.current) { didLongPress.current = false; return; }
    onLike();
  }
  async function refreshMediaLink() { if (refreshingMedia) return; setRefreshingMedia(true); try { const result = await api.get(`/api/posts/${p.id}/media`); const nextUrl = String(result.data?.video_url || ''); if (nextUrl) setPlaybackVideoUrl(nextUrl); } catch { /* leave the post visible; user can retry playback */ } finally { setRefreshingMedia(false); } }
  useEffect(() => { setPlaybackVideoUrl(p.videoUrl || ''); }, [p.id, p.videoUrl]);
  function selectReaction(reaction: string) { clearReactionTimer(); setReactionPickerOpen(false); onReact(reaction); }
  async function showReactionPeople(e: React.MouseEvent) { e.stopPropagation(); const nextOpen = !reactionPeopleOpen; setReactionPeopleOpen(nextOpen); if (!nextOpen) return; setReactionPeopleLoading(true); try { const result = await api.get(`/api/posts/${p.id}/reactions`); setReactionPeople(Array.isArray(result.data?.people) ? result.data.people : []); } catch { setReactionPeople([]); } finally { setReactionPeopleLoading(false); } }
  function startCommentPress(id: string) { window.clearTimeout(commentTimers.current[id]); commentTimers.current[id] = window.setTimeout(() => setCommentPicker(id), 450); }
  function finishCommentPress(id: string) { window.clearTimeout(commentTimers.current[id]); if (commentPicker !== id) onCommentReaction(id, 'like'); }
  const saveKey = `trendearn-saved-${String(user?.id || user?.userId || user?.email || 'guest')}`;
  const [isSaved, setIsSaved] = useState(() => {
    try { return JSON.parse(localStorage.getItem(saveKey) || '[]').includes(p.id); } catch { return false; }
  });
  function toggleSaved() {
    if (!user) return;
    try {
      const ids = JSON.parse(localStorage.getItem(saveKey) || '[]');
      const next = isSaved ? ids.filter((id: string) => id !== p.id) : [...ids, p.id];
      localStorage.setItem(saveKey, JSON.stringify(next));
      setIsSaved(!isSaved);
      window.dispatchEvent(new CustomEvent('trendearn-saved-change', { detail: next }));
    } catch { /* storage unavailable */ }
  }
  async function downloadPost() {
    try {
      if (p.videoPath || p.videoUrl) {
        let source: Blob;
        let filename = `trendearn-reel-${p.id}`;
        if (p.videoPath) {
          const stored = await readStoredMediaDownload(p.id);
          source = stored.blob;
          filename = stored.filename.replace(/\.(mp4|webm|mov|m4v)$/i, '');
        } else {
          const response = await fetch(p.videoUrl!);
          if (!response.ok) throw new Error('The video could not be downloaded from storage.');
          source = await response.blob();
        }
        const watermarked = await createTrendEarnWatermarkedVideo(source);
        const extension = watermarked.type.includes('mp4') ? 'mp4' : 'webm';
        saveTrendEarnDownload(watermarked, `${filename}-watermarked.${extension}`);
        return;
      }
      if (p.imagePath) {
        const stored = await readStoredMediaDownload(p.id);
        saveTrendEarnDownload(stored.blob, stored.filename);
        return;
      }
      if (p.imageUrl) {
        const response = await fetch(p.imageUrl);
        if (!response.ok) throw new Error('The image could not be downloaded.');
        saveTrendEarnDownload(await response.blob(), `trendearn-post-${p.id}`);
        return;
      }
      const textBlob = new Blob([`${p.author}\n\n${p.text}`], { type: 'text/plain;charset=utf-8' });
      saveTrendEarnDownload(textBlob, `trendearn-post-${p.id}.txt`);
    } catch (e: any) {
      console.error('Post download failed', e);
      window.alert(e?.message || 'Download failed. Please try again.');
    }
  }
  const avatar = p.avatarUrl || (p.author === 'Your profile' ? currentAvatar : '');
  const postIsMine = Boolean(user && String(p.user_id) === String(user.id || user.userId));
  const selectedReaction = REACTIONS.find(item => item.key === p.reaction);
  return <article className="postCard" onClick={onOpen}><div className="postHead" onClick={e => e.stopPropagation()}><button className="postAuthorButton" onClick={onAuthorClick}><div className="miniAvatar">{avatar ? <img src={avatar} alt="" /> : p.author[0]}</div><div><b>{p.author}{p.authorVerified && <VerifiedBadge />}</b><span>{p.kind || 'Post'} · 2h · Public</span></div></button>{postIsMine && <button className="deletePostButton moreButton" title="Delete post" aria-label="Delete post" onClick={e => { e.stopPropagation(); onDelete(); }}>🗑</button>}<button className="moreButton" onClick={e => { e.stopPropagation(); onStats(); }}>•••</button></div>{p.imageUrl ? <img className="postImage" src={p.imageUrl} alt="TrendEarn shared portrait" /> : p.videoUrl ? <div className="videoWatermarkWrap"><video className="postImage" src={playbackVideoUrl || p.videoUrl} controls playsInline onError={() => { void refreshMediaLink(); }} /><span className="trendEarnVideoWatermark"><i> T </i>TrendEarn</span></div> : <div className="postPlaceholder"><span>T</span><b>TrendEarn</b><small>{p.text}</small></div>}<p className="postText">{p.text}</p><div className="postStatsBar"><span>◉ {p.views.toLocaleString()} views</span><button className="postReactionCount" onClick={showReactionPeople} aria-expanded={reactionPeopleOpen} title="See who reacted">♡ {p.likes.toLocaleString()}</button><span>◌ {Number(p.commentsCount || comments.length).toLocaleString()}</span><span>↗ {p.shares.toLocaleString()}</span>{!postIsMine && p.user_id && <button className="creatorSubscribeButton" onClick={e => { e.stopPropagation(); onSubscribe(); }}>＋ Subscribe</button>}{postIsMine && <button className="postPromotionButton" onClick={e => { e.stopPropagation(); onBoost(); }}>♧ Promotion</button>}</div>{reactionPeopleOpen && <div className="postReactionPeople" onClick={e => e.stopPropagation()}><div className="postReactionPeopleHead"><span>People who reacted · {reactionPeople.length}</span><button onClick={() => setReactionPeopleOpen(false)} aria-label="Close reaction list">×</button></div>{reactionPeopleLoading ? <span>Loading reactions…</span> : reactionPeople.length ? <div className="postReactionPeopleList">{reactionPeople.map(person => <div className="postReactionPerson" key={person.user_id}><div className="miniAvatar">{person.photo_url ? <img src={person.photo_url} alt="" /> : person.display_name?.[0] || 'T'}</div><b>{person.display_name}</b><span>{reactionEmoji(REACTIONS.find(item => item.key === person.reaction))}</span></div>)}</div> : <span>No reactions yet.</span>}</div>}<div className="postActions"><div className="reactionActionWrap"><button className={p.reaction ? 'reactedAction' : ''} onPointerDown={e => { e.stopPropagation(); handleReactionPointerDown(); }} onPointerUp={e => { e.stopPropagation(); handleReactionPointerUp(); }} onPointerCancel={clearReactionTimer} onPointerLeave={clearReactionTimer} onContextMenu={e => e.preventDefault()} aria-label="React to post"><span className={selectedReaction?.key === 'love' ? 'loveReactionInline' : ''}>{reactionEmoji(selectedReaction)}</span> {selectedReaction?.label || 'Like'}</button>{reactionPickerOpen && <div className="reactionPicker" onPointerDown={e => e.stopPropagation()}>{REACTIONS.map(reaction => <button key={reaction.key} title={reaction.label} aria-label={reaction.label} className={`${p.reaction === reaction.key ? 'active ' : ''}${reaction.key === 'love' ? 'loveReaction' : ''}`} onPointerDown={e => { e.preventDefault(); e.stopPropagation(); selectReaction(reaction.key); }}>{reactionEmoji(reaction)}</button>)}</div>}</div><button onClick={e => { e.stopPropagation(); onLoadComments(); }}><span>▢</span> Comment</button><button onClick={e => { e.stopPropagation(); onShare(); }}><span>↗</span> Share</button><button className={isSaved ? 'savedPostAction' : ''} onClick={e => { e.stopPropagation(); toggleSaved(); }}><span>⇩</span> {isSaved ? 'Saved' : 'Save'}</button><button onClick={e => { e.stopPropagation(); downloadPost(); }}><span>↓</span> Download</button><button onClick={e => { e.stopPropagation(); onStats(); }}><span>◫</span> Stats</button><button onClick={e => { e.stopPropagation(); onReport(); }}><span>⚑</span> Report</button></div><div className="comments" onClick={e => e.stopPropagation()}><div className="commentsHeader"><b>Comments</b><span>{comments.filter(c => !c.parent_id).length}</span></div>{comments.filter(c => !c.parent_id).map(c => <CommentThread key={c.id} c={c} comments={comments} commentReactions={commentReactions} commentPicker={commentPicker} onStartPress={startCommentPress} onFinishPress={finishCommentPress} onCancelPress={id => window.clearTimeout(commentTimers.current[id])} onPickReaction={(id, reaction) => { setCommentPicker(null); onCommentReaction(id, reaction); }} onReply={onReply} onReport={onReportComment} />)}{user ? <div className="commentComposer">{replyTo && <div className="replyingNotice">Replying to a comment <button className="textButton" onClick={() => onReply('')}>Cancel</button></div>}{imagePreview && <img className="commentImagePreview" src={imagePreview} alt="Selected comment image" />}<label className="commentImageButton" title="Add an image from your gallery" aria-label="Add an image from your gallery">📷<input type="file" accept="image/*" onChange={e => onCommentImage(e.target.files?.[0] || null)} /></label><input value={draft} maxLength={300} onChange={e => onDraft(e.target.value)} placeholder={replyTo ? 'Write a reply…' : 'Write a comment…'} onKeyDown={e => { if (e.key === 'Enter') onComment(); }}/><button className="ghost" disabled={busy} onClick={onComment}>{busy ? '…' : replyTo ? 'Reply' : 'Post'}</button></div> : <small className="commentHint">Sign in to join the conversation.</small>}</div></article>;
}

export default App;
