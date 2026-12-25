// RévisFamille — grade registry, student profiles and legacy state migration.
// Pure functions with an injectable storage so both the browser and Node checks can run them.
export const PROFILES_KEY = 'revisstl.profiles.v1';
export const ACTIVE_KEY = 'revisstl.active-profile.v1';
export const LEGACY_KEY = 'revisbiochim.v1';
export const CUSTOM_LEVELS_KEY = 'revisstl.custom-levels.v1';

export const stateKey = (profileId) => `${LEGACY_KEY}.${profileId}`;
export const progressKey = (profileId) => `revisstl.progress.${profileId}`;
export const cardsKey = (profileId) => `revisstl.cards.v1.${profileId}`;
export const qcmKey = (profileId) => `revisstl.qcm-config.v1.${profileId}`;

// Mirrors kb/levels.json so the app works offline; app.js fetches the JSON to stay in sync.
export const FALLBACK_LEVELS = [
  { id: '6e', label: '6e · Collège', cycle: 'Cycle 3', difficulty: 'découverte', defaultQcmPerChapter: 2, subjects: ['francais', 'maths', 'svt', 'physique-chimie', 'technologie', 'histoire-geo', 'emc', 'lv1', 'lv2', 'arts-plastiques', 'education-musicale', 'eps'], preset: { name: '6e', icon: '🌱' } },
  { id: '5e', label: '5e · Collège', cycle: 'Cycle 3', difficulty: 'découverte', defaultQcmPerChapter: 2, subjects: ['francais', 'maths', 'svt', 'physique-chimie', 'technologie', 'histoire-geo', 'emc', 'lv1', 'lv2', 'arts-plastiques', 'education-musicale', 'eps'], preset: null },
  { id: '4e', label: '4e · Collège', cycle: 'Cycle 4', difficulty: 'intermédiaire', defaultQcmPerChapter: 2, subjects: ['francais', 'maths', 'svt', 'physique-chimie', 'technologie', 'histoire-geo', 'emc', 'lv1', 'lv2', 'arts-plastiques', 'education-musicale', 'eps'], preset: null },
  { id: '3e', label: '3e · Collège', cycle: 'Cycle 4', difficulty: 'intermédiaire', defaultQcmPerChapter: 3, subjects: ['francais', 'maths', 'svt', 'physique-chimie', 'technologie', 'histoire-geo', 'emc', 'lv1', 'lv2', 'arts-plastiques', 'education-musicale', 'eps'], preset: null },
  { id: '2nde', label: '2nde · Lycée GT', cycle: 'Lycée', difficulty: 'lycée', defaultQcmPerChapter: 3, subjects: ['francais', 'maths', 'svt', 'physique-chimie', 'histoire-geo', 'ses', 'snt', 'lva', 'lvb', 'emc', 'eps', 'options'], preset: { name: '2nde', icon: '🔬' } },
  { id: '1re', label: '1re · Lycée GT', cycle: 'Lycée', difficulty: 'lycée', defaultQcmPerChapter: 3, subjects: ['francais', 'maths', 'svt', 'physique-chimie', 'histoire-geo', 'ses', 'snt', 'lva', 'lvb', 'emc', 'eps', 'specialites'], preset: null },
  { id: 'terminale-stl', label: 'Terminale STL · Lycée', cycle: 'Lycée', difficulty: 'spécialité', defaultQcmPerChapter: 3, subjects: ['svt', 'chimie', 'biotechnologies', 'maths', 'francais', 'philosophie', 'lv', 'histoire-geo', 'emc', 'eps'], preset: { name: 'Terminale STL', icon: '🧪' } },
  { id: 'terminale-gt', label: 'Terminale · Voie générale', cycle: 'Lycée', difficulty: 'spécialité', defaultQcmPerChapter: 3, subjects: ['francais', 'philosophie', 'maths', 'svt', 'physique-chimie', 'histoire-geo', 'ses', 'snt', 'lva', 'lvb', 'emc', 'eps', 'specialites'], preset: null },
];

const browserStorage = () => (typeof globalThis !== 'undefined' && globalThis.localStorage) || null;

export function loadLevels(storage = browserStorage(), registry = null) {
  const base = Array.isArray(registry?.levels) && registry.levels.length ? registry.levels : FALLBACK_LEVELS;
  let custom = [];
  try { custom = JSON.parse(storage?.getItem(CUSTOM_LEVELS_KEY) || '[]'); } catch {}
  const seen = new Set(base.map((l) => l.id));
  const list = base.slice();
  for (const raw of Array.isArray(custom) ? custom : []) {
    const id = slug(raw?.id || raw?.label);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push({
      id, label: String(raw.label || id).slice(0, 48), cycle: 'Personnalisé',
      difficulty: 'découverte', defaultQcmPerChapter: 2, subjects: [],
      officialSources: [], preset: null, custom: true,
    });
  }
  return list;
}

export function addCustomLevel(label, storage = browserStorage(), registry = null) {
  const clean = String(label || '').trim().slice(0, 48);
  if (!clean) throw new Error('Nom de niveau invalide.');
  const id = slug(clean);
  const levels = loadLevels(storage, registry);
  if (!id || levels.some((l) => l.id === id)) throw new Error('Ce niveau existe déjà.');
  let custom = [];
  try { custom = JSON.parse(storage?.getItem(CUSTOM_LEVELS_KEY) || '[]'); } catch {}
  custom.push({ id, label: clean });
  storage?.setItem(CUSTOM_LEVELS_KEY, JSON.stringify(custom));
  return loadLevels(storage, registry);
}

export function slug(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

export function normalizeProfile(raw, levels = FALLBACK_LEVELS) {
  const ids = new Set(levels.map((l) => l.id));
  const level = ids.has(raw?.level) ? raw.level : levels[0]?.id || 'terminale-stl';
  const meta = levels.find((l) => l.id === level) || levels[0];
  const qcm = Number(raw?.qcmPerChapter);
  return {
    id: String(raw?.id || '').slice(0, 40),
    name: String(raw?.name || '').trim().slice(0, 40),
    level,
    icon: String(raw?.icon || meta?.preset?.icon || '🎒').slice(0, 8),
    subjects: Array.isArray(raw?.subjects) ? raw.subjects.filter((s) => typeof s === 'string').slice(0, 30) : (meta?.subjects || []).slice(),
    difficulty: ['découverte', 'intermédiaire', 'lycée', 'spécialité'].includes(raw?.difficulty) ? raw.difficulty : (meta?.difficulty || 'découverte'),
    qcmPerChapter: Number.isInteger(qcm) ? Math.max(1, Math.min(12, qcm)) : (meta?.defaultQcmPerChapter || 3),
    labo3d: raw?.labo3d === undefined || raw?.labo3d === null || raw?.labo3d === true,
    createdAt: typeof raw?.createdAt === 'string' ? raw.createdAt : '',
  };
}

export function defaultProfiles(levels = FALLBACK_LEVELS) {
  return levels.filter((l) => l.preset).map((l) => normalizeProfile({
    id: l.id, name: l.preset.name, icon: l.preset.icon, level: l.id,
  }, levels));
}

export function loadProfiles(storage = browserStorage(), registry = null) {
  const levels = loadLevels(storage, registry);
  let raw = [];
  try { raw = JSON.parse(storage?.getItem(PROFILES_KEY) || '[]'); } catch {}
  let list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  list = list.map((p) => normalizeProfile(p, levels)).filter((p) => {
    if (!p.id || !p.name || seen.has(p.id)) return false;
    seen.add(p.id); return true;
  });
  if (!list.length) {
    list = defaultProfiles(levels);
    saveProfiles(list, storage);
  }
  const active = activeProfileId(storage);
  if (!list.some((p) => p.id === active)) storage?.setItem(ACTIVE_KEY, list[0].id);
  return list;
}

export function saveProfiles(profiles, storage = browserStorage()) {
  storage?.setItem(PROFILES_KEY, JSON.stringify(profiles));
  return profiles;
}

export function activeProfileId(storage = browserStorage()) {
  try { return storage?.getItem(ACTIVE_KEY) || ''; } catch { return ''; }
}

export function activeProfile(profiles, storage = browserStorage()) {
  const id = activeProfileId(storage);
  return profiles.find((p) => p.id === id) || profiles[0] || null;
}

export function selectProfile(id, storage = browserStorage(), registry = null) {
  const profiles = loadProfiles(storage, registry);
  if (!profiles.some((p) => p.id === id)) throw new Error('Profil introuvable.');
  storage?.setItem(ACTIVE_KEY, id);
  return profiles.find((p) => p.id === id);
}

export function createProfile(input, storage = browserStorage(), registry = null) {
  const levels = loadLevels(storage, registry);
  const name = String(input?.name || '').trim().slice(0, 40);
  if (!name) throw new Error('Le nom est requis.');
  if (!levels.some((l) => l.id === input?.level)) throw new Error('Niveau inconnu.');
  const profiles = loadProfiles(storage, registry);
  const id = slug(input?.id || name) || `p-${Date.now().toString(36)}`;
  if (profiles.some((p) => p.id === id)) throw new Error('Ce profil existe déjà.');
  const profile = normalizeProfile({ ...input, id, name, createdAt: new Date().toISOString() }, levels);
  saveProfiles([...profiles, profile], storage);
  return profile;
}

export function updateProfile(id, patch, storage = browserStorage(), registry = null) {
  const profiles = loadProfiles(storage, registry);
  const idx = profiles.findIndex((p) => p.id === id);
  if (idx < 0) throw new Error('Profil introuvable.');
  const levels = loadLevels(storage, registry);
  const name = patch?.name !== undefined ? String(patch.name).trim().slice(0, 40) : profiles[idx].name;
  if (!name) throw new Error('Le nom est requis.');
  if (patch?.level !== undefined && !levels.some((l) => l.id === patch.level)) throw new Error('Niveau inconnu.');
  const next = normalizeProfile({ ...profiles[idx], ...patch, id, name }, levels);
  profiles[idx] = next;
  saveProfiles(profiles, storage);
  return next;
}

export function deleteProfile(id, storage = browserStorage(), registry = null) {
  const profiles = loadProfiles(storage, registry);
  if (profiles.length <= 1) throw new Error('Gardez au moins un profil.');
  const next = profiles.filter((p) => p.id !== id);
  if (next.length === profiles.length) throw new Error('Profil introuvable.');
  saveProfiles(next, storage);
  if (activeProfileId(storage) === id) selectProfile(next[0].id, storage, registry);
  return next;
}

// Legacy single-profile data is copied (not deleted) into the terminale-stl namespace on first load.
export function migrateLegacy(storage = browserStorage()) {
  if (!storage) return { migrated: false };
  const legacy = storage.getItem(LEGACY_KEY);
  if (!legacy || storage.getItem(stateKey('terminale-stl'))) return { migrated: false };
  storage.setItem(stateKey('terminale-stl'), legacy);
  storage.setItem(ACTIVE_KEY, 'terminale-stl');
  const pairs = [
    ['revisstl.qcm-config.v1', qcmKey('terminale-stl')],
    ['revisstl.cards.v1', cardsKey('terminale-stl')],
    ['revisstl.track.v1', 'revisstl.track.v1.terminale-stl'],
    ['revisstl.limit.v1', 'revisstl.limit.v1.terminale-stl'],
  ];
  for (const [from, to] of pairs) {
    const v = storage.getItem(from);
    if (v && !storage.getItem(to)) storage.setItem(to, v);
  }
  return { migrated: true };
}
