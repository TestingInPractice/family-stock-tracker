import { useEffect, useState, type ReactNode } from 'react';
import { Onboarding } from './components/Onboarding';
import { DashboardTab } from './components/DashboardTab';
import { TracksTab } from './components/TracksTab';
import { TrackScreen } from './components/TrackScreen';
import { AddTab } from './components/AddTab';
import { MoreTab } from './components/MoreTab';
import { db, ensureOnboarding, getDeviceProfile, getHousehold, saveDeviceProfile } from './db/db';
import { importHouseholdEnvelope, parseHouseholdEnvelope } from './logic/import';
import { problemCount, useBadge } from './hooks/useBadge';
import type { DeviceProfile, Household, Tab } from './types';

const TABS: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Дашборд' },
  { id: 'tracks', label: 'Треки' },
  { id: 'add', label: 'Добавить' },
  { id: 'spend', label: 'Списать' },
  { id: 'more', label: 'Ещё' },
];

interface AppState {
  ready: boolean;
  household: Household | null;
  profile: DeviceProfile | null;
  problemCount: number;
}

async function seedDemoData(): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}demo-pharmacy.json`, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Не удалось загрузить демо (${response.status})`);
  }
  const envelope = parseHouseholdEnvelope(await response.text());
  await importHouseholdEnvelope(envelope);
  const existingProfile = await getDeviceProfile();
  if (!existingProfile) {
    await saveDeviceProfile({
      id: 'me',
      role: 'admin',
      pinHash: null,
      updatedAt: Date.now(),
      updatedBy: 'demo',
      deletedAt: null,
    });
  }
}

export function App() {
  const [state, setState] = useState<AppState>({
    ready: false, household: null, profile: null, problemCount: 0,
  });
  const [active, setActive] = useState<Tab>('dashboard');
  const [openTrackId, setOpenTrackId] = useState<string | null>(null);
  const [activeTrackId, setActiveTrackId] = useState<string>('');
  const [rev, setRev] = useState(0);

  useBadge(state.problemCount);

  const reload = async () => {
    await ensureOnboarding();
    let [household, profile] = await Promise.all([getHousehold(), getDeviceProfile()]);
    if (!household) {
      try {
        await seedDemoData();
        [household, profile] = await Promise.all([getHousehold(), getDeviceProfile()]);
      } catch (error) {
        console.error('Demo seed failed', error);
      }
    }
    const tracks = await db.tracks.toArray().then(rows => rows.filter(t => t.deletedAt === null).sort((a, b) => a.sortOrder - b.sortOrder));
    const saved = await db.meta.get('activeTrackId').then(row => (row ? String(row.value) : ''));
    const nextActiveTrackId = tracks.some(t => t.id === activeTrackId)
      ? activeTrackId
      : tracks.some(t => t.id === saved)
        ? saved
        : (tracks[0]?.id ?? '');
    setActiveTrackId(nextActiveTrackId);
    // Бейдж на иконке приложения: число проблемных позиций (просрочено/истекает/низкий/избыток).
    const count = household
      ? problemCount(await db.items.toArray(), household.warnDays, new Date())
      : 0;
    setState({ ready: true, household: household ?? null, profile: profile ?? null, problemCount: count });
    setRev(v => v + 1);
  };

  useEffect(() => {
    void reload();
  }, []);

  if (!state.ready) return null;

  if (state.household === null) {
    return <Onboarding onDone={reload} />;
  }

  const household = state.household; // сужено до Household: онбординг-гейт выше

  const selectActiveTrack = async (trackId: string) => {
    setActiveTrackId(trackId);
    await db.meta.put({ key: 'activeTrackId', value: trackId });
  };

  // Клик по позиции на дашборде → открываем трек этой позиции (Task 11).
  const openItemTrack = async (itemId: string) => {
    const item = await db.items.get(itemId);
    if (!item) return;
    const place = await db.places.get(item.placeId);
    setActive('tracks');
    if (place) {
      setOpenTrackId(place.trackId);
      await selectActiveTrack(place.trackId);
    }
  };

  const renderTab = (tab: Tab): ReactNode => {
    switch (tab) {
      case 'dashboard':
        return (
          <DashboardTab
            key={`dashboard-${rev}`}
            household={household}
            activeTrackId={activeTrackId}
            onSelectTrack={id => void selectActiveTrack(id)}
            onChanged={reload}
            onOpenItem={openItemTrack}
          />
        );
      case 'tracks':
        return (
          <TracksTab
            key={`tracks-${rev}`}
            activeTrackId={activeTrackId}
            onSelectTrack={id => void selectActiveTrack(id)}
            onOpenTrack={id => { void selectActiveTrack(id); setOpenTrackId(id); }}
          />
        );
      case 'add':
        return <AddTab onChanged={reload} />;
      // Отдельного экрана «Списать» нет: списание живёт в TrackScreen/SpendModal.
      // Решение оркестратора Task 15 — вкладка «Списать» показывает список треков.
      case 'spend':
        return (
          <TracksTab
            key={`spend-${rev}`}
            activeTrackId={activeTrackId}
            onSelectTrack={id => void selectActiveTrack(id)}
            onOpenTrack={id => { void selectActiveTrack(id); setOpenTrackId(id); }}
          />
        );
      case 'more':
        return <MoreTab onChanged={reload} isAdmin={state.profile?.role === 'admin'} />;
    }
  };

  return (
    <div className="app-shell">
      <main>
        {openTrackId !== null ? (
          <TrackScreen
            key={`track-${openTrackId}-${rev}`}
            trackId={openTrackId}
            onBack={() => setOpenTrackId(null)}
            onChanged={reload}
          />
        ) : (
          renderTab(active)
        )}
      </main>
      <nav className="tab-bar">
        {TABS.map(tab => (
          <button
            key={tab.id}
            type="button"
            aria-current={active === tab.id ? 'page' : undefined}
            onClick={() => {
              setActive(tab.id);
              setOpenTrackId(null);
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
