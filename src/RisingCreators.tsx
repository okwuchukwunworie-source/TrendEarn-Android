import { useMemo } from 'react';

type CreatorProfile = {
  user_id: string;
  display_name: string;
  photo_url: string;
  verified?: boolean;
  followers?: number;
};

type CreatorPost = {
  user_id?: string;
  author: string;
  views: number;
  likes: number;
  shares: number;
};

type Props = {
  profiles: CreatorProfile[];
  posts: CreatorPost[];
  currentUserId?: string;
  onOpenProfile: (profile: CreatorProfile) => void;
};

export default function RisingCreators({ profiles, posts, currentUserId, onOpenProfile }: Props) {
  const creators = useMemo(() => profiles
    .filter(profile => String(profile.user_id) !== String(currentUserId || ''))
    .map(profile => {
      const creatorPosts = posts.filter(post => String(post.user_id || '') === String(profile.user_id));
      const views = creatorPosts.reduce((sum, post) => sum + Math.max(0, Number(post.views) || 0), 0);
      const likes = creatorPosts.reduce((sum, post) => sum + Math.max(0, Number(post.likes) || 0), 0);
      const shares = creatorPosts.reduce((sum, post) => sum + Math.max(0, Number(post.shares) || 0), 0);
      return { profile, postCount: creatorPosts.length, views, likes, shares, momentum: views + likes * 4 + shares * 6 };
    })
    .filter(creator => creator.postCount > 0)
    .sort((a, b) => b.momentum - a.momentum)
    .slice(0, 4), [profiles, posts, currentUserId]);

  return <section className="card risingCreatorsCard">
    <div className="sectionHead">
      <div><span className="eyebrow">COMMUNITY SPOTLIGHT</span><h2>Rising creators</h2><span>Discover members whose posts are getting attention.</span></div>
      <span className="risingCreatorSpark">↗</span>
    </div>
    {creators.length ? <div className="risingCreatorsList">{creators.map((creator, index) => <button className="risingCreatorRow" key={creator.profile.user_id} onClick={() => onOpenProfile(creator.profile)}>
      <span className="risingCreatorRank">{index + 1}</span>
      <span className="risingCreatorAvatar">{creator.profile.photo_url ? <img src={creator.profile.photo_url} alt="" /> : creator.profile.display_name.slice(0, 1).toUpperCase()}</span>
      <span className="risingCreatorIdentity"><b>{creator.profile.display_name}{creator.profile.verified && <span className="risingCreatorVerified" aria-label="Verified account">✓</span>}</b><small>{creator.postCount} {creator.postCount === 1 ? 'post' : 'posts'} · {Number(creator.profile.followers || 0).toLocaleString()} followers</small><small>{creator.views.toLocaleString()} views · {creator.likes.toLocaleString()} likes · {creator.shares.toLocaleString()} shares</small></span>
      <span className="risingCreatorOpen">View ›</span>
    </button>)}</div> : <div className="risingCreatorsEmpty">Creator spotlights will appear here as member profiles and post performance become available.</div>}
    <p className="risingCreatorsNote">Rankings use currently available post totals, not paid placement. They are a discovery aid, not a promise of earnings or rewards.</p>
  </section>;
}
