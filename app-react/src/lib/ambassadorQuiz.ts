'use client';

import { supabase } from '@/lib/supabase';
import { COUNTRIES } from '@/lib/launch';

/* The ambassadors' little quiz (welcome, step 2): what he does, his exact age, where he lives, how he heard of Jehre.
   Checked and kept by the server (migration jeere_ambassadeur_quiz); Atlas shows the answers and their figures. */

export const OCCUPATIONS = [
  ['etudiant', 'Étudiant'], ['salarie', 'Salarié'], ['independant', 'À mon compte'],
  ['createur', 'Créateur de contenu'], ['recherche', 'En recherche d’emploi'], ['autre', 'Autre'],
] as const;
export const HEARD = [
  ['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['whatsapp', 'WhatsApp'], ['facebook', 'Facebook'],
  ['ami', 'Un ami'], ['boutique', 'Une boutique Jehre'], ['google', 'Google'], ['autre', 'Autre'],
] as const;
export type Occupation = typeof OCCUPATIONS[number][0];
export type Heard = typeof HEARD[number][0];
/** The countries suggested while he types his (the sellers' list and a few more); he may write another. */
export const ALL_COUNTRIES: string[] = [...new Set([...COUNTRIES.map((c) => c[2]), 'États-Unis', 'Allemagne', 'Italie', 'Espagne'])]
  .sort((a, b) => a.localeCompare(b, 'fr'));
export const labelOf = (list: readonly (readonly [string, string])[], key: string | null | undefined) => list.find((x) => x[0] === key)?.[1] ?? '';

export interface QuizAnswers { occupation: Occupation; occupationOther: string; age: number; country: string; heard: Heard; heardOther: string }

/** Has he answered? null: no answer from the server (the quiz is not shown then). */
export async function quizDone(): Promise<boolean | null> {
  try {
    const { data, error } = await supabase().rpc('my_ambassador_quiz');
    return error ? null : data === true;
  } catch { return null; }
}

const ERROR: Record<string, string> = {
  occupation: 'Choisis ce que tu fais.', occupation_other: 'Écris ce que tu fais.', age: 'Ton âge, en chiffres.',
  country: 'Ton pays.', heard: 'Dis-nous comment tu as connu Jehre.', heard_other: 'Écris comment tu as connu Jehre.', login: 'Reconnecte-toi.',
};
export async function saveQuiz(a: QuizAnswers): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const { data, error } = await supabase().rpc('save_ambassador_quiz', {
      p_occupation: a.occupation, p_occupation_other: a.occupationOther.trim(), p_age: a.age,
      p_country: a.country.trim(), p_heard: a.heard, p_heard_other: a.heardOther.trim(),
    });
    const d = (data ?? {}) as { ok?: boolean; reason?: string };
    if (error || !d.ok) return { ok: false, message: ERROR[d.reason ?? ''] ?? 'Ce n’est pas enregistré. Réessaie.' };
    return { ok: true };
  } catch { return { ok: false, message: 'Ce n’est pas enregistré. Vérifie ta connexion.' }; }
}
