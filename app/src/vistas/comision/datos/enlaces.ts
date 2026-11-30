/** Enlace al perfil de una persona en Moodle: solo con el `moodle_user_id` y la URL del campus. */
export function enlacePerfilMoodle(urlCampus: string | null | undefined, moodleUserId: number): string | null {
  if (urlCampus === null || urlCampus === undefined || urlCampus === '') return null;
  try {
    const url = new URL(urlCampus);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const base = url.origin + url.pathname.replace(/\/+$/, '');
    return `${base}/user/profile.php?id=${String(moodleUserId)}`;
  } catch {
    return null;
  }
}
