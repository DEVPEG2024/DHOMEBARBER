import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BarChart3 } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { FEED_KEYS, fetchFeedPost, useFeedV2Query } from '@/lib/feed/feedApi';
import { usePollVote } from '@/lib/feed/useFeed';
import PollCard from '@/components/feed/PollCard';
import { AuthorName } from '@/components/feed/AuthorLine';

/**
 * « News Gang » de l'accueil quand la dernière actu est un sondage (14 nov. 2026) : le vrai sondage
 * du fil (réponses, vote, pourcentages) au lieu de son texte de repli. Lu par `GET /feed/:id`, sous
 * la clé de la publication seule : un vote ici se voit dans le fil, et inversement.
 * Serveur sans fil v2, publication disparue ou panne : `fallback` (la carte texte d'avant).
 */
export default function NewsPollCard({ post, fallback }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const flag = useFeedV2Query();
  const query = useQuery({
    queryKey: FEED_KEYS.post(post.id),
    queryFn: () => fetchFeedPost(post.id),
    enabled: flag.data === true,
    // Publication supprimée ou auteur bloqué (404) : inutile de réessayer
    retry: (n, err) => err?.status !== 404 && n < 1,
  });
  const vote = usePollVote(() => {
    qc.invalidateQueries({ queryKey: ['posts'] });
    qc.invalidateQueries({ queryKey: FEED_KEYS.post(post.id) });
  });

  const item = query.data?.item;
  if (flag.data === false || flag.isError || query.isError || (item && !item.poll)) return fallback;

  if (!item) {
    // Le temps de lire les votes : la place du sondage, sans chiffre inventé
    const options = Array.isArray(post.meta?.options) ? post.meta.options : [];
    return (
      <div className="glass rounded-2xl p-4" aria-busy="true">
        <div className="h-4 w-24 rounded-full bg-white/8 animate-pulse mb-3" />
        <p className="pb-3 text-[15px] font-semibold leading-snug text-foreground break-words">{post.meta?.question || ''}</p>
        <div className="flex flex-col gap-2">
          {(options.length ? options : [0, 1]).map((o, i) => (
            <div key={o?.id || i} className="min-h-[44px] rounded-xl border border-border bg-secondary/60 px-3 py-2.5 text-sm font-semibold text-foreground/50">
              {o?.label || ''}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const date = item.created_at ? new Date(item.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '';
  return (
    <div className="glass rounded-2xl p-4">
      <div className="flex items-center gap-2 mb-3 min-w-0">
        <span className="inline-flex items-center gap-1 bg-primary/90 text-primary-foreground text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0">
          <span className="live-dot text-primary-foreground !w-1.5 !h-1.5" aria-hidden="true" /> NEW
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary shrink-0">
          <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" /> Sondage
        </span>
        <span className="text-[11px] text-muted-foreground shrink-0">{date}</span>
        <span className="text-[11px] text-muted-foreground shrink-0" aria-hidden="true">·</span>
        <AuthorName name={item.author_name} role={item.author_role} className="text-[11px] font-medium text-foreground/70" starClassName="w-3 h-3" />
      </div>
      <PollCard
        item={item}
        onVote={(optionId) => vote(item, optionId)}
        canSeeResults={user?.role === 'admin' || !!item.is_mine}
      />
      <Link to="/feed" className="inline-flex items-center gap-1 text-xs text-primary font-semibold mt-3">
        Voir le feed <ArrowRight className="w-3 h-3" />
      </Link>
    </div>
  );
}
