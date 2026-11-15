import { useEffect, useMemo, useState } from 'react';

type InsightPost = { id: string; author: string; text: string; kind?: string; views: number; likes: number; shares: number; commentsCount?: number; imageUrl?: string; videoUrl?: string; createdAt?: number };
type PlannerItem = { id: string; title: string; format: string; date: string; notes: string; done: boolean };
type CreatorInsightsProps = {
  plannerKey: string;
  posts: InsightPost[];
  earnings: { available?: number; lifetime?: number; views?: number; likes?: number; shares?: number; withdrawals?: Array<{ id?: string; amount?: number; status?: string; method?: string; created_at?: number }> } | null;
  signedIn: boolean; refreshing: boolean; onRefresh: () => void; onOpenEarnings: () => void;
  onOpenPost: (post: InsightPost) => void;
};
const numberFormat = new Intl.NumberFormat();
const contentIdeaStarters = [{"title":"A lesson I learned recently","format":"Text post","notes":"Share one honest lesson, what changed, and a question for the audience.","category":"Personal story"},{"title":"Three useful tips in my niche","format":"Photo + caption","notes":"Give three specific, practical tips and explain who they can help.","category":"Helpful tips"},{"title":"Behind the scenes of my process","format":"Reel / short video","notes":"Show a short process or setup, then explain one interesting detail.","category":"Behind the scenes"},{"title":"Ask the community","format":"Text post","notes":"Ask one clear, friendly question people can answer from their experience.","category":"Conversation"},{"title":"Before and after / progress update","format":"Photo post","notes":"Show a real progress moment and describe what you learned along the way.","category":"Progress"},{"title":"Answer a common question","format":"Reel / short video","notes":"Answer one frequently asked question clearly, with a simple example.","category":"Q&A"}];

export default function CreatorInsights({ plannerKey, posts, earnings, signedIn, refreshing, onRefresh, onOpenEarnings, onOpenPost }: CreatorInsightsProps) {
  const [periodDays, setPeriodDays] = useState<7 | 30>(7);
  const [growthTasks, setGrowthTasks] = useState([false, false, false]);
  const [plannerItems, setPlannerItems] = useState<PlannerItem[]>([]);
  const [plannerTitle, setPlannerTitle] = useState('');
  const [plannerFormat, setPlannerFormat] = useState('Photo post');
  const [plannerDate, setPlannerDate] = useState(() => new Date(Date.now() + 86400000).toLocaleDateString('en-CA'));
  const [plannerNotes, setPlannerNotes] = useState('');
  const [plannerMessage, setPlannerMessage] = useState('');
  const plannerStorageKey = `trendearn-content-planner:${plannerKey || 'member'}`;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(plannerStorageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      setPlannerItems(Array.isArray(parsed) ? parsed.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string') : []);
    } catch { setPlannerItems([]); }
  }, [plannerStorageKey]);
  const savePlannerItems = (next: PlannerItem[]) => {
    setPlannerItems(next);
    try { localStorage.setItem(plannerStorageKey, JSON.stringify(next)); setPlannerMessage('Plan saved on this device.'); }
    catch { setPlannerMessage('Could not save on this device. Check available browser storage.'); }
  };
  const addPlannerItem = () => {
    const title = plannerTitle.trim();
    if (!title) { setPlannerMessage('Add a short idea or post title first.'); return; }
    const next = [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title, format: plannerFormat, date: plannerDate, notes: plannerNotes.trim(), done: false }, ...plannerItems].sort((a, b) => a.date.localeCompare(b.date));
    savePlannerItems(next);
    setPlannerTitle(''); setPlannerNotes('');
  };
  const addStarterIdea = (idea: typeof contentIdeaStarters[number], index: number) => {
    const suggestedDate = new Date();
    suggestedDate.setDate(suggestedDate.getDate() + index + 1);
    const date = suggestedDate.toLocaleDateString('en-CA');
    const next: PlannerItem[] = [{ id: 'starter-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8), title: idea.title, format: idea.format, date, notes: idea.notes, done: false }, ...plannerItems].sort((a, b) => a.date.localeCompare(b.date));
    savePlannerItems(next);
  };
  const summary = useMemo(() => {
    const views = posts.reduce((sum, post) => sum + Math.max(0, Number(post.views) || 0), 0);
    const likes = posts.reduce((sum, post) => sum + Math.max(0, Number(post.likes) || 0), 0);
    const shares = posts.reduce((sum, post) => sum + Math.max(0, Number(post.shares) || 0), 0);
    const comments = posts.reduce((sum, post) => sum + Math.max(0, Number(post.commentsCount) || 0), 0);
    const engagement = views > 0 ? ((likes + shares + comments) / views) * 100 : 0;
    const topPost = [...posts].sort((a, b) => Number(b.views || 0) - Number(a.views || 0))[0];
    return { views, likes, shares, comments, engagement, topPost };
  }, [posts]);
  const chart = useMemo(() => {
    const today = new Date();
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    start.setDate(start.getDate() - (periodDays - 1));
    const slots = Array.from({ length: periodDays === 7 ? 7 : 5 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + (periodDays === 7 ? index : index * 7));
      const end = new Date(date);
      end.setDate(end.getDate() + (periodDays === 7 ? 1 : 7));
      return { key: date.toISOString().slice(0, 10), label: periodDays === 7 ? date.toLocaleDateString(undefined, { weekday: 'short' }) : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), start: date.getTime(), end: Math.min(end.getTime(), tomorrow), views: 0, likes: 0, shares: 0, posts: 0 };
    });
    const datedPosts = posts.filter(post => Number(post.createdAt) > 0);
    datedPosts.forEach(post => {
      const created = Number(post.createdAt);
      const slot = slots.find(item => created >= item.start && created < item.end);
      if (!slot) return;
      slot.views += Math.max(0, Number(post.views) || 0);
      slot.likes += Math.max(0, Number(post.likes) || 0);
      slot.shares += Math.max(0, Number(post.shares) || 0);
      slot.posts += 1;
    });
    return { slots, maxViews: Math.max(1, ...slots.map(slot => slot.views)), datedPostCount: datedPosts.length, matchingPosts: slots.reduce((sum, slot) => sum + slot.posts, 0) };
  }, [posts, periodDays]);
  const maximumViews = Math.max(1, ...posts.map(post => Number(post.views) || 0));
  const milestones = [
    { key: 'first-post', title: 'First post published', detail: 'Start sharing your work', value: posts.length, target: 1, icon: '✦' },
    { key: 'views-100', title: '100 views', detail: 'Get your content discovered', value: summary.views, target: 100, icon: '◉' },
    { key: 'views-500', title: '500 views', detail: 'Build your audience', value: summary.views, target: 500, icon: '↗' },
    { key: 'likes-25', title: '25 likes', detail: 'Spark audience reactions', value: summary.likes, target: 25, icon: '♥' },
    { key: 'shares-10', title: '10 shares', detail: 'Let your work travel further', value: summary.shares, target: 10, icon: '⇧' },
    { key: 'engagement-5', title: '5% engagement', detail: 'Turn views into interactions', value: summary.engagement, target: 5, icon: '★' },
  ];
  const earningsViews = Math.max(0, Number(earnings?.views) || 0);
  const earningsLikes = Math.max(0, Number(earnings?.likes) || 0);
  const earningsShares = Math.max(0, Number(earnings?.shares) || 0);
  const estimatedViewEarnings = earningsViews * 0.001;
  const estimatedLikeEarnings = earningsLikes * 0.01;
  const estimatedShareEarnings = earningsShares * 0.02;
  const pendingWithdrawals = (earnings?.withdrawals || []).filter(item => String(item.status || '').toLowerCase() === 'pending');

  return <section className="creatorInsightsPage">
    <div className="pageTitle"><span className="eyebrow">CREATOR STUDIO</span><h1>Creator insights</h1><p>Understand how your posts are performing and keep track of your creator earnings.</p><div className="creatorInsightsActions"><button className="primary" onClick={onRefresh} disabled={!signedIn || refreshing}>{refreshing ? 'Refreshing…' : '↻ Refresh insights'}</button><button className="ghost" onClick={onOpenEarnings}>Open Earn dashboard →</button></div></div>
    {!signedIn ? <div className="card profileEmpty"><b>Sign in to view your creator insights</b><p>Your post performance and earnings summaries are available to your account.</p></div> : <>
      <div className="creatorInsightsNotice"><span>ℹ</span><p>These post totals are calculated from the posts currently available in your TrendEarn feed. Earnings figures come from your existing Earn dashboard; no estimated earnings are added here.</p></div>
      <div className="creatorInsightsStats">
        <article className="creatorInsightMetric"><span className="creatorInsightIcon">◉</span><strong>{numberFormat.format(summary.views)}</strong><span>Total post views</span></article>
        <article className="creatorInsightMetric"><span className="creatorInsightIcon">♥</span><strong>{numberFormat.format(summary.likes)}</strong><span>Likes received</span></article>
        <article className="creatorInsightMetric"><span className="creatorInsightIcon">↗</span><strong>{numberFormat.format(summary.shares)}</strong><span>Shares</span></article>
        <article className="creatorInsightMetric"><span className="creatorInsightIcon">▤</span><strong>{numberFormat.format(summary.comments)}</strong><span>Comments</span></article>
      </div>
      <article className="card creatorTrendCard">
        <div className="sectionHead creatorTrendHeading"><div><span className="eyebrow">PERFORMANCE TREND</span><h2>{periodDays === 7 ? 'Weekly performance' : 'Monthly performance'}</h2><span>Current lifetime totals for posts published in each period</span></div><div className="creatorTrendSwitch" aria-label="Performance chart period"><button className={periodDays === 7 ? 'active' : ''} onClick={() => setPeriodDays(7)} aria-pressed={periodDays === 7}>7 days</button><button className={periodDays === 30 ? 'active' : ''} onClick={() => setPeriodDays(30)} aria-pressed={periodDays === 30}>30 days</button></div></div>
        <div className="creatorTrendLegend"><span><i /> Views</span><span><i className="creatorTrendLikesKey" /> Likes</span><span><i className="creatorTrendSharesKey" /> Shares</span></div>
        {chart.matchingPosts ? <div className="creatorTrendChart" role="img" aria-label={periodDays === 7 ? 'Weekly post performance chart' : 'Monthly post performance chart'}>{chart.slots.map(slot => <div className="creatorTrendColumn" key={slot.key} title={`${slot.label}: ${slot.views} views, ${slot.likes} likes, ${slot.shares} shares across ${slot.posts} posts`}><div className="creatorTrendBars"><span className="creatorTrendViewBar" style={{ height: `${slot.views ? Math.max(4, slot.views / chart.maxViews * 100) : 0}%` }} /><span className="creatorTrendLikeBar" style={{ height: `${slot.likes ? Math.max(4, slot.likes / chart.maxViews * 100) : 0}%` }} /><span className="creatorTrendShareBar" style={{ height: `${slot.shares ? Math.max(4, slot.shares / chart.maxViews * 100) : 0}%` }} /></div><b>{slot.label}</b><small>{slot.posts ? `${slot.posts} post${slot.posts === 1 ? '' : 's'}` : '—'}</small></div>)}</div> : <div className="creatorTrendEmpty">No dated posts were published in this period yet. Share a new post and return here to see its performance.</div>}
        <p className="creatorTrendFootnote">This chart groups each post’s current lifetime counts by its publishing date. It does not represent historical daily view totals. {chart.datedPostCount < posts.length ? `${posts.length - chart.datedPostCount} post(s) without a saved publishing date are excluded.` : ''}</p>
      </article>
      <article className="card creatorMilestones"><div className="sectionHead"><div><span className="eyebrow">CREATOR GROWTH</span><h2>Your milestones</h2><span>Small goals to help you grow your TrendEarn audience.</span></div><span className="creatorMilestoneCount">{milestones.filter(item => item.value >= item.target).length}/{milestones.length}</span></div><div className="creatorMilestoneGrid">{milestones.map(item => { const progress = Math.min(100, Math.max(0, item.value / item.target * 100)); const achieved = item.value >= item.target; return <article className={`creatorMilestone ${achieved ? 'achieved' : ''}`} key={item.key}><div className="creatorMilestoneTop"><span className="creatorMilestoneIcon">{item.icon}</span><span className="creatorMilestoneStatus">{achieved ? '✓ Achieved' : 'In progress'}</span></div><b>{item.title}</b><small>{item.detail}</small><div className="creatorMilestoneTrack"><span style={{ width: `${progress}%` }} /></div><span className="creatorMilestoneProgress">{item.key === 'engagement-5' ? `${item.value.toFixed(1)}% of ${item.target}%` : `${numberFormat.format(Math.floor(item.value))} / ${numberFormat.format(item.target)}`}</span></article>; })}</div></article>
      <article className="card creatorRewardsCard"><div className="sectionHead"><div><span className="eyebrow">ACHIEVEMENTS & REWARDS</span><h2>Your creator badges</h2><span>Earn recognition by reaching real milestones on your posts.</span></div><span className="creatorRewardPoints">✦ {milestones.reduce((sum, item, index) => sum + (item.value >= item.target ? [10, 20, 30, 25, 25, 40][index] : 0), 0)} points</span></div><div className="creatorAchievementGrid">{milestones.map((item, index) => { const achieved = item.value >= item.target; const rewards = [{ name: 'First Steps', detail: 'Publish your first post', icon: '✦' }, { name: 'Audience Starter', detail: 'Reach 100 total views', icon: '◉' }, { name: 'Trendsetter', detail: 'Reach 500 total views', icon: '↗' }, { name: 'Crowd Favorite', detail: 'Receive 25 likes', icon: '♥' }, { name: 'Sharing Star', detail: 'Reach 10 shares', icon: '⇧' }, { name: 'Engagement Pro', detail: 'Reach 5% engagement', icon: '★' }][index]; return <article className={`creatorAchievement ${achieved ? 'unlocked' : 'locked'}`} key={item.key}><span className="creatorAchievementIcon">{achieved ? rewards.icon : '🔒'}</span><b>{rewards.name}</b><small>{rewards.detail}</small><span className="creatorAchievementState">{achieved ? 'Badge earned ✓' : 'Not unlocked yet'}</span></article>; })}</div><p className="creatorRewardsNote">Achievement points are in-app recognition only. They are not cash, do not change your balance, and do not activate payments or withdrawals.</p></article>
      <article className="card creatorGrowthGuide"><div className="sectionHead"><div><span className="eyebrow">YOUR NEXT STEPS</span><h2>Creator growth guide</h2><span>Practical ideas based on the performance currently available for your posts.</span></div><span className="creatorGrowthGuideIcon">↗</span></div><div className="creatorGrowthTipList">{(summary.views === 0 ? [{title:'Publish your first post',detail:'Start with a photo, short video or useful text post so people have something to discover.'}] : []).concat(summary.engagement < 2 ? [{title:'Invite interaction',detail:'Ask one clear question in your caption and reply to comments to encourage genuine conversation.'}] : [{title:'Repeat what connects',detail:'Look at your posts with the strongest engagement and try another topic or format your audience responded to.'}]).concat(posts.length < 3 ? [{title:'Build a steady posting habit',detail:'Try publishing a few thoughtful posts across the week rather than posting everything at once.'}] : [{title:'Refresh your strongest idea',detail:'Create a follow-up to your most-viewed post while keeping the new post useful and original.'}]).concat(summary.shares < 5 ? [{title:'Make posts worth sharing',detail:'Share helpful tips, relatable moments or clear takeaways people may want to send to friends.'}] : [{title:'Help new people find you',detail:'Use a clear caption and relevant context so members can quickly understand your post.'}]).slice(0,3).map((tip,index)=><div className="creatorGrowthTip" key={tip.title}><span>{index+1}</span><div><b>{tip.title}</b><p>{tip.detail}</p></div></div>)}</div><div className="creatorWeeklyPlan"><div className="creatorWeeklyPlanHead"><b>This week’s action checklist</b><span>{growthTasks.filter(Boolean).length}/3 complete</span></div>{['Publish one original post','Reply thoughtfully to comments on your posts','Review Creator Insights and note your best-performing post'].map((task,index)=><label className={`creatorWeeklyTask ${growthTasks[index] ? 'done' : ''}`} key={task}><input type="checkbox" checked={growthTasks[index]} onChange={event=>setGrowthTasks(current=>current.map((value,i)=>i===index?event.target.checked:value))}/><span>{task}</span></label>)}</div><p className="creatorGrowthGuideNote">These are suggestions, not guarantees of reach or earnings. Keep content authentic and respect other members.</p></article>
      <article className="card creatorPlannerCard"><div className="sectionHead"><div><span className="eyebrow">PLAN YOUR NEXT POSTS</span><h2>Creator Follow-Up &amp; Content Planner</h2><span>Capture ideas, set a target date and keep track of what you have finished.</span></div><span className="creatorPlannerIcon">▦</span></div><div className="creatorIdeaStarter"><div className="creatorIdeaStarterHead"><b>Content Idea Starter Pack</b><span>Choose a prompt and add it to your plan instantly.</span></div><div className="creatorIdeaStarterGrid">{contentIdeaStarters.map((idea, index) => <article className="creatorIdeaStarterItem" key={idea.title}><span>{idea.category}</span><b>{idea.title}</b><p>{idea.notes}</p><button className="ghost" type="button" onClick={() => addStarterIdea(idea, index)}>＋ Add to plan</button></article>)}</div></div><form className="creatorPlannerForm" onSubmit={event => { event.preventDefault(); addPlannerItem(); }}><label>Content idea or post title<input value={plannerTitle} onChange={event => setPlannerTitle(event.target.value)} maxLength={120} placeholder="e.g. Three tips that helped me grow" /></label><div className="creatorPlannerFields"><label>Format<select value={plannerFormat} onChange={event => setPlannerFormat(event.target.value)}><option>Photo post</option><option>Text post</option><option>Photo + caption</option><option>Reel / short video</option><option>Story</option><option>Live / Q&amp;A idea</option></select></label><label>Planned date<input type="date" value={plannerDate} onChange={event => setPlannerDate(event.target.value)} /></label></div><label>Notes or follow-up reminder <span className="creatorPlannerOptional">(optional)</span><textarea value={plannerNotes} onChange={event => setPlannerNotes(event.target.value)} maxLength={500} placeholder="Key points, people to reply to, or a follow-up angle…" rows={3} /></label><button className="primary full" type="submit">＋ Add to content plan</button>{plannerMessage && <p className="creatorPlannerMessage" role="status">{plannerMessage}</p>}</form><div className="creatorPlannerSummary"><span><b>{plannerItems.length}</b> planned</span><span><b>{plannerItems.filter(item => item.done).length}</b> completed</span><span><b>{plannerItems.filter(item => !item.done && item.date && item.date < new Date().toLocaleDateString('en-CA')).length}</b> past due</span></div>{plannerItems.length ? <div className="creatorPlannerList">{[...plannerItems].sort((a,b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date)).map(item => <article className={`creatorPlannerItem ${item.done ? 'done' : ''}`} key={item.id}><label className="creatorPlannerDone"><input type="checkbox" checked={item.done} onChange={event => savePlannerItems(plannerItems.map(current => current.id === item.id ? { ...current, done: event.target.checked } : current))}/><span>{item.done ? 'Completed' : 'Planned'}</span></label><div className="creatorPlannerItemMain"><b>{item.title}</b><span>{item.format} · {item.date || 'Date not set'}</span>{item.notes && <p>{item.notes}</p>}</div><button className="ghost creatorPlannerDelete" type="button" aria-label={`Delete ${item.title}`} onClick={() => savePlannerItems(plannerItems.filter(current => current.id !== item.id))}>Delete</button></article>)}</div> : <div className="creatorPlannerEmpty">Your content plan is empty. Add your next post idea above to start building a simple schedule.</div>}<p className="creatorPlannerFootnote">Your plan is saved in this browser on this device and separated by the signed-in account. It does not publish posts automatically or change your earnings or payment settings.</p></article>
      <div className="creatorInsightsTwoColumn">
        <article className="card creatorInsightsEarnings"><span className="eyebrow">EARNINGS TRANSPARENCY</span><h2>Understand your balance</h2><div className="creatorEarningsAmount"><span>Available balance</span><strong>${Number(earnings?.available || 0).toFixed(2)}</strong></div><div className="creatorEarningsSplit"><div><span>Lifetime earnings</span><b>${Number(earnings?.lifetime || 0).toFixed(2)}</b></div><div><span>Pending withdrawals</span><b>${pendingWithdrawals.reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0).toFixed(2)}</b></div></div><div className="creatorEarningsBreakdown"><b>Current test-version calculation</b><div><span>{numberFormat.format(earningsViews)} views × $0.001</span><strong>${estimatedViewEarnings.toFixed(2)}</strong></div><div><span>{numberFormat.format(earningsLikes)} likes × $0.01</span><strong>${estimatedLikeEarnings.toFixed(2)}</strong></div><div><span>{numberFormat.format(earningsShares)} shares × $0.02</span><strong>${estimatedShareEarnings.toFixed(2)}</strong></div><p>These are the app's current test-version rates, not a guaranteed payout. Payments and withdrawals remain subject to TrendEarn's current payment settings.</p></div><button className="primary full" onClick={onOpenEarnings}>View earnings & withdrawals</button>{(earnings?.withdrawals || []).length > 0 && <div className="creatorWithdrawalMini"><b>Recent withdrawal requests</b>{[...(earnings?.withdrawals || [])].slice(0, 3).map((item, index) => <div key={item.id || `${item.created_at || 0}-${index}`}><span>{item.method || 'Payout'} · {item.created_at ? new Date(item.created_at).toLocaleDateString() : 'Date unavailable'}</span><strong>${Number(item.amount || 0).toFixed(2)}</strong><em className={`withdrawalStatus ${String(item.status || 'pending').toLowerCase()}`}>{item.status || 'pending'}</em></div>)}</div>}</article>
        <article className="card creatorEngagementCard"><span className="eyebrow">ENGAGEMENT SNAPSHOT</span><h2>How people interact</h2><div className="creatorEngagementValue">{summary.engagement.toFixed(1)}<small>%</small></div><p>Interactions per view, based on likes, shares and comments currently recorded for your posts.</p><div className="creatorEngagementLegend"><span><i className="engagementLike" /> Likes <b>{numberFormat.format(summary.likes)}</b></span><span><i className="engagementShare" /> Shares <b>{numberFormat.format(summary.shares)}</b></span><span><i className="engagementComment" /> Comments <b>{numberFormat.format(summary.comments)}</b></span></div></article>
      </div>
      {summary.topPost ? <article className="card creatorTopPost"><div className="sectionHead"><div><span className="eyebrow">TOP PERFORMING POST</span><h2>Your most-viewed post</h2></div><span className="creatorTopPostBadge">★ Top post</span></div><button className="creatorTopPostContent" onClick={() => onOpenPost(summary.topPost!)}><div className="creatorTopPostMedia">{summary.topPost.imageUrl ? <img src={summary.topPost.imageUrl} alt="" /> : summary.topPost.videoUrl ? <video src={summary.topPost.videoUrl} muted playsInline /> : <span>TE</span>}</div><div className="creatorTopPostCopy"><b>{summary.topPost.text || 'Your TrendEarn post'}</b><span>{summary.topPost.kind || 'Post'} · {numberFormat.format(Number(summary.topPost.views) || 0)} views</span><small>Tap to open post statistics</small></div><span className="creatorTopPostArrow">›</span></button></article> : <article className="card profileEmpty"><b>Your insights will grow with your first post</b><p>Share a post, then return here to see its recorded views and interactions.</p></article>}
      <article className="card creatorPostPerformance"><div className="sectionHead"><div><span className="eyebrow">CONTENT PERFORMANCE</span><h2>Your posts</h2><span>Sorted by views · {posts.length} {posts.length === 1 ? 'post' : 'posts'} currently available</span></div></div>{posts.length ? <div className="creatorPostRows">{[...posts].sort((a, b) => Number(b.views || 0) - Number(a.views || 0)).map(post => <button className="creatorPostRow" key={post.id} onClick={() => onOpenPost(post)}><div className="creatorPostRowMedia">{post.imageUrl ? <img src={post.imageUrl} alt="" /> : post.videoUrl ? <video src={post.videoUrl} muted playsInline /> : <span>TE</span>}</div><div className="creatorPostRowDetails"><b>{post.text || 'TrendEarn post'}</b><div className="creatorPostBar"><span style={{ width: `${Math.min(100, Math.max(0, Number(post.views) || 0) / maximumViews * 100)}%` }} /></div><small>{numberFormat.format(Number(post.views) || 0)} views · {numberFormat.format(Number(post.likes) || 0)} likes · {numberFormat.format(Number(post.shares) || 0)} shares</small></div><span className="creatorPostRowArrow">›</span></button>)}</div> : <div className="profileEmpty">No posts are available to analyse yet.</div>}</article>
    </>}
  </section>;
}
