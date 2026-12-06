import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { fmt, t } from '@/i18n/ru';

import { api, Daily, Topic } from './api';

export const dailyKey = ['daily'] as const;
export const levelsKey = ['levels'] as const;
export const leagueKey = ['league'] as const;
export const achievementsKey = ['achievements'] as const;

export function useDaily() {
  return useQuery({ queryKey: dailyKey, queryFn: api.daily, staleTime: 60_000 });
}

/** Who is on today's topic: "Be first today" until someone answers, then how many have. */
export function dailyCrowd(d: Daily) {
  return d.participants === 0 ? t.daily.beFirst : fmt(t.daily.participants, { n: d.participants });
}

export function useLevels() {
  return useQuery({ queryKey: levelsKey, queryFn: api.levels });
}

export function useAchievements() {
  return useQuery({ queryKey: achievementsKey, queryFn: api.achievements });
}

export function useLeague() {
  return useQuery({ queryKey: leagueKey, queryFn: api.league });
}

/** Opens the topic screen on the day's topic instead of a random one. */
export function recordDaily(topic: Topic) {
  router.push({ pathname: '/topic', params: { daily: JSON.stringify(topic) } });
}

export function timeLeft(endsAt: string) {
  const ms = Math.max(new Date(endsAt).getTime() - Date.now(), 0);
  return { d: Math.floor(ms / 86_400_000), h: Math.floor(ms / 3_600_000), m: Math.floor((ms % 3_600_000) / 60_000) };
}
