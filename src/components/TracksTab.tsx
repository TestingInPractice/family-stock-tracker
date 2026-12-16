import { useEffect, useState } from 'react';
import { listTracks, saveTrack } from '../db/db';
import { genId } from '../logic/ids';
import type { Track } from '../types';

interface TracksTabProps {
  onOpenTrack: (trackId: string) => void;
  activeTrackId?: string;
  onSelectTrack?: (trackId: string) => void;
}

export function TracksTab({ onOpenTrack, activeTrackId = '', onSelectTrack }: TracksTabProps) {
  const [tracks, setTracks] = useState<Track[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const rows = await listTracks();
      if (!cancelled) setTracks(rows);
    })();
    return () => { cancelled = true; };
  }, [onOpenTrack]);

  const createTrack = async () => {
    const name = window.prompt('Название трека');
    if (!name || name.trim() === '') return;
    const emojiRaw = window.prompt('Эмодзи (по умолчанию \u{1F4E6})');
    const emoji = emojiRaw && emojiRaw.trim() !== '' ? emojiRaw : '\u{1F4E6}';
    const rows = await listTracks();
    const maxOrder = rows.reduce((m, t) => Math.max(m, t.sortOrder), -1);
    await saveTrack({
      id: genId('trk'),
      name: name.trim(),
      emoji,
      sortOrder: maxOrder + 1,
      createdAt: Date.now(),
      updatedAt: 0,
      updatedBy: '',
      deletedAt: null,
    });
    setTracks(await listTracks());
  };

  return (
    <section>
      <h1>Треки</h1>
      <p style={{ marginTop: 0, color: 'var(--text-muted)', fontSize: 14 }}>
        Выберите трек — на дашборде будут показаны его данные.
      </p>
      <button type="button" onClick={() => void createTrack()}>Новый трек</button>
      {tracks.length === 0 ? (
        <p>Пока нет треков. Создайте первый!</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {tracks.map(t => {
            const isActive = t.id === activeTrackId;
            return (
              <li key={t.id} style={{ marginBottom: 8 }}>
                <div
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                    padding: '10px 12px', borderRadius: 10,
                    border: isActive ? '2px solid #0e7490' : '1px solid var(--border)',
                    background: isActive ? '#ecfeff' : 'var(--surface)',
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={isActive}
                    style={{
                      flex: 1, display: 'flex', alignItems: 'center', gap: 8,
                      padding: 0, border: 'none', background: 'transparent',
                      color: 'var(--text)', fontSize: 16, cursor: 'pointer', textAlign: 'left',
                    }}
                    onClick={() => onSelectTrack?.(t.id)}
                  >
                    <span style={{ fontSize: 22 }}>{t.emoji}</span>
                    <span>{t.name}</span>
                    {isActive ? <span style={{ marginLeft: 'auto', fontSize: 12, color: '#0e7490', fontWeight: 700 }}>активный</span> : null}
                  </button>
                  <button
                    type="button"
                    style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontSize: 13 }}
                    onClick={() => onOpenTrack(t.id)}
                  >
                    Открыть
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}